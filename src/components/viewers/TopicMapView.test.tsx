// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SharedLlmConfig } from '../../hooks/useSharedLlmConfig'
import { callLlmEmbeddings } from '../../lib/llmProvider'
import type { ConnectionProfile } from '../../lib/model'
import { buildTopicHierarchy, TOPIC_GRAPH_NAME, type TopicGraphRow } from '../../lib/topicGraphCoverage'
import { findNearestTopics, loadChunkFields, searchChunksWithTopicGraph, type TopicWheelChunks } from '../../lib/topicGraphReader'
import { TopicMapView } from './TopicMapView'

vi.mock('../../lib/llmProvider', async (importOriginal) => ({ ...await importOriginal<typeof import('../../lib/llmProvider')>(), callLlmEmbeddings: vi.fn() }))
vi.mock('../../lib/topicGraphReader', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/topicGraphReader')>(),
  findNearestTopics: vi.fn(),
  loadChunkFields: vi.fn(),
  searchChunksWithTopicGraph: vi.fn(),
}))

const row = (fields: TopicGraphRow): TopicGraphRow => ({ graphName: TOPIC_GRAPH_NAME, ...fields })
const hierarchy = buildTopicHierarchy([
  row({ predicate: 'HasRootTopic', subjectId: 'topicgraph:topicgraph-topic', objectId: 'topic:1' }),
  row({ predicate: 'HasRootTopic', subjectId: 'topicgraph:topicgraph-topic', objectId: 'topic:2' }),
  row({ predicate: 'prop:title', subjectId: 'topic:1', objectString: 'Temples' }),
  row({ predicate: 'prop:title', subjectId: 'topic:2', objectString: 'Nature' }),
  row({ predicate: 'prop:proportion', subjectId: 'topic:1', objectDouble: 0.5 }),
  row({ predicate: 'prop:proportion', subjectId: 'topic:2', objectDouble: 0.5 }),
])

// Twelve chunks: k0-k5 lie near the x axis (topic:1), k6-k11 near the y axis (topic:2).
const keys = Array.from({ length: 12 }, (_, index) => `k${index}`)
const vectors = new Map<string, readonly number[]>(keys.map((key, index) => [key, index < 6 ? [1, 0.02 * index, 0] : [0.02 * index, 1, 0]]))
const chunks: TopicWheelChunks = {
  contentIndex: 'content', keyField: 'uid', textField: 'snippet', unassigned: 0, truncated: false, keyOrdered: true, vectors,
  assignments: new Map(keys.map((key, index) => [key, { leafId: index < 6 ? 'topic:1' : 'topic:2', score: 1 }])),
  binding: {
    sourceName: '', contentIndex: 'content', keyField: 'uid', vectorField: 'vec', profileName: 'topics', topicIndex: 'topic-index', topicDefinition: {},
    groupFields: ['title'], vectorMetric: 'cosine',
  },
}
const labels = new Map(keys.map((key, index) => [key, `C${index + 1}`]))
const profile = { endpoint: 'https://example.search.windows.net', apiVersion: '2026-11-01-preview', authType: 'apiKey', apiKey: 'test-key' } as ConnectionProfile

const sharedLlm = {
  profiles: [{ id: 'emb', name: 'Embeddings', modelType: 'embeddings' }],
  resolve: () => ({
    buildLlmProviderConfig: () => ({ provider: 'azure-openai', endpoint: 'https://aoai.example', auth: { mode: 'apiKey', apiKey: 'key' }, model: 'emb', apiVersion: '2024-10-21' }),
  }),
} as unknown as SharedLlmConfig

