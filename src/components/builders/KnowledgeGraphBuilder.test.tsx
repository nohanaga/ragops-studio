// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createOrUpdateKnowledgeSource, listIndexes } from '../../lib/aiSearchRest'
import type { JsonObject } from '../../app/json'
import { GraphBuildError, graphBuildLocal, graphBuildRecords, hashGraphBuildValue, observeEntity, preflightEntity } from '../../lib/graphBuild'
import type { EntityJob } from '../../lib/graphBuildModel'
import type { SharedLlmConfig } from '../../hooks/useSharedLlmConfig'
import { KnowledgeGraphBuilder } from './KnowledgeGraphBuilder'

vi.mock('../../lib/aiSearchRest')
vi.mock('../../lib/graphBuild', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/graphBuild')>()
  return {
    ...actual, graphBuildLocal: vi.fn(), hashGraphBuildValue: vi.fn(), preflightEntity: vi.fn(), observeEntity: vi.fn(),
    graphBuildRecords: { ...actual.graphBuildRecords, entities: vi.fn(), addEntity: vi.fn() },
  }
})
vi.mock('./GraphJsonEditor', () => ({ GraphJsonEditor: () => null }))

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('shows how to enable graph building when the local adapter is off', async () => {
  vi.mocked(graphBuildLocal).mockRejectedValue(new GraphBuildError('LOCAL_DISABLED'))
  vi.mocked(graphBuildRecords.entities).mockResolvedValue([])
  const profile = { endpoint: 'https://test.search.windows.net', apiVersion: '2026-11-01-preview', authType: 'bearer' as const, bearerToken: 'test-token' }
  render(<KnowledgeGraphBuilder active profile={profile} language="en" theme="dark" ontologyJson="{}"
    sharedLlm={{ profiles: [], defaultProfileId: '' } as unknown as SharedLlmConfig}
    onOpenLlmSettings={vi.fn()} onOpenOntology={vi.fn()} onOpenPlayground={vi.fn()} />)
  expect(await screen.findByText('Graph building is not enabled.')).toBeVisible()
  expect(screen.getByText('npm run dev:graph')).toBeVisible()
})

it('groups the topic inputs by purpose and detects the source embedding model from the index', async () => {
  const endpoint = 'https://test.search.windows.net'
  const profile = { endpoint, apiVersion: '2026-11-01-preview', authType: 'bearer' as const, bearerToken: 'test-token' }
  const index: JsonObject = {
    name: 'chunks',
    fields: [
      { name: 'id', type: 'Edm.String', key: true }, { name: 'text', type: 'Edm.String', retrievable: true },
      { name: 'vec', type: 'Collection(Edm.Single)', dimensions: 1536, vectorSearchProfile: 'p1' },
    ],
    vectorSearch: { profiles: [{ name: 'p1', vectorizer: 'v1' }], vectorizers: [{ name: 'v1', azureOpenAIParameters: { modelName: 'text-embedding-3-small' } }] },
  }
  vi.mocked(graphBuildLocal).mockResolvedValue({ topic: true })
  vi.mocked(graphBuildRecords.entities).mockResolvedValue([])
  vi.mocked(listIndexes).mockResolvedValue({ ok: true, status: 200, requestId: 'test-id', url: '/test', response: { value: [index] } })
  render(<KnowledgeGraphBuilder active profile={profile} language="en" theme="dark" ontologyJson="{}"
    sharedLlm={{ profiles: [], defaultProfileId: '' } as unknown as SharedLlmConfig}
    onOpenLlmSettings={vi.fn()} onOpenOntology={vi.fn()} onOpenPlayground={vi.fn()} />)
  fireEvent.change(await screen.findByRole('combobox', { name: 'Graph kind' }), { target: { value: 'topic' } })
  fireEvent.change(await screen.findByRole('combobox', { name: 'Content index' }), { target: { value: 'chunks' } })
  expect(screen.getByRole('textbox', { name: /^Embedding model of the source vectors/ })).toHaveValue('')
  fireEvent.change(screen.getByRole('combobox', { name: 'Vector field' }), { target: { value: 'vec' } })
  expect(screen.getByRole('textbox', { name: /^Embedding model of the source vectors/ })).toHaveValue('text-embedding-3-small')
  const titles = Array.from(document.querySelectorAll('section.kgAdvanced > .section__subtitle')).map((node) => node.textContent)
  expect(titles).toEqual(['Source index', 'Topic index to create', 'Model that names the topics', 'Azure location'])
})

