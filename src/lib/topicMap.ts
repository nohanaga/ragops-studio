/**
 * Pure helpers behind the topic map: the two-dimensional layout of the chunk vectors, the islands (leaf topics) drawn on
 * it, the coverage of one source document, and the position and similarity of a question.
 *
 * The layout keeps neighbours together but does not keep exact distances, so the position of a question is placed from
 * its nearest chunks on the vectors themselves, and every similarity shown is computed from the vectors, not from the map.
 */

import { UMAP } from 'umap-js'
import { seededRng } from './dimensionReduction'
import { topicWheelLabel } from './topicCharts'
import type { LeafAssignment, TopicHierarchy } from './topicGraphCoverage'

export type MapCoords = ReadonlyMap<string, readonly [number, number]>
export type RankedChunk = { key: string; similarity: number }

/** Cosine similarity. Returns 0 when either vector is empty or has no length. */
export function cosineSimilarity(left: ArrayLike<number>, right: ArrayLike<number>): number {
  const length = Math.min(left.length, right.length)
  let dot = 0
  let leftNorm = 0
  let rightNorm = 0
  for (let index = 0; index < length; index += 1) {
    dot += left[index] * right[index]
    leftNorm += left[index] * left[index]
    rightNorm += right[index] * right[index]
  }
  return leftNorm === 0 || rightNorm === 0 ? 0 : dot / Math.sqrt(leftNorm * rightNorm)
}

/**
 * Converts the `@search.score` of a vector field that uses the `cosine` metric back to the cosine similarity.
 * The service reports `1 / (1 + cosine distance)`, which lies between 1/3 and 1, so any other value is not a cosine score.
 * https://learn.microsoft.com/azure/search/vector-search-ranking#scores-in-a-vector-search-results
 */
export function scoreToCosine(score: number): number | undefined {
  return Number.isFinite(score) && score >= 1 / 3 - 1e-9 && score <= 1 + 1e-9 ? 2 - 1 / score : undefined
}

/** The `count` chunks whose vectors are most similar to `query`, most similar first. Chunks of another dimension are skipped. */
export function rankByCosine(query: readonly number[], vectors: ReadonlyMap<string, readonly number[]>, count: number): RankedChunk[] {
  const ranked: RankedChunk[] = []
  for (const [key, vector] of vectors) if (vector.length === query.length) ranked.push({ key, similarity: cosineSimilarity(query, vector) })
  return ranked.sort((left, right) => right.similarity - left.similarity || (left.key < right.key ? -1 : 1)).slice(0, Math.max(0, count))
}

/**
 * Places a vector on the map at the similarity-weighted center of its nearest chunks. A question that sits between two
 * islands lands between them, and one that sits inside an island lands inside it. Returns undefined without neighbours.
 */
export function placeAmongNeighbours(coords: MapCoords, neighbours: readonly RankedChunk[]): [number, number] | undefined {
  let weightSum = 0
  let x = 0
  let y = 0
  for (const { key, similarity } of neighbours) {
    const point = coords.get(key)
    if (!point) continue
    const weight = Math.max(similarity, 1e-6)
    weightSum += weight
    x += point[0] * weight
    y += point[1] * weight
  }
  return weightSum > 0 ? [x / weightSum, y / weightSum] : undefined
}

const cosineDistance = (left: number[], right: number[]): number => 1 - cosineSimilarity(left, right)

/** The keys whose vector has the dimension of the first vector, in map order. Vectors of another dimension cannot be compared with them. */
export function comparableKeys(vectors: ReadonlyMap<string, readonly number[]>): string[] {
  const dimension = vectors.values().next().value?.length ?? 0
  return [...vectors].filter(([, vector]) => dimension > 0 && vector.length === dimension).map(([key]) => key)
}

/** Lays out every chunk vector on the map on the calling thread. The worker runs `projectVectors` for the same result. */
export function layoutChunkVectors(vectors: ReadonlyMap<string, readonly number[]>): Map<string, [number, number]> {
  const keys = comparableKeys(vectors)
  const points = projectVectors(keys.map((key) => [...vectors.get(key)!]))
  return new Map(keys.map((key, index) => [key, points[index]]))
}

