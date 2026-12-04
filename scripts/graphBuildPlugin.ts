import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { promisify } from 'node:util'
import { setTimeout as wait } from 'node:timers/promises'
import { TLSSocket } from 'node:tls'
import type { Plugin } from 'vite'
import { loadEnv } from 'vite'
import { GRAPH_BUILD_ROUTE, isRecord, readTopicBuildInput, SEARCH_NAME, searchService, STORAGE_ID, type TopicBuildInput, type TopicJob } from '../src/lib/graphBuildModel'

const exec = promisify(execFile)
const BOOTSTRAP_SHA = 'c1d3852c3de97866ea2531d8ccca429cbd018ccd6c2d9e97b04c763d784e7623'
const MANIFEST_SHA = 'e2ad7df6e0591574885490685cf1f28af1b771f72ef5f54e2b41082ff2a3fd56'
const WHEEL_SHA = 'b714ff1f180fa9ff1e25a209552e91c3b9df8256e58a4328b9e209de24f342ec'
const SOURCE_CHANGE = 'add a temporary scoring profile to the source index (no documents or fields change)'
const LONG = 4 * 60 * 60_000
const SHORT = 120_000
const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')
const env = { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' }

class BuildError extends Error {
  constructor(code: string) { super(code) }
}

function failure(error: unknown): string {
  if (error instanceof BuildError) return error.message
  if (isRecord(error) && typeof error.stdout === 'string') {
    try {
      const body: unknown = JSON.parse(error.stdout)
      if (isRecord(body) && typeof body.error_code === 'string' && /^[A-Z0-9_]{1,80}$/.test(body.error_code)) return body.error_code
    } catch { /* Do not forward raw subprocess output. */ }
  }
  return 'LOCAL_OPERATION_FAILED'
}

function isMissing(error: unknown) {
  return isRecord(error) && error.code === 'ENOENT'
}

function parseOutput(stdout: string): Record<string, unknown> {
  const result: unknown = JSON.parse(stdout)
  if (!isRecord(result)) throw new BuildError('CLI_OUTPUT_INVALID')
  if (typeof result.error_code === 'string' && /^[A-Z0-9_]{1,80}$/.test(result.error_code)) throw new BuildError(result.error_code)
  return result
}

const preparedBootstrap = [
  'import runpy,sys',
  'bootstrap=sys.argv[1]',
  'sys.argv=sys.argv[1:]',
  'api=runpy.run_path(bootstrap)',
  "spec,key,folder=api['specification']('topicgraph')",
  "if not (folder/'ready.json').is_file():",
  " print('{\"error_code\":\"RUNTIME_SETUP_REQUIRED\"}'); sys.exit(1)",
  "api['verify'](spec,key,folder)",
  "sys.exit(api['main']())",
].join('\n')

type RuntimeSettings = { plugin?: string; python?: string }
type TopicCli = (root: string, args: string[], timeout?: number) => Promise<Record<string, unknown>>

function createTopicCli({ plugin, python }: RuntimeSettings): TopicCli {
  return async (root, args, timeout = SHORT) => {
    if (process.platform !== 'win32' || process.arch !== 'x64') throw new BuildError('TOPIC_PLATFORM_UNSUPPORTED')
    if (!plugin || !python || !path.isAbsolute(plugin) || !path.isAbsolute(python) || path.extname(python).toLowerCase() !== '.exe') {
      throw new BuildError('RUNTIME_SETUP_REQUIRED')
    }
    const runtime = path.join(plugin, 'graph', 'runtime')
    const bootstrap = path.join(runtime, 'bootstrap.py')
    const [bootstrapBytes, manifest, wheel] = await Promise.all([
      readFile(bootstrap),
      readFile(path.join(runtime, 'manifest.json')),
      readFile(path.join(runtime, 'wheels', 'topicgraph_skills-0.1.0-py3-none-any.whl')),
    ]).catch((error: unknown) => {
      if (isMissing(error)) throw new BuildError('RUNTIME_SETUP_REQUIRED')
      throw error
    })
    if (sha(bootstrapBytes) !== BOOTSTRAP_SHA || sha(manifest) !== MANIFEST_SHA || sha(wheel) !== WHEEL_SHA) throw new BuildError('RUNTIME_VERSION_MISMATCH')
    const childEnv: NodeJS.ProcessEnv = { ...env, FOUNDRY_IQ_PYTHON: python, TOPICGRAPH_HOME: path.join(root, 'topic-home') }
    for (const key of ['TOPICGRAPH_BUILD_BINARY', 'TOPICGRAPH_NATIVE_BINARY']) delete childEnv[key]
    const { stdout } = await exec(python, ['-I', '-c', preparedBootstrap, bootstrap, 'run', 'topicgraph', 'topic-graph-build', '--json', ...args], {
      cwd: root, env: childEnv, timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true,
    })
    return parseOutput(stdout)
  }
}

async function requireNative(root: string, cli: TopicCli) {
  const receipt = await cli(root, ['download-native'])
  if (receipt.status !== 'ready') throw new BuildError('NATIVE_SETUP_REQUIRED')
}

async function readArm(root: string, resourceId: string) {
  const args = ['rest', '--method', 'get', '--url', `https://management.azure.com${resourceId}?api-version=2025-01-01`, '--only-show-errors', '--output', 'json']
  try {
    const options = { cwd: root, env, timeout: SHORT, maxBuffer: 1024 * 1024, windowsHide: true }
    const { stdout } = process.platform === 'win32'
      ? await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$a = @(ConvertFrom-Json $env:RAGOPS_ARM_ARGUMENTS); & az @a; exit $LASTEXITCODE'], {
          ...options, env: { ...env, RAGOPS_ARM_ARGUMENTS: JSON.stringify(args) },
        })
      : await exec('az', args, options)
    return parseOutput(stdout)
  } catch {
    throw new BuildError('ARM_CHECK_FAILED')
  }
}

