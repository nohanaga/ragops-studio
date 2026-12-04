import { IncomingMessage } from 'node:http'
import { createServer as reserve, Socket } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'vite'
import { expect, it, vi } from 'vitest'
import { http, passthrough } from 'msw'
import { server as mockServer } from '../src/test/mswServer'
import { graphBuildPlugin, isGraphBuildRequest } from './graphBuildPlugin'

function request(origin: string, remote = '127.0.0.1') {
  const socket = new Socket()
  Object.defineProperties(socket, {
    localAddress: { value: '127.0.0.1' },
    remoteAddress: { value: remote },
  })
  const req = new IncomingMessage(socket)
  req.method = 'POST'
  req.headers = {
    origin, host: 'localhost:5173', 'content-type': 'application/json', 'x-ragops-graph-build': '1',
  }
  return req
}

it('allows only a same-origin loopback request with the explicit adapter header', () => {
  expect(isGraphBuildRequest(request('http://localhost:5173'))).toBe(true)
  expect(isGraphBuildRequest(request('http://localhost:9999'))).toBe(false)
  expect(isGraphBuildRequest(request('https://localhost:5173'))).toBe(false)
  expect(isGraphBuildRequest(request('http://localhost:5173', '192.0.2.3'))).toBe(false)
  const wrongHost = request('https://example.test')
  wrongHost.headers.host = 'example.test'
  expect(isGraphBuildRequest(wrongHost)).toBe(false)
  const noHeader = request('http://localhost:5173')
  delete noHeader.headers['x-ragops-graph-build']
  expect(isGraphBuildRequest(noHeader)).toBe(false)
})

it('is enabled by the graph mode alone and stays off in the default mode', async () => {
  const cache = await mkdtemp(path.join(tmpdir(), 'ragops-graph-mode-test-'))
  vi.stubEnv('LOCALAPPDATA', cache)
  vi.stubEnv('RAGOPS_GRAPH_BUILD', '')
  const reachable = async (mode: string) => {
    const probe = reserve()
    await new Promise<void>((resolve) => { probe.listen(0, '127.0.0.1', resolve) })
    const address = probe.address()
    await new Promise<void>((resolve) => { probe.close(() => resolve()) })
    if (!address || typeof address === 'string') throw new Error('Invalid loopback address')
    const origin = `http://127.0.0.1:${address.port}`
    mockServer.use(http.post(`${origin}/api-graph-build/:operation`, () => passthrough()))
    const app = await createServer({
      configFile: false, root: cache, cacheDir: path.join(cache, 'vite'), mode, optimizeDeps: { noDiscovery: true, include: [] },
      plugins: [graphBuildPlugin()], server: { host: '127.0.0.1', port: address.port, strictPort: true, hmr: false },
    })
    try {
      await app.listen()
      const response = await fetch(`${origin}/api-graph-build/capabilities`, {
        method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-ragops-graph-build': '1' }, body: '{}',
      })
      return response.headers.get('content-type')?.includes('application/json') === true && response.status === 200
    } finally { await app.close() }
  }
  try {
    expect(await reachable('graph')).toBe(true)
    expect(await reachable('development')).toBe(false)
  } finally {
    vi.unstubAllEnvs()
    await rm(cache, { recursive: true, force: true })
  }
})

