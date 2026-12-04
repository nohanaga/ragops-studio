import { describe, expect, it } from 'vitest'
import { createOrUpdateKnowledgeSource, getGraphBuildStatus } from './aiSearchRest'
import { detectVectorModel, entityDefinition, entitySyncProgress, graphBuildRecords, graphDefinitionId, guessModelName, llmChoice, ontologyValue } from './graphBuild'
import { readTopicBuildInput, type EntityJob } from './graphBuildModel'
import { server } from '../test/mswServer'
import { http, HttpResponse } from 'msw'

const profile = { endpoint: 'https://example.search.windows.net', apiVersion: '2026-11-01-preview', authType: 'bearer' as const, bearerToken: 'test-token' }
const azId = '12345678-1234-1234-1234-123456789012'
const entity = {
  storageId: `/subscriptions/${azId}/resourceGroups/rg/providers/Microsoft.Storage/storageAccounts/storage`,
  cacheId: '', folder: '', container: 'test-docs', sourceName: 'source', graphName: 'example',
  modelEndpoint: 'https://test.openai.azure.com', model: 'gpt-5.6-luna', deployment: 'chat',
  embeddingEndpoint: 'https://embed.openai.azure.com', embeddingModel: 'text-embedding-3-small', embeddingDeployment: 'embed',
}
const jsonld = {
  '@context': { owl: 'http://www.w3.org/2002/07/owl#', ex: 'https://schema.search.azure.com/entities#' },
  '@graph': [{ '@id': 'ex:Person', '@type': 'owl:Class' }],
}

describe('entity graph construction', () => {
  it('creates a new managed source with a keyless cache and never overwrites an existing source', async () => {
    const definition = entityDefinition({ ...entity, cacheId: entity.storageId }, JSON.stringify(jsonld), 'job')
    let sawWrite = false
    server.use(http.put(/\/knowledgesources\('source'\)$/, async ({ request }) => {
      sawWrite = true
      expect(new URL(request.url).searchParams.get('api-version')).toBe('2026-11-01-preview')
      expect(request.headers.get('if-none-match')).toBe('*')
      expect(request.headers.get('authorization')).toBe('Bearer test-token')
      expect(await request.json()).toMatchObject({
        kind: 'azureBlob',
        azureBlobParameters: {
          connectionString: `ResourceId=${entity.storageId}`,
          ingestionParameters: {
            cache: { enableReprocessing: true, storageConnectionString: `ResourceId=${entity.storageId}` },
            chatCompletionModel: { azureOpenAIParameters: { resourceUri: entity.modelEndpoint, deploymentId: 'chat', modelName: 'gpt-5.6-luna' } },
            embeddingModel: { azureOpenAIParameters: { resourceUri: entity.embeddingEndpoint, deploymentId: 'embed', modelName: 'text-embedding-3-small' } },
          },
          graphExtraction: { ontology: { kind: 'inline', value: JSON.stringify(jsonld) } },
        },
      })
      return HttpResponse.json({ error: { message: 'Conflict' } }, { status: 412 })
    }))
    const result = await createOrUpdateKnowledgeSource({ profile: { ...profile, endpoint: 'https://example.test' }, knowledgeSourceName: 'source', body: definition, createOnly: true })
    expect(sawWrite).toBe(true)
    expect(result).toMatchObject({ ok: false, status: 412 })
  })

  it('does not confuse active, stale, or failed synchronization with completion', () => {
    const started = Date.parse('2026-12-04T00:00:00Z')
    const last = { endTime: '2026-12-04T00:01:00Z', itemsUpdatesFailed: 0, graphStatistics: { triplesWritten: 4 } }
    expect(entitySyncProgress({ synchronizationStatus: 'active' }, started).done).toBe(false)
    expect(entitySyncProgress({ lastSynchronizationState: last, currentSynchronizationState: {} }, started).done).toBe(false)
    expect(entitySyncProgress({ lastSynchronizationState: { ...last, endTime: '2026-12-03T23:55:00Z' } }, started).done).toBe(false)
    expect(entitySyncProgress({ lastSynchronizationState: { ...last, itemsUpdatesFailed: 1 } }, started)).toMatchObject({ done: false, failed: true })
    expect(entitySyncProgress({ lastSynchronizationState: last }, started)).toMatchObject({ done: true, written: 4 })
  })

  it('rejects remote ontology imports and oversized inline payloads', () => {
    expect(ontologyValue(entityDefinition(entity, JSON.stringify(jsonld), 'job'))).toBe(JSON.stringify(jsonld))
    const external = { ...jsonld, '@context': { ...jsonld['@context'], '@import': 'https://example.org/context.jsonld' } }
    expect(() => entityDefinition(entity, JSON.stringify(external), 'job')).toThrow('ONTOLOGY_INVALID')
    expect(() => entityDefinition(entity, JSON.stringify({ ...jsonld, extra: 'あ'.repeat(65_536) }), 'job')).toThrow('ONTOLOGY_INVALID')
  })

  it('persists only one pending create journal for a service and source name', async () => {
    const job: EntityJob = { endpoint: profile.endpoint, sourceName: 'dedup-source', id: 'one', graphName: 'sample', ontologyHash: 'hash', startedAt: 1 }
    await graphBuildRecords.addEntity(job)
    try {
      await expect(graphBuildRecords.addEntity({ ...job, id: 'two' })).rejects.toMatchObject({ name: 'ConstraintError' })
      expect(await graphBuildRecords.entities(profile.endpoint)).toContainEqual(job)
    } finally { await graphBuildRecords.removeEntity(job) }
  })

  it('retains the Retry-After interval and request ID on a throttled status check', async () => {
    server.use(http.get(/\/knowledgesources\('source'\)\/status$/, () =>
      HttpResponse.json({ error: { message: 'Throttled' } }, { status: 429, headers: { 'Retry-After': '12', 'request-id': 'throttled-req' } })))
    await expect(getGraphBuildStatus({ profile: { ...profile, endpoint: 'https://example.test' }, knowledgeSourceName: 'source' })).resolves.toMatchObject({
      ok: false, status: 429, retryAfterMs: 12000, requestId: 'throttled-req',
    })
  })
})