it('waits for approval before creating a source and resumes monitoring without resending the create', async () => {
  const onOpenPlayground = vi.fn()
  const endpoint = 'https://test.search.windows.net'
  const ready = { kind: 'entity' as const, endpoint, indexName: 'built-graph', sourceName: 'source' }
  const profile = { endpoint, apiVersion: '2026-11-01-preview', authType: 'bearer' as const, bearerToken: 'test-token' }
  const llm = (id: string, modelType: 'chat' | 'embeddings', deployment: string, provider: 'azure-openai' | 'lmstudio' = 'azure-openai') => ({
    id, name: id, provider, endpoint: 'https://model.openai.azure.com', authMode: 'apiKey' as const, apiKey: 'must-not-be-sent',
    bearerToken: '', deployment, apiVersion: '2024-12-01-preview', modelType,
  })
  const sharedLlm = {
    profiles: [llm('local-chat', 'chat', 'local-model', 'lmstudio'), llm('azure-chat', 'chat', 'gpt-5.6-luna'), llm('azure-embedding', 'embeddings', 'text-embedding-3-small')],
    defaultProfileId: 'azure-chat',
  } as unknown as SharedLlmConfig
  const ontologyJson = '{"@context":{"owl":"http://www.w3.org/2002/07/owl#","ex":"https://schema.search.azure.com/entities#"},"@graph":[{"@id":"ex:City","@type":"owl:Class"}]}'
  const builder = <KnowledgeGraphBuilder active profile={profile} language="en" theme="dark" ontologyJson={ontologyJson}
    sharedLlm={sharedLlm} onOpenLlmSettings={vi.fn()} onOpenOntology={vi.fn()} onOpenPlayground={onOpenPlayground} />
  const saved: EntityJob[] = []
  vi.mocked(graphBuildLocal).mockResolvedValue({ topic: false })
  vi.mocked(graphBuildRecords.entities).mockImplementation(async () => [...saved])
  vi.mocked(graphBuildRecords.addEntity).mockImplementation(async (job) => { saved.push(job); return [job.endpoint, job.sourceName] })
  vi.mocked(hashGraphBuildValue).mockResolvedValue('verified-hash')
  vi.mocked(observeEntity).mockResolvedValue({ state: 'complete', evidence: true, result: ready })
  vi.mocked(createOrUpdateKnowledgeSource).mockResolvedValue({ ok: true, status: 201, requestId: 'test-id', url: '/test', response: {} })

  const mounted = render(builder)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Check inputs and review plan' })).toBeEnabled())
  for (const [label, value] of [
    ['Source storage resource ID', '/subscriptions/12345678-1234-1234-1234-123456789012/resourceGroups/rg/providers/Microsoft.Storage/storageAccounts/account'],
    ['Blob container', 'docs'], ['New knowledge source name', 'source'], ['Graph name', 'relations'],
  ]) {
    fireEvent.change(screen.getByRole('textbox', { name: new RegExp(`^${label}`) }), { target: { value } })
  }
  // The chat and embeddings profiles supply endpoint, deployment and (here) the model name. Non Azure OpenAI profiles are not offered.
  expect(screen.queryByRole('option', { name: 'local-chat' })).not.toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Chat model' })).toHaveValue('gpt-5.6-luna')
  expect(screen.getByRole('textbox', { name: 'Embedding model' })).toHaveValue('text-embedding-3-small')
  fireEvent.click(screen.getByRole('button', { name: 'Check inputs and review plan' }))
  const start = await screen.findByRole('button', { name: 'Start build' })
  expect(preflightEntity).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.objectContaining({
    modelEndpoint: 'https://model.openai.azure.com', deployment: 'gpt-5.6-luna', model: 'gpt-5.6-luna',
    embeddingEndpoint: 'https://model.openai.azure.com', embeddingDeployment: 'text-embedding-3-small', embeddingModel: 'text-embedding-3-small',
  }))
  expect(start).toBeDisabled()
  expect(createOrUpdateKnowledgeSource).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('checkbox', { name: 'I approve the changes shown above' }))
  fireEvent.click(start)
  const open = await screen.findByRole('button', { name: 'Open in Playground' })
  fireEvent.click(open)
  expect(onOpenPlayground).toHaveBeenCalledWith(ready)
  expect(createOrUpdateKnowledgeSource).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ createOnly: true, knowledgeSourceName: 'source' }))

  mounted.unmount()
  render(builder)
  expect(await screen.findByRole('button', { name: 'Open in Playground' })).toBeEnabled()
  expect(observeEntity).toHaveBeenCalledTimes(2)
  expect(createOrUpdateKnowledgeSource).toHaveBeenCalledOnce()
})
