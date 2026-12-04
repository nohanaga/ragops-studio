export const GRAPH_BUILD_ROUTE = '/api-graph-build'
export const SEARCH_NAME = /^[a-z0-9](?:[a-z0-9-]{0,126}[a-z0-9])?$/
const FIELD = /^[a-zA-Z][a-zA-Z0-9_]{0,127}$/
const RESOURCE_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
export const STORAGE_ID = /^\/subscriptions\/[a-f0-9-]{36}\/resourceGroups\/[a-z0-9_.()-]{1,90}\/providers\/Microsoft\.Storage\/storageAccounts\/[a-z0-9]{3,24}$/i

export type TopicBuildInput = {
  endpoint: string
  tenant: string
  subscription: string
  group: string
  index: string
  dataset: string
  keyField: string
  textField: string
  vectorField: string
  sourceField: string
  embeddingModel: string
  modelEndpoint: string
  modelGroup: string
  modelSubscription: string
  deployment: string
  model: string
}

export type TopicJob = {
  id: string
  endpoint: string
  index: string
  state: 'planned' | 'applying' | 'verifying' | 'verified' | 'unknown' | 'reconciling' | 'reconciled' | 'verifyFailed'
  planId: string
  targetPrefix: string
  approval: string
  sourceStamp: string
  updatedAt: number
  startedAt?: number
  target?: string
  generation?: string
  count?: number
  present?: number
  missing?: number
  code?: string
}

export type GraphBuildResult = {
  endpoint: string
  kind: 'entity' | 'topic'
  indexName: string
  sourceName?: string
  graphName?: string
  definitionId?: string
}

export type EntityJob = {
  id: string
  endpoint: string
  sourceName: string
  graphName: string
  ontologyHash: string
  startedAt: number
}

export function searchService(endpoint: string): string | undefined {
  return /^https:\/\/([a-z0-9-]+)\.search\.(?:windows\.net|azure\.com)\/?$/i.exec(endpoint.trim())?.[1].toLowerCase()
}

export function isModelEndpoint(endpoint: string): boolean {
  return /^https:\/\/[a-z0-9-]+\.openai\.azure\.com\/?$/i.test(endpoint)
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function readTopicBuildInput(value: unknown): TopicBuildInput | undefined {
  if (!isRecord(value)) return
  const { endpoint, tenant, subscription, group, index, dataset, keyField, textField, vectorField, sourceField, embeddingModel, modelEndpoint, modelGroup, modelSubscription, deployment, model } = value
  const groupName = /^[a-zA-Z0-9][a-zA-Z0-9_.()-]{0,89}$/
  if (typeof endpoint !== 'string' || !searchService(endpoint)
    || typeof tenant !== 'string' || !UUID.test(tenant)
    || typeof subscription !== 'string' || !UUID.test(subscription)
    || typeof group !== 'string' || !groupName.test(group)
    || typeof index !== 'string' || !SEARCH_NAME.test(index)
    || typeof dataset !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(dataset)
    || typeof keyField !== 'string' || !FIELD.test(keyField)
    || typeof textField !== 'string' || !FIELD.test(textField)
    || typeof vectorField !== 'string' || !FIELD.test(vectorField)
    || typeof sourceField !== 'string' || (sourceField !== '' && !FIELD.test(sourceField))
    || typeof embeddingModel !== 'string' || !RESOURCE_NAME.test(embeddingModel)
    || typeof modelEndpoint !== 'string' || !isModelEndpoint(modelEndpoint)
    || typeof modelGroup !== 'string' || (modelGroup !== '' && !groupName.test(modelGroup))
    || typeof modelSubscription !== 'string' || (modelSubscription !== '' && !UUID.test(modelSubscription))
    || typeof deployment !== 'string' || !RESOURCE_NAME.test(deployment)
    || typeof model !== 'string' || !RESOURCE_NAME.test(model)) return
  return { endpoint, tenant, subscription, group, index, dataset, keyField, textField, vectorField, sourceField, embeddingModel, modelEndpoint, modelGroup, modelSubscription, deployment, model }
}
