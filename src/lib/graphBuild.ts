import { openDB, type DBSchema } from 'idb'
import { isJsonObject, type JsonObject } from '../app/json'
import {
  getGraphBuildStatus, getIndexDefinition, getIndexStatistics, getIndexerStatus, getKnowledgeSource, listKnowledgeSources,
  queryKnowledgeGraph, searchDocuments, type RestResult,
} from './aiSearchRest'
import { GRAPH_BUILD_ROUTE, isModelEndpoint, isRecord, SEARCH_NAME, STORAGE_ID, type EntityJob, type GraphBuildResult, type TopicBuildInput, type TopicJob } from './graphBuildModel'
import { buildGraphStarterQuery, buildKnowledgeGraph, graphMappings, graphProvenanceIndexName, graphResultEvidenceIds, getManagedGraphOwner, hasGqlControlCharacter, parseOntology, requireObject, responseDocuments } from './knowledgeGraph'
import type { ConnectionProfile, LlmModelProfile } from './model'
import { loadTopicHierarchy } from './topicGraphReader'
import type { Language } from './translations'

export type GraphBuildConnection = { profile: ConnectionProfile; language: Language; signal?: AbortSignal }
export type EntityBuildInput = {
  storageId: string; container: string; folder: string; cacheId: string; sourceName: string; graphName: string
  modelEndpoint: string; deployment: string; model: string
  embeddingEndpoint: string; embeddingDeployment: string; embeddingModel: string
}

/** The endpoint and deployment name that a build takes from an LLM profile. Keys and tokens in the profile are never read. */
export type LlmChoice = { endpoint: string; deployment: string }

export function llmChoice(profile: LlmModelProfile | undefined): LlmChoice {
  const endpoint = profile?.endpoint.trim().replace(/\/+$/, '') ?? ''
  const deployment = profile?.deployment.trim() ?? ''
  if (profile?.provider !== 'azure-openai' || !isModelEndpoint(endpoint) || !deployment) throw new GraphBuildError('LLM_PROFILE_INVALID')
  return { endpoint, deployment }
}

/** Reads the embedding model that produced a vector field's data from the index's own vectorizer, so it need not be typed. */
export function detectVectorModel(index: JsonObject | undefined, vectorField: string): string {
  if (!index || !Array.isArray(index.fields) || !isJsonObject(index.vectorSearch ?? null)) return ''
  const search = index.vectorSearch as JsonObject
  const named = (items: unknown, name: unknown) => Array.isArray(items)
    ? items.filter(isJsonObject).find((item) => typeof name === 'string' && item.name === name) : undefined
  const field = index.fields.filter(isJsonObject).find((item) => item.name === vectorField)
  const profile = named(search.profiles, field?.vectorSearchProfile)
  const parameters = named(search.vectorizers, profile?.vectorizer)?.azureOpenAIParameters
  const modelName = isJsonObject(parameters ?? null) ? (parameters as JsonObject).modelName : undefined
  return typeof modelName === 'string' ? modelName.trim() : ''
}

/** Profiles keep the deployment name only, so the model name is prefilled only when the deployment is named after the model. */
export function guessModelName(deployment = ''): string {
  const name = deployment.trim().toLowerCase()
  return /^(gpt-|o\d|text-embedding-)[a-z0-9._-]*$/.test(name) ? name : ''
}

export class GraphBuildError extends Error {
  code: string
  requestId?: string
  retryAfterMs?: number
  resourceName?: string
  constructor(code: string, requestId?: string, retryAfterMs?: number, resourceName?: string) {
    super(code)
    this.code = code
    this.requestId = requestId
    this.retryAfterMs = retryAfterMs
    this.resourceName = resourceName
  }
}

export const buildEndpoint = (profile: ConnectionProfile) => profile.endpoint.trim().toLowerCase().replace(/\/$/, '')

export function unwrapBuild(result: RestResult) {
  if (!result.ok) throw new GraphBuildError(`HTTP_${result.status}`, result.requestId, result.retryAfterMs)
  return result.response
}

