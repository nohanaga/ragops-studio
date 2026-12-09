import { describe, expect, it } from 'vitest'
import { buildTopicHierarchy, TOPIC_GRAPH_NAME, type LeafAssignment } from './topicGraphCoverage'
import {
  buildIslands, comparableKeys, cosineSimilarity, groupCoverage, layoutChunkVectors, placeAmongNeighbours, projectVectors, rankByCosine,
  scoreToCosine, shortGroupLabel, summarizeGroups,
} from './topicMap'

const row = (fields: Parameters<typeof buildTopicHierarchy>[0][number]) => ({ graphName: TOPIC_GRAPH_NAME, ...fields })
// topic:0 (branch 0) has leaves topic:2 and topic:3; topic:1 (branch 1) is a leaf.
const hierarchy = buildTopicHierarchy([
  row({ predicate: 'HasRootTopic', subjectId: 'topicgraph:topicgraph-topic', objectId: 'topic:0' }),
  row({ predicate: 'HasRootTopic', subjectId: 'topicgraph:topicgraph-topic', objectId: 'topic:1' }),
  row({ predicate: 'HasSubTopic', subjectId: 'topic:0', objectId: 'topic:2' }),
  row({ predicate: 'HasSubTopic', subjectId: 'topic:0', objectId: 'topic:3' }),
  row({ predicate: 'prop:title', subjectId: 'topic:1', objectString: 'Nature' }),
  row({ predicate: 'prop:proportion', subjectId: 'topic:2', objectDouble: 0.4 }),
  row({ predicate: 'prop:proportion', subjectId: 'topic:3', objectDouble: 0.1 }),
  row({ predicate: 'prop:proportion', subjectId: 'topic:1', objectDouble: 0.5 }),
])
const assign = (...pairs: Array<[string, string]>): ReadonlyMap<string, LeafAssignment> =>
  new Map(pairs.map(([key, leafId]) => [key, { leafId, score: 1 }]))

describe('cosineSimilarity', () => {
  it('is 1 for parallel vectors, 0 for orthogonal vectors, and 0 when a vector has no length', () => {
    expect(cosineSimilarity([1, 2, 3], [2, 4, 6])).toBeCloseTo(1)
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0)
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0)
    expect(cosineSimilarity([], [])).toBe(0)
  })
})

describe('scoreToCosine', () => {
  it('inverts @search.score = 1 / (1 + cosine distance) of the cosine metric', () => {
    for (const cosine of [1, 0.688, 0, -1]) expect(scoreToCosine(1 / (1 + (1 - cosine)))).toBeCloseTo(cosine)
  })

  it('refuses scores that cannot come from a cosine metric', () => {
    expect(scoreToCosine(0.2)).toBeUndefined()
    expect(scoreToCosine(1.5)).toBeUndefined()
    expect(scoreToCosine(Number.NaN)).toBeUndefined()
  })
})

describe('rankByCosine', () => {
  const vectors = new Map<string, readonly number[]>([['a', [1, 0]], ['b', [1, 1]], ['c', [0, 1]], ['odd', [1, 0, 0]]])

  it('lists the most similar chunks first, up to the count, and skips vectors of another dimension', () => {
    expect(rankByCosine([1, 0.1], vectors, 2).map((item) => item.key)).toEqual(['a', 'b'])
    expect(rankByCosine([1, 0.1], vectors, 10).map((item) => item.key)).not.toContain('odd')
    expect(rankByCosine([1, 0.1], vectors, 0)).toEqual([])
  })
})

describe('placeAmongNeighbours', () => {
  const coords = new Map<string, readonly [number, number]>([['a', [0, 0]], ['b', [10, 0]]])

  it('puts a question at the similarity-weighted center of its neighbours', () => {
    expect(placeAmongNeighbours(coords, [{ key: 'a', similarity: 0.75 }, { key: 'b', similarity: 0.25 }])).toEqual([2.5, 0])
    expect(placeAmongNeighbours(coords, [{ key: 'b', similarity: 0.9 }])).toEqual([10, 0])
  })

  it('has no position without a neighbour that is on the map', () => {
    expect(placeAmongNeighbours(coords, [])).toBeUndefined()
    expect(placeAmongNeighbours(coords, [{ key: 'missing', similarity: 1 }])).toBeUndefined()
  })
})