async function checkStorage(root: string, body: Record<string, unknown>) {
  const { storageId, cacheId, container } = body
  if (typeof storageId !== 'string' || !STORAGE_ID.test(storageId)
    || typeof container !== 'string' || !/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){1,61}[a-z0-9]$/.test(container)
    || (cacheId !== '' && (typeof cacheId !== 'string' || !STORAGE_ID.test(cacheId)))) throw new BuildError('INVALID_INPUT')
  const [account, blob, , cache] = await Promise.all([
    readArm(root, storageId),
    readArm(root, `${storageId}/blobServices/default`),
    readArm(root, `${storageId}/blobServices/default/containers/${container}`),
    cacheId ? readArm(root, cacheId) : undefined,
  ])
  if (!isRecord(account.sku) || account.sku.tier !== 'Standard'
    || !isRecord(account.properties) || account.properties.isHnsEnabled === true || !isRecord(blob.properties)
    || !isRecord(blob.properties.deleteRetentionPolicy) || blob.properties.deleteRetentionPolicy.enabled !== true
    || blob.properties.isVersioningEnabled === true) throw new BuildError('BLOB_SETTINGS_UNSUPPORTED')
  if (cache && cache.kind !== 'StorageV2') throw new BuildError('CACHE_STORAGE_UNSUPPORTED')
  return { ready: true }
}

function topicArgs(input: TopicBuildInput, stateDir: string) {
  return ['--state-dir', stateDir, '--tenant-id', input.tenant, '--subscription-id', input.subscription,
    '--resource-group', input.group, '--search-service', searchService(input.endpoint)!, '--source-index', input.index,
    '--dataset', input.dataset, '--key-field', input.keyField, '--text-field', input.textField, '--vector-field', input.vectorField,
    '--embedding-model-id', input.embeddingModel, ...(input.sourceField ? ['--source-field', input.sourceField] : [])]
}

type StoredTopicJob = { job: TopicJob; input: TopicBuildInput }

function loopback(value?: string) {
  return value === '127.0.0.1' || value === '::1' || value === '::ffff:127.0.0.1' || value === 'localhost'
}

export function isGraphBuildRequest(req: IncomingMessage) {
  if (!loopback(req.socket.localAddress) || !loopback(req.socket.remoteAddress) || req.method !== 'POST'
    || req.headers['x-ragops-graph-build'] !== '1' || req.headers['content-type'] !== 'application/json') return false
  const host = req.headers.host ?? ''
  const scheme = req.socket instanceof TLSSocket && req.socket.encrypted ? 'https' : 'http'
  return /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)
    && req.headers.origin === `${scheme}://${host}`
}

async function inputBody(req: IncomingMessage) {
  const buffers: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += Buffer.byteLength(chunk)
    if (size > 16_384) throw new BuildError('INVALID_INPUT')
    buffers.push(Buffer.from(chunk))
  }
  const body: unknown = JSON.parse(Buffer.concat(buffers).toString('utf8') || '{}')
  if (!isRecord(body)) throw new BuildError('INVALID_INPUT')
  return body
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

/**
 * The adapter is off unless the server runs in the `graph` mode (`npm run dev:graph`) or RAGOPS_GRAPH_BUILD=1 is set.
 * The runtime locations come from the process environment or from `.env.graph.local` / `.env.local`
 * (Vite loads these without exposing non-`VITE_` values to the browser).
 */
