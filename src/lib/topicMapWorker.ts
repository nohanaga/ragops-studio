/**
 * Web Worker for the topic map layout. UMAP on a few hundred vectors of 1,536 or more dimensions takes seconds, so it
 * runs off the main thread to keep the page responsive.
 */

import { projectVectors } from './topicMap'

export interface TopicMapWorkerRequest {
  /** Every vector, one after another. */
  vectorData: Float32Array
  vectorCount: number
  vectorDim: number
}

export interface TopicMapWorkerResponse {
  /** x and y of every vector, in the order of the request. */
  coords: Float64Array
}

self.onmessage = (event: MessageEvent<TopicMapWorkerRequest>) => {
  const { vectorData, vectorCount, vectorDim } = event.data
  const vectors = Array.from({ length: vectorCount }, (_, index) => Array.from(vectorData.subarray(index * vectorDim, (index + 1) * vectorDim)))
  const points = projectVectors(vectors)
  const coords = new Float64Array(points.length * 2)
  points.forEach(([x, y], index) => { coords[index * 2] = x; coords[index * 2 + 1] = y })
  const response: TopicMapWorkerResponse = { coords }
  self.postMessage(response, { transfer: [coords.buffer] })
}