describe('buildIslands', () => {
  const coords = new Map<string, readonly [number, number]>([['a', [0, 0]], ['b', [2, 2]], ['c', [10, 10]], ['d', [5, 5]]])
  const assignments = assign(['a', 'topic:2'], ['b', 'topic:2'], ['c', 'topic:1'], ['gone', 'topic:3'])

  it('makes one island per leaf topic that holds a chunk on the map, at the average position, largest first', () => {
    const islands = buildIslands(hierarchy, assignments, coords, new Map([['a', 'x.pdf'], ['b', 'x.pdf'], ['c', 'y.pdf']]))

    expect(islands.map((island) => island.leafId)).toEqual(['topic:2', 'topic:1'])
    expect(islands[0]).toMatchObject({ chunks: 2, documents: 1, x: 1, y: 1, branchIndex: 0 })
    expect(islands[1]).toMatchObject({ title: '1: Nature', chunks: 1, documents: 1, branchIndex: 1 })
  })

  it('does not count documents when they are not known', () => {
    expect(buildIslands(hierarchy, assignments, coords).map((island) => island.documents)).toEqual([0, 0])
  })
})

describe('groups', () => {
  const groups = new Map([['a', 'x.pdf'], ['b', 'x.pdf'], ['c', 'y.pdf'], ['d', '']])

  it('summarizes the values with the most chunks first and ignores empty values', () => {
    expect(summarizeGroups(groups)).toEqual([{ value: 'x.pdf', chunks: 2 }, { value: 'y.pdf', chunks: 1 }])
  })

  it('counts the chunks of one document and the different islands they fall in', () => {
    const assignments = assign(['a', 'topic:2'], ['b', 'topic:3'], ['c', 'topic:2'])
    expect(groupCoverage(assignments, groups, 'x.pdf')).toEqual({ chunks: 2, islands: 2 })
    expect(groupCoverage(assignments, groups, 'nothing')).toEqual({ chunks: 0, islands: 0 })
  })

  it('shortens a URL or a path to its file name and a long value to the given length', () => {
    expect(shortGroupLabel('https://example.blob.core.windows.net/docs/Cashback%20Card.pdf?sv=1')).toBe('Cashback Card.pdf')
    expect(shortGroupLabel('Platinum Credit Card')).toBe('Platinum Credit Card')
    expect(shortGroupLabel('abcdefghij', 5)).toBe('abcd…')
  })
})

describe('layout', () => {
  // Two groups of ten points far apart in six dimensions.
  const point = (group: number, index: number) => Array.from({ length: 6 }, (_, axis) => (axis === group ? 1 : 0) + Math.sin(index * 7 + axis * 3) * 0.05)
  const vectors = [...Array.from({ length: 10 }, (_, index) => point(0, index)), ...Array.from({ length: 10 }, (_, index) => point(1, index))]

  it('is the same for the same vectors and keeps two distant groups apart', () => {
    const first = projectVectors(vectors)
    expect(projectVectors(vectors)).toEqual(first)
    const mean = (points: Array<[number, number]>) => [points.reduce((sum, p) => sum + p[0], 0) / points.length, points.reduce((sum, p) => sum + p[1], 0) / points.length]
    const [left, right] = [mean(first.slice(0, 10)), mean(first.slice(10))]
    const spread = (points: Array<[number, number]>, center: number[]) => points.reduce((sum, p) => sum + Math.hypot(p[0] - center[0], p[1] - center[1]), 0) / points.length
    const gap = Math.hypot(left[0] - right[0], left[1] - right[1])
    expect(gap).toBeGreaterThan(2 * Math.max(spread(first.slice(0, 10), left), spread(first.slice(10), right)))
    expect(first.flat().every(Number.isFinite)).toBe(true)
  })

  it('places a handful of vectors on a circle instead of running UMAP', () => {
    const points = projectVectors([[1, 0], [0, 1], [1, 1]])
    expect(points).toHaveLength(3)
    expect(points.every(([x, y]) => Math.abs(Math.hypot(x, y) - 1) < 1e-9)).toBe(true)
  })

  it('lays out the chunks whose vectors have the dimension of the first one', () => {
    const named = new Map<string, readonly number[]>(vectors.map((vector, index) => [`k${index}`, vector]))
    named.set('odd', [1, 2, 3])
    expect(comparableKeys(named)).toHaveLength(20)
    const coords = layoutChunkVectors(named)
    expect(coords.size).toBe(20)
    expect(coords.has('odd')).toBe(false)
  })
})