describe('topic graph construction', () => {
  it('uses only the endpoint and deployment from an Azure OpenAI LLM profile', () => {
    const base = { id: 'one', name: 'Chat', provider: 'azure-openai' as const, endpoint: 'https://Test.openai.azure.com/', authMode: 'apiKey' as const,
      apiKey: 'must-not-be-used', bearerToken: '', deployment: ' gpt-5.6-luna ', apiVersion: '2024-12-01-preview' }
    expect(llmChoice(base)).toEqual({ endpoint: 'https://Test.openai.azure.com', deployment: 'gpt-5.6-luna' })
    expect(() => llmChoice({ ...base, provider: 'openai' })).toThrow('LLM_PROFILE_INVALID')
    expect(() => llmChoice({ ...base, endpoint: 'https://test.openai.azure.com.example.net' })).toThrow('LLM_PROFILE_INVALID')
    expect(() => llmChoice({ ...base, deployment: ' ' })).toThrow('LLM_PROFILE_INVALID')
    expect(() => llmChoice(undefined)).toThrow('LLM_PROFILE_INVALID')
  })

  it('prefills the model name only when the deployment is named after a model', () => {
    expect(guessModelName('GPT-5.6-Luna')).toBe('gpt-5.6-luna')
    expect(guessModelName('text-embedding-3-small')).toBe('text-embedding-3-small')
    expect(guessModelName('prod-chat')).toBe('')
    expect(guessModelName()).toBe('')
  })

  it('reads the source embedding model from the vector field vectorizer', () => {
    const index = {
      fields: [{ name: 'vec', dimensions: 1536, vectorSearchProfile: 'p1' }, { name: 'other', dimensions: 3072, vectorSearchProfile: 'missing' }],
      vectorSearch: {
        profiles: [{ name: 'p1', vectorizer: 'v1' }],
        vectorizers: [{ name: 'v1', azureOpenAIParameters: { modelName: ' text-embedding-3-small ' } }],
      },
    }
    expect(detectVectorModel(index, 'vec')).toBe('text-embedding-3-small')
    expect(detectVectorModel(index, 'other')).toBe('')
    expect(detectVectorModel(index, 'unknown')).toBe('')
    expect(detectVectorModel({ fields: [] }, 'vec')).toBe('')
    expect(detectVectorModel(undefined, 'vec')).toBe('')
  })

  it('accepts structured Azure inputs but rejects arbitrary arguments and endpoints', () => {
    const input = {
      endpoint: profile.endpoint, tenant: azId, subscription: azId, group: 'rg', dataset: 'test-dataset', index: 'source',
      keyField: 'uid', textField: 'snippet', sourceField: '', vectorField: 'embedding',
      embeddingModel: 'text-embedding-3-small', modelEndpoint: entity.modelEndpoint, modelGroup: '', modelSubscription: '', model: entity.model, deployment: entity.deployment,
    }
    expect(readTopicBuildInput(input)).toEqual(input)
    expect(readTopicBuildInput({ ...input, index: '--unexpected' })).toBeUndefined()
    expect(readTopicBuildInput({ ...input, modelEndpoint: 'https://test.openai.azure.com.example.net' })).toBeUndefined()
  })

  it('does not treat a changed graph definition as a verified topic index', async () => {
    const index = { name: 'topics', graphProfile: { kind: 'edgeList' } }
    expect(await graphDefinitionId({ '@odata.etag': 'new', ...index })).toBe(await graphDefinitionId(index))
    expect(await graphDefinitionId({ ...index, description: 'other generation' })).not.toBe(await graphDefinitionId(index))
    expect(await graphDefinitionId({ '@odata.etag': 'new', ...index }, true)).not.toBe(await graphDefinitionId(index, true))
  })
})