function view(overrides: Partial<Parameters<typeof TopicMapView>[0]> = {}) {
  return <TopicMapView profile={profile} language="en" theme="dark" hierarchy={hierarchy} chunks={chunks} labels={labels}
    sharedLlm={sharedLlm} onSelectChunk={vi.fn()} onSelectTopic={vi.fn()} {...overrides} />
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.mocked(loadChunkFields).mockResolvedValue(new Map(keys.map((key, index) => [key, { title: index < 4 ? 'Doc A' : index < 6 ? 'Doc B' : 'Doc C' }])))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

describe('TopicMapView', () => {
  it('lays the chunks out on a map and offers the three displays', async () => {
    render(view())

    expect(await screen.findByRole('img', { name: 'Map of the chunk vectors laid out in two dimensions' })).toBeInTheDocument()
    for (const name of ['Islands', 'One document', 'Question']) expect(screen.getByRole('button', { name })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Islands' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('reads the documents of the chunks and says how many islands the chosen document falls in', async () => {
    render(view())
    fireEvent.click(await screen.findByRole('button', { name: 'One document' }))

    await screen.findByText('The 6 chunks of this document fall in 1 island(s).')
    expect(loadChunkFields).toHaveBeenCalledWith(expect.objectContaining({ profile }), chunks.binding, keys, ['title'])
    const documents = screen.getByLabelText('Document')
    expect(within(documents).getAllByRole('option').map((option) => option.textContent)).toEqual(['Doc C (6)', 'Doc A (4)', 'Doc B (2)'])

    fireEvent.change(documents, { target: { value: 'Doc A' } })
    await screen.findByText('The 4 chunks of this document fall in 1 island(s).')
  })

  it('offers every loaded document, not only the first few hundred', async () => {
    const many = Array.from({ length: 250 }, (_, index) => `m${index}`)
    const manyChunks: TopicWheelChunks = {
      ...chunks,
      vectors: new Map(many.map((key, index) => [key, [Math.cos(index), Math.sin(index), (index % 7) / 7]])),
      assignments: new Map(many.map((key) => [key, { leafId: 'topic:1', score: 1 }])),
    }
    vi.mocked(loadChunkFields).mockResolvedValue(new Map(many.map((key, index) => [key, { title: `Doc ${index}` }])))
    render(view({ chunks: manyChunks }))
    fireEvent.click(await screen.findByRole('button', { name: 'One document' }))

    await screen.findByText('The 1 chunks of this document fall in 1 island(s).')
    const options = within(screen.getByLabelText('Document')).getAllByRole('option')
    expect(options).toHaveLength(250)
    fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'Doc 249' } })
    expect(screen.getByLabelText('Document')).toHaveValue('Doc 249')
  })

  it('explains that a question needs an embeddings profile when there is none', async () => {
    render(view({ sharedLlm: { profiles: [], resolve: () => { throw new Error('unused') } } as unknown as SharedLlmConfig }))
    fireEvent.click(await screen.findByRole('button', { name: 'Question' }))

    expect(screen.getByText(/needs an Embeddings profile/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Find the question on the map' })).toBeDisabled()
  })

  it('embeds the question and lists the nearest chunks, the search results of the service and the nearest topics', async () => {
    vi.mocked(callLlmEmbeddings).mockResolvedValue([[1, 0.05, 0]])
    vi.mocked(findNearestTopics).mockResolvedValue([{ leafId: 'topic:1', score: 0.9 }, { leafId: 'topic:2', score: 0.5 }])
    vi.mocked(searchChunksWithTopicGraph).mockResolvedValue([{ key: 'k2', score: 0.99 }, { key: 'remote', score: 0.75 }])
    render(view())
    fireEvent.click(await screen.findByRole('button', { name: 'Question' }))

    fireEvent.change(screen.getByLabelText(/^Question/), { target: { value: 'How do I reset my PIN?' } })
    fireEvent.change(screen.getByLabelText(/Topic graph sampling/), { target: { value: 'diverse' } })
    fireEvent.click(screen.getByRole('button', { name: 'Find the question on the map' }))

    await screen.findByText('Search results from the service (topicGraph: diverse)')
    expect(callLlmEmbeddings).toHaveBeenCalledWith(expect.objectContaining({ inputs: ['How do I reset my PIN?'] }))
    expect(searchChunksWithTopicGraph).toHaveBeenCalledWith(expect.objectContaining({ profile }), chunks.binding, [1, 0.05, 0], { sampling: 'diverse', k: 10 })

    const [nearest, service, topics] = screen.getAllByRole('table')
    // The chunks are named after their document once it is read. k2 (Doc A) is nearest to the question on the vectors.
    expect(within(nearest).getAllByRole('row')[1]).toHaveTextContent(/^1Doc A1: Temples1\.000$/)
    const serviceRows = within(service).getAllByRole('row')
    expect(serviceRows[1]).toHaveTextContent('Doc A0.9900')
    expect(serviceRows[1]).toHaveTextContent('Shown')
    // A chunk outside the loaded ones has no vector here, so its cosine similarity is converted from the score: 2 - 1 / 0.75.
    expect(serviceRows[2]).toHaveTextContent('remote0.75000.667Not loaded')
    expect(within(topics).getAllByRole('row')[1]).toHaveTextContent('1: Temples0.9000')
  })

  it('asks the model for the length of the index vectors when the index holds shortened vectors', async () => {
    // The model answers with 4 dimensions by default, but the chunk vectors have 3.
    vi.mocked(callLlmEmbeddings).mockResolvedValueOnce([[1, 0.05, 0, 0.3]]).mockResolvedValueOnce([[1, 0.05, 0]])
    vi.mocked(findNearestTopics).mockResolvedValue([])
    vi.mocked(searchChunksWithTopicGraph).mockResolvedValue([])
    render(view())
    fireEvent.click(await screen.findByRole('button', { name: 'Question' }))

    fireEvent.change(screen.getByLabelText(/^Question/), { target: { value: 'q' } })
    fireEvent.click(screen.getByRole('button', { name: 'Find the question on the map' }))

    await screen.findByText('Nearest on the vectors (cosine similarity computed here over the loaded chunks)')
    expect(vi.mocked(callLlmEmbeddings).mock.calls.map(([call]) => call.dimensions)).toEqual([undefined, 3])
    expect(searchChunksWithTopicGraph).toHaveBeenCalledWith(expect.anything(), chunks.binding, [1, 0.05, 0], expect.anything())
  })

  it('does not ask for a shorter vector when the model answer is already short enough', async () => {
    vi.mocked(callLlmEmbeddings).mockResolvedValue([[1, 0]])
    render(view())
    fireEvent.click(await screen.findByRole('button', { name: 'Question' }))

    fireEvent.change(screen.getByLabelText(/^Question/), { target: { value: 'q' } })
    fireEvent.click(screen.getByRole('button', { name: 'Find the question on the map' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('2 dimensions but the chunk vectors have 3'))
    expect(callLlmEmbeddings).toHaveBeenCalledTimes(1)
  })

  it('refuses a question vector whose dimension differs from the chunk vectors', async () => {
    vi.mocked(callLlmEmbeddings).mockResolvedValue([[1, 0]])
    render(view())
    fireEvent.click(await screen.findByRole('button', { name: 'Question' }))

    fireEvent.change(screen.getByLabelText(/^Question/), { target: { value: 'q' } })
    fireEvent.click(screen.getByRole('button', { name: 'Find the question on the map' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The question vector has 2 dimensions but the chunk vectors have 3.'))
    expect(searchChunksWithTopicGraph).not.toHaveBeenCalled()
  })

  it('still shows the nearest chunks when the service cannot answer', async () => {
    vi.mocked(callLlmEmbeddings).mockResolvedValue([[0, 1, 0]])
    vi.mocked(findNearestTopics).mockRejectedValue(new Error('topics down'))
    vi.mocked(searchChunksWithTopicGraph).mockRejectedValue(new Error('search down'))
    render(view())
    fireEvent.click(await screen.findByRole('button', { name: 'Question' }))

    fireEvent.change(screen.getByLabelText(/^Question/), { target: { value: 'q' } })
    fireEvent.click(screen.getByRole('button', { name: 'Find the question on the map' }))

    await screen.findByText('The search results could not be read from the service: search down')
    expect(screen.getByText('The topics near the question could not be read: topics down')).toBeInTheDocument()
    expect(screen.getAllByRole('table')).toHaveLength(1)
  })
})
