// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'

import { server } from '../test/mswServer'
import {
  AzureIdentityError,
  clearAzureIdentityTokenCache,
  fetchAzureIdentityStatus,
  getAzureIdentityToken,
} from './azureIdentity'
import { buildLlmAuthHeaders, resolveLlmAuth } from './llmAuth'
import { buildProviderAuthHeaders, callLlmEmbeddings } from './llmProvider'

describe('lib/azureIdentity', () => {
  beforeEach(() => {
    clearAzureIdentityTokenCache()
  })

  it('reuses a cached token until it is close to expiry', async () => {
    let calls = 0
    server.use(
      http.get('/local-api/azure-identity/token', ({ request }) => {
        calls += 1
        expect(new URL(request.url).searchParams.get('scope')).toBe('cognitiveservices')
        return HttpResponse.json({ token: `token-${calls}`, expiresOnTimestamp: Date.now() + 30 * 60 * 1000 })
      }),
    )

    expect(await getAzureIdentityToken('cognitiveservices')).toBe('token-1')
    expect(await getAzureIdentityToken('cognitiveservices')).toBe('token-1')
    expect(calls).toBe(1)

    clearAzureIdentityTokenCache()
    expect(await getAzureIdentityToken('cognitiveservices')).toBe('token-2')
  })

  it('fetches a new token when the cached one expires within the refresh margin', async () => {
    let calls = 0
    server.use(
      http.get('/local-api/azure-identity/token', () => {
        calls += 1
        return HttpResponse.json({ token: `token-${calls}`, expiresOnTimestamp: Date.now() + 60 * 1000 })
      }),
    )

    await getAzureIdentityToken('cognitiveservices')
    await getAzureIdentityToken('cognitiveservices')
    expect(calls).toBe(2)
  })

  it('surfaces the dev server error message when sign-in fails', async () => {
    server.use(
      http.get('/local-api/azure-identity/token', () =>
        HttpResponse.json({ error: { code: 'azure_identity_unavailable', message: 'Please run az login' } }, { status: 401 }),
      ),
    )

    await expect(getAzureIdentityToken('cognitiveservices')).rejects.toThrow(AzureIdentityError)
    await expect(getAzureIdentityToken('cognitiveservices')).rejects.toThrow('Please run az login')
  })

  it('reads the sign-in status without exposing a token', async () => {
    server.use(
      http.get('/local-api/azure-identity/status', () =>
        HttpResponse.json({ available: true, identity: { username: 'user@example.com' }, expiresOnTimestamp: 1 }),
      ),
    )

    const status = await fetchAzureIdentityStatus()
    expect(status.available).toBe(true)
    expect(status.identity?.username).toBe('user@example.com')
    expect(JSON.stringify(status)).not.toContain('token')
  })

  it('reports an unavailable status when the endpoint fails', async () => {
    server.use(
      http.get('/local-api/azure-identity/status', () =>
        HttpResponse.json({ error: { message: 'Forbidden' } }, { status: 403 }),
      ),
    )

    expect(await fetchAzureIdentityStatus()).toEqual({ available: false, error: 'Forbidden' })
  })
})

describe('azureIdentity LLM auth', () => {
  beforeEach(() => {
    clearAzureIdentityTokenCache()
  })

  it('resolves azureIdentity to a bearer token and leaves other modes untouched', async () => {
    server.use(
      http.get('/local-api/azure-identity/token', () =>
        HttpResponse.json({ token: 'aad-token', expiresOnTimestamp: Date.now() + 30 * 60 * 1000 }),
      ),
    )

    const resolved = await resolveLlmAuth({ mode: 'azureIdentity' })
    expect(resolved).toEqual({ mode: 'bearer', bearerToken: 'aad-token' })
    expect(buildProviderAuthHeaders(resolved, 'azure-openai')).toEqual({ Authorization: 'Bearer aad-token' })

    const apiKeyAuth = { mode: 'apiKey' as const, apiKey: 'k' }
    expect(await resolveLlmAuth(apiKeyAuth)).toBe(apiKeyAuth)
  })

  it('refuses to build headers for an unresolved azureIdentity auth', () => {
    expect(() => buildLlmAuthHeaders({ mode: 'azureIdentity' })).toThrow('resolveLlmAuth')
    expect(() => buildProviderAuthHeaders({ mode: 'azureIdentity' }, 'azure-openai')).toThrow('resolveLlmAuth')
  })

  it('calls Azure OpenAI with the token obtained from the dev server', async () => {
    let observedAuthorization: string | null = null
    server.use(
      http.get('/local-api/azure-identity/token', () =>
        HttpResponse.json({ token: 'aad-token', expiresOnTimestamp: Date.now() + 30 * 60 * 1000 }),
      ),
      http.post('https://my.openai.azure.com/openai/deployments/emb/embeddings', ({ request }) => {
        observedAuthorization = request.headers.get('authorization')
        return HttpResponse.json({ data: [{ index: 0, embedding: [0.1, 0.2] }] })
      }),
    )

    const vectors = await callLlmEmbeddings({
      config: {
        provider: 'azure-openai',
        endpoint: 'https://my.openai.azure.com',
        auth: { mode: 'azureIdentity' },
        model: 'emb',
        apiVersion: '2024-10-21',
      },
      inputs: ['hello'],
    })

    expect(vectors).toEqual([[0.1, 0.2]])
    expect(observedAuthorization).toBe('Bearer aad-token')
  })

  it('resolves the token again for every embeddings batch so that a long job does not outlive it', async () => {
    let tokenCalls = 0
    const observed: Array<string | null> = []
    server.use(
      // Within the refresh margin, so the cache cannot serve the next batch.
      http.get('/local-api/azure-identity/token', () => {
        tokenCalls += 1
        return HttpResponse.json({ token: `aad-token-${tokenCalls}`, expiresOnTimestamp: Date.now() + 30 * 1000 })
      }),
      http.post('https://my.openai.azure.com/openai/deployments/emb/embeddings', async ({ request }) => {
        observed.push(request.headers.get('authorization'))
        const { input } = await request.json() as { input: string[] }
        return HttpResponse.json({ data: input.map((_, index) => ({ index, embedding: [index] })) })
      }),
    )

    const vectors = await callLlmEmbeddings({
      config: { provider: 'azure-openai', endpoint: 'https://my.openai.azure.com', auth: { mode: 'azureIdentity' }, model: 'emb', apiVersion: '2024-10-21' },
      inputs: Array.from({ length: 17 }, (_, index) => `text ${index}`),
    })

    expect(vectors).toHaveLength(17)
    expect(observed).toEqual(['Bearer aad-token-1', 'Bearer aad-token-2'])
  })
})