export function graphBuildPlugin(injectedCli?: TopicCli): Plugin {
  return {
    name: 'ragops-graph-build',
    configureServer(server) {
      const settings = loadEnv(server.config.mode, server.config.envDir || server.config.root, '')
      const cli = injectedCli ?? createTopicCli({ plugin: settings.FOUNDRY_IQ_PLUGIN_ROOT, python: settings.FOUNDRY_IQ_PYTHON })
      const cache = process.env.LOCALAPPDATA || process.env.XDG_STATE_HOME || process.env.HOME
      const enabled = server.config.mode === 'graph' || settings.RAGOPS_GRAPH_BUILD === '1'
      if (!enabled || !cache || !path.isAbsolute(cache)
        || (server.config.server.host && (typeof server.config.server.host !== 'string' || !loopback(server.config.server.host)))) return
      const root = path.join(cache, 'ragops-studio', 'graph-build')
      const running = new Set<string>()
      const locks = new Set<string>()
      const indexPath = (endpoint: string, index = '') => path.join(root, sha(endpoint), index)
      const jobPath = (endpoint: string, index: string) => path.join(indexPath(endpoint, index), 'job.json')
      const statePath = ({ endpoint, index, id }: TopicJob) => path.join(indexPath(endpoint, index), id)
      async function load(endpoint: string, index: string): Promise<StoredTopicJob | undefined> {
        try { return JSON.parse(await readFile(jobPath(endpoint, index), 'utf8')) }
        catch (error) { if (!isMissing(error)) throw error }
      }
      async function save(record: StoredTopicJob) {
        const { job } = record
        job.updatedAt = Date.now()
        const file = jobPath(job.endpoint, job.index)
        await mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
        const next = `${file}.${randomUUID()}.tmp`
        await writeFile(next, JSON.stringify(record), { mode: 0o600 })
        try {
          for (let attempt = 0; ; attempt++) {
            try { await rename(next, file); break }
            catch (error) {
              if (attempt === 4 || !isRecord(error) || !['EPERM', 'EACCES', 'EBUSY'].includes(String(error.code))) throw error
              await wait(25 * 2 ** attempt)
            }
          }
        } catch (error) {
          await unlink(next).catch(() => server.config.logger.error('[graph-build] Could not remove a temporary job record.'))
          throw error
        }
      }
      const active = (state: TopicJob['state']) => ['applying', 'verifying', 'reconciling'].includes(state)
      const effective = (job: TopicJob): TopicJob => active(job.state) && !running.has(job.id)
        ? { ...job, state: job.target && job.generation ? 'verifyFailed' : 'unknown', code: 'LOCAL_PROCESS_INTERRUPTED' }
        : job
      async function plan(input: TopicBuildInput, sourceStamp: string) {
        const current = await load(input.endpoint, input.index)
        if (current && !['planned', 'verified'].includes(effective(current.job).state)) throw new BuildError('JOB_ALREADY_EXISTS')
        await requireNative(root, cli)
        const id = randomUUID()
        const stateDir = path.join(indexPath(input.endpoint, input.index), id)
        const args = topicArgs(input, stateDir)
        const model = ['--model-endpoint', input.modelEndpoint, '--model-deployment', input.deployment, '--model-name', input.model]
        const doctor = await cli(root, [...args, 'doctor', ...model,
          ...(input.modelGroup ? ['--model-resource-group', input.modelGroup] : []),
          ...(input.modelSubscription ? ['--model-subscription-id', input.modelSubscription] : [])])
        if (doctor.ready !== true) throw new BuildError('TOPIC_DOCTOR_FAILED')
        await cli(root, [...args, 'inspect'])
        const result = await cli(root, [...args, 'plan', ...model])
        const changes = isRecord(result.source_temporary_changes) ? result.source_temporary_changes : {}
        if (result.endpoint !== input.endpoint || result.tenant_id !== input.tenant || result.subscription_id !== input.subscription
          || result.reader_grants || changes.index !== input.index || !Array.isArray(changes.changes)
          || changes.changes.length !== 1 || changes.changes[0] !== SOURCE_CHANGE
          || typeof result.plan_id !== 'string' || !/^(?:sha256:)?[a-f0-9]{64}$/.test(result.plan_id)
          || typeof result.target_index_prefix !== 'string' || !/^[a-z0-9][a-z0-9-]+-$/.test(result.target_index_prefix)
          || !isRecord(result.approval_card) || typeof result.approval_card.text !== 'string') throw new BuildError('TOPIC_PLAN_UNSUPPORTED')
        const job: TopicJob = { id, endpoint: input.endpoint, index: input.index, state: 'planned', planId: result.plan_id,
          targetPrefix: result.target_index_prefix, approval: result.approval_card.text, updatedAt: Date.now(), sourceStamp }
        await save({ job, input })
        return job
      }
      async function operate(record: StoredTopicJob, action: string) {
        const { job, input } = record
        const args = topicArgs(input, statePath(job))
        try {
          if (action === 'reconcile') {
            const result = await cli(root, [...args, 'reconcile', '--plan-id', job.planId], LONG)
            if (typeof result.present_count !== 'number' || typeof result.missing_count !== 'number') throw new BuildError('CLI_OUTPUT_INVALID')
            job.present = result.present_count
            job.missing = result.missing_count
            job.state = 'reconciled'
          } else {
            if (action !== 'verify') {
              const result = await cli(root, [...args, 'apply', '--plan-id', job.planId, '--confirm-writes',
                ...(action === 'resume' ? ['--resume-after-reconcile'] : [])], LONG)
              if (typeof result.physical_index !== 'string' || !SEARCH_NAME.test(result.physical_index) || !result.physical_index.startsWith(job.targetPrefix)
                || typeof result.generation_id !== 'string' || !/^[a-f0-9]{8,64}$/i.test(result.generation_id)) throw new BuildError('CLI_OUTPUT_INVALID')
              job.target = result.physical_index
              job.generation = result.generation_id
              job.state = 'verifying'
              await save(record)
            }
            const result = await cli(root, [...args, 'verify', '--generation-id', job.generation!], LONG)
            if (result.generation_id !== job.generation || !isRecord(result.counts)) throw new BuildError('CLI_OUTPUT_INVALID')
            const count = result.counts.documents
            if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1) throw new BuildError('CLI_OUTPUT_INVALID')
            job.count = count
            job.state = 'verified'
          }
        } catch (error) {
          job.state = job.target && job.generation ? 'verifyFailed' : 'unknown'
          job.code = failure(error)
        } finally {
          try { await save(record) }
          catch { server.config.logger.error('[graph-build] Could not persist graph job state.') }
          running.delete(job.id)
        }
      }
      server.middlewares.use(GRAPH_BUILD_ROUTE, async (req, res) => {
        if (!isGraphBuildRequest(req)) return send(res, 403, { code: 'LOCAL_ACCESS_REQUIRED' })
        try {
          const route = req.url
          const body = await inputBody(req)
          if (route === '/capabilities') return send(res, 200, { topic: process.platform === 'win32' && process.arch === 'x64' })
          await mkdir(root, { recursive: true, mode: 0o700 })
          if (route === '/storage') return send(res, 200, await checkStorage(root, body))
          const endpoint = typeof body.endpoint === 'string' ? body.endpoint : ''
          if (!searchService(endpoint) || endpoint !== endpoint.trim().toLowerCase().replace(/\/$/, '')) throw new BuildError('INVALID_INPUT')
          if (route === '/jobs') {
            const names = await readdir(indexPath(endpoint)).catch((error: unknown) => { if (!isMissing(error)) throw error; return [] })
            const results = await Promise.all(names.filter((name) => SEARCH_NAME.test(name)).map((name) => load(endpoint, name)))
            return send(res, 200, results.flatMap((item) => item ? [effective(item.job)] : []).sort((a, b) => b.updatedAt - a.updatedAt))
          }
          if (typeof body.index !== 'string' || !SEARCH_NAME.test(body.index)) throw new BuildError('INVALID_INPUT')
          const lock = jobPath(endpoint, body.index)
          if (locks.has(lock)) throw new BuildError('JOB_ALREADY_EXISTS')
          locks.add(lock)
          try {
            if (route === '/plan') {
              const input = readTopicBuildInput(body)
              if (!input || typeof body.sourceStamp !== 'string' || !/^[a-f0-9]{64}$/.test(body.sourceStamp)) throw new BuildError('INVALID_INPUT')
              return send(res, 200, await plan(input, body.sourceStamp))
            }
            const actions = { '/apply': 'planned', '/verify': 'verifyFailed', '/reconcile': 'unknown', '/resume': 'reconciled' }
            const action = Object.entries(actions).find(([key]) => key === route)
            if (!action) return send(res, 404, { code: 'LOCAL_OPERATION_FAILED' })
            const record = await load(endpoint, body.index)
            if (!record || record.job.id !== body.id || record.job.planId !== body.planId
              || effective(record.job).state !== action[1] || body.approved !== true
              || (route === '/apply' && body.sourceStamp !== record.job.sourceStamp)) throw new BuildError('PLAN_CHANGED')
            await requireNative(root, cli)
            record.job.state = route === '/verify' ? 'verifying' : route === '/reconcile' ? 'reconciling' : 'applying'
            record.job.startedAt = Date.now()
            delete record.job.code
            running.add(record.job.id)
            try { await save(record) } catch (error) { running.delete(record.job.id); throw error }
            void operate(record, action[0].slice(1))
            return send(res, 202, record.job)
          } finally {
            locks.delete(lock)
          }
        } catch (error) {
          send(res, 400, { code: failure(error) })
        }
      })
    },
  }
}