export async function graphBuildLocal<T>(path: string, body: object, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL.replace(/\/$/, '')}${GRAPH_BUILD_ROUTE}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-ragops-graph-build': '1' },
    body: JSON.stringify(body), signal, cache: 'no-store',
  })
  if (!res.headers.get('content-type')?.includes('application/json')) throw new GraphBuildError('LOCAL_DISABLED')
  const value = await res.json()
  if (!res.ok) throw new GraphBuildError(isRecord(value) && typeof value.code === 'string' ? value.code : 'LOCAL_OPERATION_FAILED')
  return value
}

export async function hashGraphBuildValue(input: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (!isRecord(value)) return JSON.stringify(value)
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`
}

export function graphDefinitionId(definition: JsonObject, includeETag = false): Promise<string> {
  return hashGraphBuildValue(stableJson(Object.fromEntries(Object.entries(definition).filter(([key]) => !key.startsWith('@odata.') || (includeETag && key === '@odata.etag')))))
}

function ontologyForBuild(text: string): string {
  try {
    const ontology = parseOntology(text)
    const context = requireObject(ontology.document['@context'], '@context')
    const forbidden = new Set(['@import', '@context'])
    const inspect = (value: unknown): boolean => Array.isArray(value) ? value.some(inspect)
      : isRecord(value) && Object.entries(value).some(([key, child]) => forbidden.has(key) || inspect(child))
    if (inspect(context) || inspect(ontology.entries) || !ontology.graph.nodes.length || ontology.entries.length > 128) {
      throw new GraphBuildError('ONTOLOGY_INVALID')
    }
    const expand = (value: string) => {
      const separator = value.indexOf(':')
      const prefix = context[value.slice(0, separator)]
      const namespace = typeof prefix === 'string' ? prefix : isRecord(prefix) ? prefix['@id'] : undefined
      return separator > 0 && typeof namespace === 'string' ? namespace + value.slice(separator + 1) : value
    }
    const owl = 'http://www.w3.org/2002/07/owl#'
    const rdfs = 'http://www.w3.org/2000/01/rdf-schema#'
    const classes = new Set(ontology.graph.nodes.map(({ id }) => id))
    for (const entry of ontology.entries) {
      const type = typeof entry['@type'] === 'string' ? expand(entry['@type']) : undefined
      if (type !== `${owl}Class` && type !== `${owl}ObjectProperty` && type !== `${owl}DatatypeProperty`) throw new GraphBuildError('ONTOLOGY_INVALID')
      if (type === `${owl}DatatypeProperty`) {
        const getRef = (suffix: string) => Object.entries(entry).find(([key]) => expand(key) === `${rdfs}${suffix}`)?.[1]
        const domain = getRef('domain')
        const range = getRef('range')
        if (!isJsonObject(domain) || typeof domain['@id'] !== 'string' || !classes.has(expand(domain['@id']))
          || !isJsonObject(range) || typeof range['@id'] !== 'string' || !/^http:\/\/www\.w3\.org\/2001\/XMLSchema#[a-zA-Z]+$/.test(expand(range['@id']))) {
          throw new GraphBuildError('ONTOLOGY_INVALID')
        }
      }
    }
    const value = JSON.stringify(ontology.document)
    if (value.length > 65_536) throw new GraphBuildError('ONTOLOGY_INVALID')
    return value
  } catch {
    throw new GraphBuildError('ONTOLOGY_INVALID')
  }
}

export function entityDefinition(input: EntityBuildInput, ontology: string, id: string): JsonObject {
  if (!STORAGE_ID.test(input.storageId) || (input.cacheId && !STORAGE_ID.test(input.cacheId))
    || !/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){1,61}[a-z0-9]$/.test(input.container)
    || !SEARCH_NAME.test(input.sourceName) || !SEARCH_NAME.test(input.graphName)
    || !isModelEndpoint(input.modelEndpoint) || !isModelEndpoint(input.embeddingEndpoint)
    || hasGqlControlCharacter(input.folder)
    || [input.deployment, input.model, input.embeddingDeployment, input.embeddingModel].some((value) => !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(value))) {
    throw new GraphBuildError('INVALID_INPUT')
  }
  const azureOpenAI = (resourceUri: string, deploymentId: string, modelName: string) => ({
    kind: 'azureOpenAI', azureOpenAIParameters: { resourceUri, deploymentId, modelName },
  })
  return {
    name: input.sourceName,
    description: `RAGOps Studio graph build ${id}`,
    kind: 'azureBlob',
    resultsProcessing: 'none',
    azureBlobParameters: {
      connectionString: `ResourceId=${input.storageId}`,
      containerName: input.container,
      ...(input.folder ? { folderPath: input.folder } : {}),
      ingestionParameters: {
        contentExtractionMode: 'minimal',
        disableImageVerbalization: true,
        chatCompletionModel: azureOpenAI(input.modelEndpoint, input.deployment, input.model),
        embeddingModel: azureOpenAI(input.embeddingEndpoint, input.embeddingDeployment, input.embeddingModel),
        ...(input.cacheId ? { cache: { storageConnectionString: `ResourceId=${input.cacheId}`, enableReprocessing: true } } : {}),
      },
      graphExtraction: { graphName: input.graphName, ontology: { kind: 'inline', name: input.graphName, value: ontologyForBuild(ontology) } },
    },
  }
}

export function ontologyValue(definition: JsonObject) {
  const blob = requireObject(definition.azureBlobParameters ?? null, 'azureBlobParameters')
  const extraction = requireObject(blob.graphExtraction ?? null, 'graphExtraction')
  const ontology = requireObject(extraction.ontology ?? null, 'ontology')
  if (ontology.kind !== 'inline' || typeof ontology.value !== 'string') throw new GraphBuildError('ONTOLOGY_INVALID')
  return ontology.value
}

export async function preflightEntity(connection: GraphBuildConnection, input: EntityBuildInput) {
  const [existing, stats] = await Promise.all([
    getKnowledgeSource({ ...connection, knowledgeSourceName: input.sourceName }),
    getGraphBuildStatus(connection),
    graphBuildLocal('/storage', { storageId: input.storageId, cacheId: input.cacheId, container: input.container }, connection.signal),
  ])
  if (existing.ok) throw new GraphBuildError('SOURCE_EXISTS', existing.requestId)
  if (existing.status !== 404) unwrapBuild(existing)
  const { counters } = requireObject(unwrapBuild(stats), 'Service statistics')
  for (const [key, count] of Object.entries({ indexesCount: 2, knowledgeSourcesCount: 1, dataSourcesCount: 1, indexersCount: 1, skillsetCount: 1 })) {
    const item = isJsonObject(counters) ? counters[key] : undefined
    if (!isJsonObject(item) || typeof item.quota !== 'number' || typeof item.usage !== 'number' || item.quota - item.usage < count) {
      throw new GraphBuildError('CAPACITY_REQUIRED', stats.requestId)
    }
  }
}

export type EntityProgress = {
  state: 'locating' | 'synchronizing' | 'empty' | 'complete'
  processed?: number; written?: number; requestId?: string; evidence?: boolean; result?: GraphBuildResult
}

export function entitySyncProgress(status: JsonObject, startedAt: number) {
  const current = isJsonObject(status.currentSynchronizationState) ? status.currentSynchronizationState : undefined
  const last = isJsonObject(status.lastSynchronizationState) ? status.lastSynchronizationState : undefined
  const end = typeof last?.endTime === 'string' ? Date.parse(last.endTime) : NaN
  const recent = Number.isFinite(end) && end >= startedAt - 120_000
  const sync = current ?? (recent ? last : undefined)
  const graph = isJsonObject(sync?.graphStatistics) ? sync.graphStatistics : undefined
  return {
    done: status.currentSynchronizationState == null && recent && last?.itemsUpdatesFailed === 0,
    failed: status.currentSynchronizationState == null && recent && typeof last?.itemsUpdatesFailed === 'number' && last.itemsUpdatesFailed > 0,
    processed: typeof sync?.itemsUpdatesProcessed === 'number' ? sync.itemsUpdatesProcessed : undefined,
    written: typeof graph?.triplesWritten === 'number' ? graph.triplesWritten : undefined,
  }
}

export async function observeEntity(connection: GraphBuildConnection, job: EntityJob): Promise<EntityProgress> {
  const source = await getKnowledgeSource({ ...connection, knowledgeSourceName: job.sourceName })
  if (!source.ok && source.status === 404) return { state: 'locating', requestId: source.requestId }
  const definition = requireObject(unwrapBuild(source), 'Knowledge source')
  const blob = requireObject(definition.azureBlobParameters ?? null, 'azureBlobParameters')
  const extraction = requireObject(blob.graphExtraction ?? null, 'graphExtraction')
  if (definition.kind !== 'azureBlob' || definition.name !== job.sourceName
    || definition.description !== `RAGOps Studio graph build ${job.id}` || extraction.graphName !== job.graphName
    || await hashGraphBuildValue(ontologyValue(definition)) !== job.ontologyHash) throw new GraphBuildError('SOURCE_OWNERSHIP_UNCONFIRMED', source.requestId)
  const status = await getGraphBuildStatus({ ...connection, knowledgeSourceName: job.sourceName })
  if (!status.ok && status.status === 404) return { state: 'locating', requestId: status.requestId }
  const sync = entitySyncProgress(requireObject(unwrapBuild(status), 'Synchronization state'), job.startedAt)
  const resources = isJsonObject(blob.createdResources) ? blob.createdResources : {}
  if (sync.failed) {
    const indexer = typeof resources.indexer === 'string' ? resources.indexer : undefined
    const diagnostic = indexer
      ? await getIndexerStatus({ ...connection, apiVersion: connection.profile.apiVersion, indexerName: indexer })
      : undefined
    throw new GraphBuildError('SYNC_FAILED', diagnostic?.requestId ?? status.requestId, undefined, indexer)
  }
  if (!sync.done || typeof resources.graphIndex !== 'string' || typeof resources.index !== 'string') {
    return { state: 'synchronizing', ...sync, requestId: status.requestId }
  }
  const graph = requireObject(unwrapBuild(await getIndexDefinition({
    ...connection, apiVersion: connection.profile.apiVersion, indexName: resources.graphIndex,
  })), 'Graph index')
  const nameField = graphMappings(graph).graphNameField
  if (typeof nameField !== 'string' || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(nameField)
    || graphProvenanceIndexName(graph) !== resources.index) throw new GraphBuildError('GRAPH_BINDING_INVALID')
  const filter = `${nameField} eq '${job.graphName}'`
  const result: GraphBuildResult = { kind: 'entity', endpoint: job.endpoint, indexName: resources.graphIndex, sourceName: job.sourceName, graphName: job.graphName }
  const search = await searchDocuments({
    ...connection, apiVersion: connection.profile.apiVersion, indexName: result.indexName, body: { search: '*', top: 1, filter },
  })
  const edges = responseDocuments(unwrapBuild(search))
  if (!edges.length) return { state: 'empty', ...sync, requestId: search.requestId, result }
  const gql = buildGraphStarterQuery(buildKnowledgeGraph(graph, edges))
  if (!gql) throw new GraphBuildError('GRAPH_BINDING_INVALID')
  const query = await queryKnowledgeGraph({
    ...connection, indexName: result.indexName, body: { gql, filter, provenance: { kind: 'hydrate', hydrateDocuments: {} } },
  })
  const response = unwrapBuild(query)
  if (!responseDocuments(response).length) return { state: 'empty', ...sync, requestId: query.requestId, result }
  const documents = requireObject(response, 'Graph query')['@search.graphProvenanceDocuments']
  const evidence = graphResultEvidenceIds(response).length > 0 && isJsonObject(documents) && Object.keys(documents).length > 0
  return { state: 'complete', ...sync, requestId: query.requestId, evidence, result }
}

export async function topicSourceStamp(connection: GraphBuildConnection, input: Pick<TopicBuildInput, 'index' | 'keyField' | 'textField' | 'sourceField' | 'vectorField'>) {
  const [index, sources] = await Promise.all([
    getIndexDefinition({ ...connection, indexName: input.index, apiVersion: connection.profile.apiVersion }),
    listKnowledgeSources(connection),
  ])
  const definition = requireObject(unwrapBuild(index), 'Content index')
  if (getManagedGraphOwner(responseDocuments(unwrapBuild(sources)), input.index)
    || definition.graphProfile != null || definition.oneLakeSecuritySource != null || definition.purviewEnabled === true
    || (definition.permissionFilterOption != null && definition.permissionFilterOption !== 'disabled')
    || !Array.isArray(definition.fields)) throw new GraphBuildError('TOPIC_SOURCE_UNSUPPORTED')
  const fields = definition.fields.filter(isJsonObject)
  if (fields.some((field) => field.permissionFilter != null)) throw new GraphBuildError('TOPIC_SOURCE_UNSUPPORTED')
  const byName = (name: string) => fields.find((field) => field.name === name)
  const text = byName(input.textField)
  const source = input.sourceField ? byName(input.sourceField) : undefined
  const vector = byName(input.vectorField)
  const vectorSearch = isJsonObject(definition.vectorSearch) ? definition.vectorSearch : {}
  const profiles = Array.isArray(vectorSearch.profiles) ? vectorSearch.profiles.filter(isJsonObject) : []
  const algorithms = Array.isArray(vectorSearch.algorithms) ? vectorSearch.algorithms.filter(isJsonObject) : []
  const profile = profiles.find((item) => item.name === vector?.vectorSearchProfile)
  const algorithm = algorithms.find((item) => item.name === profile?.algorithm)
  const metric = isJsonObject(algorithm?.hnswParameters) ? algorithm.hnswParameters.metric : undefined
  if (!byName(input.keyField)?.key || text?.type !== 'Edm.String' || text.retrievable !== true
    || (input.sourceField && (source?.type !== 'Edm.String' || source.retrievable !== true))
    || vector?.retrievable !== true || vector.stored === false || vector.searchable !== true
    || typeof vector.dimensions !== 'number' || vector.dimensions <= 0
    || algorithm?.kind !== 'hnsw' || (metric !== 'cosine' && metric !== 'dotProduct')) throw new GraphBuildError('TOPIC_SOURCE_UNSUPPORTED')
  return graphDefinitionId(definition)
}

export async function verifyBuiltTopic(connection: GraphBuildConnection, job: TopicJob): Promise<GraphBuildResult> {
  if (job.state !== 'verified' || !job.target || !job.generation || !job.count) throw new GraphBuildError('CLI_OUTPUT_INVALID')
  const apiVersion = connection.profile.apiVersion
  const [index, stats, source] = await Promise.all([
    getIndexDefinition({ ...connection, apiVersion, indexName: job.target }),
    getIndexStatistics({ ...connection, apiVersion, indexName: job.target }),
    getIndexDefinition({ ...connection, apiVersion, indexName: job.index }),
  ])
  const definition = requireObject(unwrapBuild(index), 'Topic index')
  if (await graphDefinitionId(requireObject(unwrapBuild(source), 'Content index')) !== job.sourceStamp) {
    throw new GraphBuildError('TOPIC_SOURCE_CHANGED', source.requestId)
  }
  if (requireObject(unwrapBuild(stats), 'Index statistics').documentCount !== job.count || graphMappings(definition).subjectIdField === undefined) {
    throw new GraphBuildError('TOPIC_COUNT_MISMATCH', stats.requestId)
  }
  await loadTopicHierarchy(connection, { topicIndex: job.target, topicDefinition: definition })
  return { kind: 'topic', endpoint: job.endpoint, indexName: job.target, definitionId: await graphDefinitionId(definition, true) }
}

interface GraphBuildDb extends DBSchema {
  entities: { key: [string, string]; value: EntityJob }
  topics: { key: [string, string]; value: GraphBuildResult }
}

let db: ReturnType<typeof openDB<GraphBuildDb>> | undefined
function records() {
  return db ??= openDB<GraphBuildDb>('ragops-graph-build', 1, {
    upgrade(database) {
      database.createObjectStore('entities', { keyPath: ['endpoint', 'sourceName'] })
      database.createObjectStore('topics', { keyPath: ['endpoint', 'indexName'] })
    },
  }).catch((error: unknown) => { db = undefined; throw error })
}

export const graphBuildRecords = {
  entities: async (endpoint: string) => (await (await records()).getAll('entities')).filter((item) => item.endpoint === endpoint).sort((a, b) => b.startedAt - a.startedAt),
  addEntity: async (job: EntityJob) => (await records()).add('entities', job),
  removeEntity: async (job: EntityJob) => {
    const transaction = (await records()).transaction('entities', 'readwrite')
    const key: [string, string] = [job.endpoint, job.sourceName]
    if ((await transaction.store.get(key))?.id === job.id) await transaction.store.delete(key)
    await transaction.done
  },
  topics: async (endpoint: string) => (await (await records()).getAll('topics')).filter((item) => item.endpoint === endpoint),
  saveTopic: async (result: GraphBuildResult) => (await records()).put('topics', result),
}
