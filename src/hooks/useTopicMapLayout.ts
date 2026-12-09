import { useEffect, useState } from 'react'
import { comparableKeys, layoutChunkVectors, type MapCoords } from '../lib/topicMap'
import type { TopicMapWorkerRequest, TopicMapWorkerResponse } from '../lib/topicMapWorker'

type Vectors = ReadonlyMap<string, readonly number[]>

export type TopicMapLayout =
  | { status: 'computing' }
  | { status: 'error'; message: string }
  | { status: 'ready'; coords: MapCoords }

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/**
 * Lays the chunk vectors out on a two-dimensional map. The layout runs in a Web Worker; where workers do not exist
 * (for example in tests) it runs on the calling thread. A new `vectors` map starts a new layout and drops the old one.
 */
export function useTopicMapLayout(vectors: Vectors): TopicMapLayout {
  const [result, setResult] = useState<{ source: Vectors; layout: TopicMapLayout } | null>(null)

  useEffect(() => {
    let cancelled = false
    const finish = (layout: TopicMapLayout) => { if (!cancelled) setResult({ source: vectors, layout }) }

    if (typeof Worker === 'undefined') {
      void Promise.resolve().then(() => {
        try { finish({ status: 'ready', coords: layoutChunkVectors(vectors) }) } catch (error) { finish({ status: 'error', message: messageOf(error) }) }
      })
      return () => { cancelled = true }
    }

    const keys = comparableKeys(vectors)
    const dimension = keys.length > 0 ? vectors.get(keys[0])!.length : 0
    const flat = new Float32Array(keys.length * dimension)
    keys.forEach((key, index) => flat.set(vectors.get(key)!, index * dimension))
    const worker = new Worker(new URL('../lib/topicMapWorker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<TopicMapWorkerResponse>) => {
      const { coords } = event.data
      finish({ status: 'ready', coords: new Map(keys.map((key, index) => [key, [coords[index * 2], coords[index * 2 + 1]] as const])) })
    }
    worker.onerror = (event) => finish({ status: 'error', message: event.message || 'Worker error' })
    const request: TopicMapWorkerRequest = { vectorData: flat, vectorCount: keys.length, vectorDim: dimension }
    worker.postMessage(request, [flat.buffer])
    return () => {
      cancelled = true
      worker.terminate()
    }
  }, [vectors])

  return result?.source === vectors ? result.layout : { status: 'computing' }
}
