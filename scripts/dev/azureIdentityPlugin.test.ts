import { beforeEach, describe, expect, it, vi } from 'vitest'

const getToken = vi.fn()

vi.mock('@azure/identity', () => ({
  DefaultAzureCredential: class {
    getToken = getToken
  },
}))

type Plugin = typeof import('./azureIdentityPlugin')

async function loadPlugin(): Promise<Plugin> {
  vi.resetModules()
  return await import('./azureIdentityPlugin')
}

function makeJwt(claims: Record<string, unknown>): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'none' })}.${encode(claims)}.signature`
}

function makeRequest(overrides: { remoteAddress?: string; headers?: Record<string, string>; url?: string; method?: string } = {}) {
  return {
    method: overrides.method ?? 'GET',
    url: overrides.url ?? '/',
    headers: { host: 'localhost:5173', ...overrides.headers },
    socket: { remoteAddress: overrides.remoteAddress ?? '127.0.0.1' },
  }
}

async function callMiddleware(plugin: Plugin, request: ReturnType<typeof makeRequest>) {
  let handler: ((req: unknown, res: unknown) => Promise<void>) | undefined
  const fakeServer = { middlewares: { use: (_path: string, fn: typeof handler) => { handler = fn } } }
  const azurePlugin = plugin.azureIdentityPlugin()
  ;(azurePlugin.configureServer as unknown as (server: unknown) => void)(fakeServer)

  const response = { statusCode: 0, body: '' }
  const res = {
    statusCode: 0,
    setHeader: () => undefined,
    end(chunk: string) {
      response.statusCode = this.statusCode
      response.body = chunk
    },
  }
  await handler!(request, res)
  return { statusCode: response.statusCode, json: response.body ? JSON.parse(response.body) : undefined }
}

describe('scripts/dev/azureIdentityPlugin', () => {
  beforeEach(() => {
    getToken.mockReset()
  })

  it('maps upstream hosts to the token scope they need', async () => {
    const { resolveAzureScopeForHost } = await loadPlugin()
    expect(resolveAzureScopeForHost('svc.search.windows.net')).toBe('https://search.azure.com/.default')
    expect(resolveAzureScopeForHost('SVC.search.azure.com')).toBe('https://search.azure.com/.default')
    expect(resolveAzureScopeForHost('acct.blob.core.windows.net')).toBe('https://storage.azure.com/.default')
    expect(resolveAzureScopeForHost('attacker.example')).toBeNull()
  })

  it('accepts only same-origin requests from this machine', async () => {
    const { isTrustedLocalRequest } = await loadPlugin()
    expect(isTrustedLocalRequest(makeRequest())).toBe(true)
    expect(isTrustedLocalRequest(makeRequest({ remoteAddress: '::1', headers: { host: '[::1]:5173' } }))).toBe(true)
    expect(isTrustedLocalRequest(makeRequest({ headers: { origin: 'http://localhost:5173', 'sec-fetch-site': 'same-origin' } }))).toBe(true)

    expect(isTrustedLocalRequest(makeRequest({ remoteAddress: '192.168.1.20' }))).toBe(false)
    expect(isTrustedLocalRequest(makeRequest({ headers: { host: 'evil.example' } }))).toBe(false)
    expect(isTrustedLocalRequest(makeRequest({ headers: { origin: 'http://evil.example' } }))).toBe(false)
    expect(isTrustedLocalRequest(makeRequest({ headers: { 'sec-fetch-site': 'cross-site' } }))).toBe(false)
  })

  it('reads display claims from a token and tolerates malformed input', async () => {
    const { decodeIdentityClaims } = await loadPlugin()
    expect(decodeIdentityClaims(makeJwt({ name: 'Alex', upn: 'alex@example.com', tid: 't1', oid: 'o1', idtyp: 'user', appid: 'a1' }))).toEqual({
      name: 'Alex',
      username: 'alex@example.com',
      tenantId: 't1',
      objectId: 'o1',
      identityType: 'user',
      appId: 'a1',
    })
    expect(decodeIdentityClaims('not-a-jwt')).toEqual({})
    expect(decodeIdentityClaims('a.%%%.c')).toEqual({})
  })

  it('caches tokens, shares in-flight requests and refreshes near expiry', async () => {
    const { getAzureAccessToken } = await loadPlugin()
    getToken.mockResolvedValue({ token: 'first', expiresOnTimestamp: Date.now() + 30 * 60 * 1000 })

    const [a, b] = await Promise.all([getAzureAccessToken('scope-a'), getAzureAccessToken('scope-a')])
    expect(a.token).toBe('first')
    expect(b.token).toBe('first')
    await getAzureAccessToken('scope-a')
    expect(getToken).toHaveBeenCalledTimes(1)

    getToken.mockResolvedValue({ token: 'near-expiry', expiresOnTimestamp: Date.now() + 60 * 1000 })
    await getAzureAccessToken('scope-b')
    expect((await getAzureAccessToken('scope-b')).token).toBe('near-expiry')
    expect(getToken).toHaveBeenCalledTimes(3)
  })

  it('does not cache failures', async () => {
    const { getAzureAccessToken } = await loadPlugin()
    getToken.mockRejectedValueOnce(new Error('Please run az login'))
    await expect(getAzureAccessToken('scope-c')).rejects.toThrow('az login')

    getToken.mockResolvedValue({ token: 'ok', expiresOnTimestamp: Date.now() + 30 * 60 * 1000 })
    expect((await getAzureAccessToken('scope-c')).token).toBe('ok')
  })

  it('serves status without a token and hands out only the Azure OpenAI token', async () => {
    const plugin = await loadPlugin()
    getToken.mockResolvedValue({
      token: makeJwt({ upn: 'alex@example.com', tid: 't1', idtyp: 'user' }),
      expiresOnTimestamp: Date.now() + 30 * 60 * 1000,
    })

    const status = await callMiddleware(plugin, makeRequest({ url: '/status' }))
    expect(status.statusCode).toBe(200)
    expect(status.json.available).toBe(true)
    expect(status.json.identity.username).toBe('alex@example.com')
    expect(JSON.stringify(status.json)).not.toContain('signature')

    const openAi = await callMiddleware(plugin, makeRequest({ url: '/token?scope=cognitiveservices' }))
    expect(openAi.statusCode).toBe(200)
    expect(openAi.json.token).toEqual(expect.any(String))
    expect(getToken).toHaveBeenLastCalledWith('https://cognitiveservices.azure.com/.default')

    for (const scope of ['search', 'storage', 'https://management.azure.com/.default', '']) {
      const rejected = await callMiddleware(plugin, makeRequest({ url: `/token?scope=${encodeURIComponent(scope)}` }))
      expect(rejected.statusCode).toBe(400)
    }
  })

  it('reports sign-in failures and rejects untrusted callers', async () => {
    const plugin = await loadPlugin()
    getToken.mockRejectedValue(new Error('Azure CLI not found. Please run az login'))

    const status = await callMiddleware(plugin, makeRequest({ url: '/status' }))
    expect(status.json).toEqual({ available: false, error: 'Azure CLI not found. Please run az login' })

    const token = await callMiddleware(plugin, makeRequest({ url: '/token?scope=cognitiveservices' }))
    expect(token.statusCode).toBe(401)
    expect(token.json.error.code).toBe('azure_identity_unavailable')

    expect((await callMiddleware(plugin, makeRequest({ url: '/status', remoteAddress: '10.0.0.5' }))).statusCode).toBe(403)
    expect((await callMiddleware(plugin, makeRequest({ url: '/status', method: 'POST' }))).statusCode).toBe(405)
    expect((await callMiddleware(plugin, makeRequest({ url: '/unknown' }))).statusCode).toBe(404)
  })
})
