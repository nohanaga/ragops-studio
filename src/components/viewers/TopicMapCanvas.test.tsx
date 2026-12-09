// @vitest-environment jsdom

import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TopicChartColors } from '../../lib/topicCharts'
import { TopicMapCanvas, type MapDot } from './TopicMapCanvas'

const colors: TopicChartColors = { foreground: '#fff', muted: '#999', panel: '#111', border: '#333', accent: '#08f' }
const dot = (key: string, x: number, emphasis: MapDot['emphasis'] = 'normal'): MapDot => ({
  key, x, y: 0, color: '#c00', haloColor: '#c00', leafId: 'topic:1', label: key, tip: `tip ${key}`, emphasis,
})

// Records what is painted; a canvas of 800 x 400 pixels puts the dots (x = 0 and 1) at 36 and 764 after fitting the view.
const calls: Array<[string, unknown[]]> = []
const context = new Proxy({}, {
  get: (_, name: string) => name === 'measureText' ? (text: string) => ({ width: text.length * 6 }) : (...args: unknown[]) => { calls.push([name, args]) },
  set: () => true,
})

beforeEach(() => {
  calls.length = 0
  // jsdom has no PointerEvent, and without one the coordinates of a pointer event are lost.
  vi.stubGlobal('PointerEvent', class extends MouseEvent {
    pointerId: number
    constructor(type: string, init: MouseEventInit & { pointerId?: number } = {}) {
      super(type, init)
      this.pointerId = init.pointerId ?? 0
    }
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const painted = (name: string) => calls.filter(([call]) => call === name)
const texts = () => painted('fillText').map(([, args]) => args[0])

function canvas(props: Partial<Parameters<typeof TopicMapCanvas>[0]> = {}) {
  return <TopicMapCanvas dots={[dot('a', 0), dot('b', 1)]} islands={[{ leafId: 'topic:1', x: 0.5, y: 0, title: '1: Temples', subtitle: '2 chunks' }]}
    fitToken="all" colors={colors} ariaLabel="Map" onSelectChunk={() => {}} onSelectTopic={() => {}} {...props} />
}

describe('TopicMapCanvas', () => {
  it('paints a halo, the dots and the label of every island', () => {
    render(canvas())

    expect(painted('fill').length).toBeGreaterThan(2)
    expect(texts()).toEqual(expect.arrayContaining(['1: Temples', '2 chunks']))
    // One halo circle and one dot circle for each of the two chunks.
    expect(painted('arc').length).toBeGreaterThanOrEqual(4)
  })

  it('paints the question, dashed lines to its nearest chunks with their similarity, and the ranks of the search results', () => {
    render(canvas({
      question: { x: 0.2, y: 0.3, label: 'Question' },
      links: [{ key: 'a', text: '#1 · 0.762' }],
      marks: [{ key: 'b', text: '2' }],
      fitKeys: ['a', 'b'],
    }))

    expect(texts()).toEqual(expect.arrayContaining(['Question', '#1 · 0.762', '2']))
    expect(painted('setLineDash').some(([, args]) => (args[0] as number[]).length === 2)).toBe(true)
  })

  it('selects the chunk under the pointer and the topic of a label, but not after a drag', () => {
    const onSelectChunk = vi.fn()
    const onSelectTopic = vi.fn()
    const { container } = render(canvas({ onSelectChunk, onSelectTopic }))
    const target = container.querySelector('canvas')!

    fireEvent.pointerDown(target, { clientX: 36, clientY: 200, pointerId: 1 })
    fireEvent.pointerUp(target, { clientX: 36, clientY: 200, pointerId: 1 })
    expect(onSelectChunk).toHaveBeenCalledWith('a')

    // The label sits at the middle of the two dots (x = 400, y = 200) and is hit before a dot.
    fireEvent.pointerDown(target, { clientX: 400, clientY: 200, pointerId: 1 })
    fireEvent.pointerUp(target, { clientX: 400, clientY: 200, pointerId: 1 })
    expect(onSelectTopic).toHaveBeenCalledWith('topic:1')

    onSelectChunk.mockClear()
    fireEvent.pointerDown(target, { clientX: 764, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(target, { clientX: 700, clientY: 200, pointerId: 1 })
    fireEvent.pointerUp(target, { clientX: 700, clientY: 200, pointerId: 1 })
    expect(onSelectChunk).not.toHaveBeenCalled()
  })

  it('fits the dots of the result at first and every dot after a double-click', () => {
    const onSelectChunk = vi.fn()
    const { container } = render(canvas({
      dots: [dot('a', 0), dot('b', 1), dot('c', 10)], islands: [], fitKeys: ['a', 'b'], onSelectChunk,
    }))
    const target = container.querySelector('canvas')!
    const click = (x: number) => {
      fireEvent.pointerDown(target, { clientX: x, clientY: 200, pointerId: 1 })
      fireEvent.pointerUp(target, { clientX: x, clientY: 200, pointerId: 1 })
    }

    // Fitted to a and b: b is at the right edge, and c is far outside the canvas.
    click(764)
    expect(onSelectChunk).toHaveBeenLastCalledWith('b')

    fireEvent.doubleClick(target)
    // Fitted to every dot: c is at the right edge now.
    click(764)
    expect(onSelectChunk).toHaveBeenLastCalledWith('c')
  })

  it('zooms around the pointer and stops zooming in at a fixed multiple of the fitted view', () => {
    const onSelectChunk = vi.fn()
    const { container } = render(canvas({ onSelectChunk }))
    const target = container.querySelector('canvas')!

    // Far more than enough wheel movement to reach the limit; the dot under the pointer (a, at x = 36) stays where it is.
    for (let step = 0; step < 5; step += 1) fireEvent.wheel(target, { clientX: 36, clientY: 200, deltaY: -3000 })
    const click = (x: number) => {
      fireEvent.pointerDown(target, { clientX: x, clientY: 200, pointerId: 1 })
      fireEvent.pointerUp(target, { clientX: x, clientY: 200, pointerId: 1 })
    }
    click(36)
    expect(onSelectChunk).toHaveBeenLastCalledWith('a')

    // The fitted view puts b 728 px from a, and the limit is 80 times that.
    onSelectChunk.mockClear()
    click(36 + 728 * 80)
    expect(onSelectChunk).toHaveBeenCalledWith('b')
  })

  it('shows the tip of the chunk under the pointer', () => {
    const { container, getByText } = render(canvas())

    fireEvent.pointerMove(container.querySelector('canvas')!, { clientX: 764, clientY: 200, pointerId: 1 })

    expect(getByText('tip b')).toBeInTheDocument()
  })
})