function circleLayout(count: number): [number, number][] {
  return Array.from({ length: count }, (_, index) => {
    const angle = (2 * Math.PI * index) / Math.max(1, count)
    return [Math.cos(angle), Math.sin(angle)] as [number, number]
  })
}

/** Projects the vectors to two dimensions with UMAP on the cosine distance. The layout is the same for the same input. */
export function projectVectors(vectors: number[][]): [number, number][] {
  if (vectors.length < 5) return circleLayout(vectors.length)
  const umap = new UMAP({
    nComponents: 2, nNeighbors: Math.min(15, vectors.length - 1), minDist: 0.1, random: seededRng(42), distanceFn: cosineDistance,
  })
  return umap.fit(vectors).map((row) => [row[0], row[1]] as [number, number])
}

export type TopicMapIsland = {
  leafId: string
  title: string
  /** Index of the top-level topic that the island belongs to; it picks the color shared with the wheel. */
  branchIndex: number
  chunks: number
  /** Number of different source documents among the chunks, or 0 when the documents are not known. */
  documents: number
  x: number
  y: number
}

/** One island per leaf topic that holds a placed chunk, at the average position of its chunks. Largest first. */
export function buildIslands(
  hierarchy: TopicHierarchy,
  assignments: ReadonlyMap<string, LeafAssignment>,
  coords: MapCoords,
  groups?: ReadonlyMap<string, string>,
): TopicMapIsland[] {
  const members = new Map<string, string[]>()
  for (const [key, { leafId }] of assignments) if (coords.has(key)) members.set(leafId, [...(members.get(leafId) ?? []), key])
  const islands: TopicMapIsland[] = []
  for (const [leafId, keys] of members) {
    const node = hierarchy.topics.get(leafId)
    if (!node) continue
    const x = keys.reduce((sum, key) => sum + coords.get(key)![0], 0) / keys.length
    const y = keys.reduce((sum, key) => sum + coords.get(key)![1], 0) / keys.length
    const documents = groups ? new Set(keys.map((key) => groups.get(key)).filter((value): value is string => !!value)).size : 0
    islands.push({ leafId, title: topicWheelLabel(node), branchIndex: Math.max(0, hierarchy.roots.indexOf(node.branchId)), chunks: keys.length, documents, x, y })
  }
  return islands.sort((left, right) => right.chunks - left.chunks || left.leafId.localeCompare(right.leafId))
}

export type GroupSummary = { value: string; chunks: number }

/** The values of the grouping field, most chunks first. */
export function summarizeGroups(groups: ReadonlyMap<string, string>): GroupSummary[] {
  const counts = new Map<string, number>()
  for (const value of groups.values()) if (value) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts].map(([value, chunks]) => ({ value, chunks })).sort((left, right) => right.chunks - left.chunks || left.value.localeCompare(right.value))
}

/** How many chunks of one group were read and how many different leaf topics (islands) they fall in. */
export function groupCoverage(
  assignments: ReadonlyMap<string, LeafAssignment>,
  groups: ReadonlyMap<string, string>,
  value: string,
): { chunks: number; islands: number } {
  const keys = [...groups].filter(([, group]) => group === value).map(([key]) => key)
  return { chunks: keys.length, islands: new Set(keys.map((key) => assignments.get(key)?.leafId).filter((leafId): leafId is string => !!leafId)).size }
}

/** A short label for a grouping value: the file name of a URL or path, otherwise the value, cut to `max` characters. */
export function shortGroupLabel(value: string, max = 40): string {
  let label = value.trim()
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(label) || label.includes('/')) {
    const last = label.split(/[?#]/)[0].split('/').filter(Boolean).at(-1)
    if (last) {
      try { label = decodeURIComponent(last) } catch { label = last }
    }
  }
  return label.length > max ? `${label.slice(0, max - 1)}…` : label
}