it('requires approval for apply, reports progress, and reads back the exact completed generation', async () => {
  const cache = await mkdtemp(path.join(tmpdir(), 'ragops-graph-plugin-test-'))
  vi.stubEnv('LOCALAPPDATA', cache)
  vi.stubEnv('RAGOPS_GRAPH_BUILD', '1')
  const endpoint = 'https://service.search.windows.net'
  const index = 'input-index'
  const planId = 'a'.repeat(64)
  const generation = 'b'.repeat(12)
  const target = `test-topics-${generation}`
  const id = '12345678-1234-1234-1234-123456789012'
  const sourceStamp = 'c'.repeat(64)
  const calls: string[] = []
  let releaseApply: (() => void) | undefined
  const cli = async (_root: string, args: string[]): Promise<Record<string, unknown>> => {
    const command = ['download-native', 'doctor', 'inspect', 'plan', 'apply', 'verify'].find((name) => args.includes(name)) ?? 'unexpected'
    calls.push(command)
    if (command === 'download-native') return { status: 'ready' }
    if (command === 'doctor') return { ready: true }
    if (command === 'inspect') return {}
    if (command === 'plan') return { endpoint, plan_id: planId, target_index_prefix: 'test-topics-', tenant_id: id, subscription_id: id,
      source_temporary_changes: { index, changes: ['add a temporary scoring profile to the source index (no documents or fields change)'] },
      approval_card: { text: 'Example approval card' } }
    if (command === 'apply') {
      expect(args.slice(-4)).toEqual(['apply', '--plan-id', planId, '--confirm-writes'])
      await new Promise<void>((resolve) => { releaseApply = resolve })
      return { physical_index: target, generation_id: generation }
    }
    if (command === 'verify') {
      expect(args.slice(-3)).toEqual(['verify', '--generation-id', generation])
      return { generation_id: generation, counts: { documents: 10 } }
    }
    throw new Error('Unexpected CLI command')
  }
  const probe = reserve()
  await new Promise<void>((resolve) => { probe.listen(0, '127.0.0.1', resolve) })
  const address = probe.address()
  await new Promise<void>((resolve) => { probe.close(() => resolve()) })
  if (!address || typeof address === 'string') throw new Error('Invalid loopback address')
  const origin = `http://127.0.0.1:${address.port}`
  const app = await createServer({
    configFile: false, root: cache, cacheDir: path.join(cache, 'vite'), optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [graphBuildPlugin(cli)], server: { host: '127.0.0.1', port: address.port, strictPort: true, hmr: false },
  })
  mockServer.use(http.post(`${origin}/api-graph-build/:operation`, () => passthrough()))
  const post = (route: string, input: object) => fetch(`${origin}/api-graph-build/${route}`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-ragops-graph-build': '1' }, body: JSON.stringify(input),
  })
  try {
    await app.listen()
    const plan = await post('plan', {
      endpoint, index, tenant: id, subscription: id, sourceStamp, group: 'rg', dataset: 'dataset',
      keyField: 'uid', textField: 'snippet', sourceField: '', vectorField: 'embedding',
      embeddingModel: 'text-embedding-3-small', modelEndpoint: 'https://model.openai.azure.com',
      modelGroup: '', modelSubscription: '', model: 'gpt-5.6-luna', deployment: 'chat',
    })
    expect(plan.status).toBe(200)
    const planned = await plan.json()
    expect(calls).toEqual(['download-native', 'doctor', 'inspect', 'plan'])
    const action = { endpoint, index, id: planned.id, planId, sourceStamp }
    expect((await post('apply', action)).status).toBe(400)
    expect((await post('apply', { ...action, approved: true, sourceStamp: 'd'.repeat(64) })).status).toBe(400)
    expect((await post('apply', { ...action, approved: true })).status).toBe(202)
    expect(await (await post('jobs', { endpoint })).json()).toMatchObject([{ state: 'applying' }])
    expect((await post('apply', { ...action, approved: true })).status).toBe(400)
    releaseApply?.()
    await vi.waitFor(async () => {
      const jobs = await (await post('jobs', { endpoint })).json()
      expect(jobs, `CLI calls: ${calls.join(', ')}; jobs: ${JSON.stringify(jobs)}`).toMatchObject([{ state: 'verified', target, generation, count: 10 }])
    })
    expect(calls.filter((command) => command === 'apply')).toEqual(['apply'])
  } finally {
    releaseApply?.()
    await app.close()
    vi.unstubAllEnvs()
    await rm(cache, { recursive: true, force: true })
  }
})
