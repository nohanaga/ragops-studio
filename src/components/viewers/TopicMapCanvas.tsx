import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { TopicChartColors } from '../../lib/topicCharts'

export type MapDot = {
  key: string
  x: number
  y: number
  color: string
  /** Leaf topic of the chunk. The dots of one leaf topic share one halo. */
  leafId?: string
  haloColor?: string
  label: string
  /** Text of the tooltip; line breaks are kept. */
  tip: string
  emphasis: 'normal' | 'dim' | 'highlight'
}

export type MapIslandLabel = { leafId: string; x: number; y: number; title: string; subtitle: string }
export type MapAnnotation = { key: string; text: string }

type View = { scale: number; tx: number; ty: number }
type Hover = { left: number; top: number; text: string }
type LabelBox = { leafId: string; left: number; top: number; width: number; height: number }

const PADDING = 36
const HALO_RADIUS = 15
const MAX_ZOOM = 80

function fitView(points: ReadonlyArray<readonly [number, number]>, width: number, height: number): View {
  if (points.length === 0) return { scale: 1, tx: width / 2, ty: height / 2 }
  const xs = points.map((point) => point[0])
  const ys = points.map((point) => point[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const spanX = Math.max(maxX - minX, 1e-6)
  const spanY = Math.max(maxY - minY, 1e-6)
  const scale = Math.min((width - PADDING * 2) / spanX, (height - PADDING * 2) / spanY)
  return { scale, tx: width / 2 - ((minX + maxX) / 2) * scale, ty: height / 2 - ((minY + maxY) / 2) * scale }
}

/**
 * The topic map: every chunk as a dot at the position that the layout gave it, a halo around the dots of each island
 * (leaf topic), and optionally a question with dashed lines to its nearest chunks. Drag to move, scroll to zoom, and
 * double-click to fit everything again. Painting is plain Canvas 2D, so a few thousand dots stay smooth.
 */
export function TopicMapCanvas({ dots, islands, question, links = [], marks = [], fitKeys = [], fitToken, selectedKey, colors, ariaLabel, onSelectChunk, onSelectTopic }: {
  dots: readonly MapDot[]
  islands: readonly MapIslandLabel[]
  question?: { x: number; y: number; label: string }
  links?: readonly MapAnnotation[]
  marks?: readonly MapAnnotation[]
  /** Keys to bring into view together with the question. Every dot when empty. */
  fitKeys?: readonly string[]
  /** A new value fits the view again. */
  fitToken: string | number
  selectedKey?: string
  colors: TopicChartColors
  ariaLabel: string
  onSelectChunk: (key: string) => void
  onSelectTopic: (leafId: string) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const viewRef = useRef<View | null>(null)
  const sizeRef = useRef({ width: 0, height: 0, ratio: 1 })
  const labelBoxesRef = useRef<LabelBox[]>([])
  // What a reset fits: the result of the question (`fitKeys`) after an automatic zoom, every dot after a double-click.
  const fitScopeRef = useRef<'result' | 'all'>('result')
  // Zooming in stops at MAX_ZOOM times the scale that fits the view.
  const fitScaleRef = useRef(1)
  const dragRef = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const latest = useRef({ dots, islands, question, links, marks, fitKeys, selectedKey, colors })
  const [hover, setHover] = useState<Hover | null>(null)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    const { width, height, ratio } = sizeRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context || width === 0 || height === 0) return
    const current = latest.current
    if (!viewRef.current) {
      const wanted = new Set(fitScopeRef.current === 'all' ? [] : current.fitKeys)
      const points = (wanted.size > 0 ? current.dots.filter((dot) => wanted.has(dot.key)) : current.dots).map((dot) => [dot.x, dot.y] as const)
      if (current.question) points.push([current.question.x, current.question.y])
      viewRef.current = fitView(points, width, height)
      fitScaleRef.current = viewRef.current.scale
    }
    const view = viewRef.current
    const sx = (x: number) => x * view.scale + view.tx
    const sy = (y: number) => y * view.scale + view.ty
    const font = (weight: number, size: number) => `${weight} ${size}px ${current.colors.fontFamily ?? 'sans-serif'}`
    const position = new Map(current.dots.map((dot) => [dot.key, [sx(dot.x), sy(dot.y)] as const]))

    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.clearRect(0, 0, width, height)

    // One path per island, so that overlapping circles of the same island do not darken each other.
    const byLeaf = new Map<string, MapDot[]>()
    for (const dot of current.dots) if (dot.leafId) byLeaf.set(dot.leafId, [...(byLeaf.get(dot.leafId) ?? []), dot])
    context.globalAlpha = 0.16
    for (const members of byLeaf.values()) {
      context.fillStyle = members[0].haloColor ?? current.colors.muted
      context.beginPath()
      for (const dot of members) {
        const [px, py] = position.get(dot.key)!
        context.moveTo(px + HALO_RADIUS, py)
        context.arc(px, py, HALO_RADIUS, 0, Math.PI * 2)
      }
      context.fill()
    }
    context.globalAlpha = 1

    if (current.question) {
      const qx = sx(current.question.x)
      const qy = sy(current.question.y)
      context.strokeStyle = current.colors.foreground
      context.lineWidth = 1.2
      context.setLineDash([5, 4])
      for (const link of current.links) {
        const target = position.get(link.key)
        if (!target) continue
        context.beginPath()
        context.moveTo(qx, qy)
        context.lineTo(target[0], target[1])
        context.stroke()
      }
      context.setLineDash([])
    }

    const drawDot = (dot: MapDot) => {
      const [px, py] = position.get(dot.key)!
      const radius = dot.emphasis === 'highlight' ? 6 : dot.emphasis === 'dim' ? 3 : 3.8
      context.globalAlpha = dot.emphasis === 'dim' ? 0.55 : 1
      context.fillStyle = dot.color
      context.beginPath()
      context.arc(px, py, radius, 0, Math.PI * 2)
      context.fill()
      if (dot.emphasis !== 'dim') {
        context.strokeStyle = current.colors.panel
        context.lineWidth = 1
        context.stroke()
      }
      context.globalAlpha = 1
      if (dot.key === current.selectedKey) {
        context.strokeStyle = current.colors.foreground
        context.lineWidth = 2
        context.beginPath()
        context.arc(px, py, radius + 4, 0, Math.PI * 2)
        context.stroke()
      }
    }
    current.dots.filter((dot) => dot.emphasis !== 'highlight').forEach(drawDot)
    current.dots.filter((dot) => dot.emphasis === 'highlight').forEach(drawDot)

    const chip = (text: string, x: number, y: number, bold = false) => {
      context.font = font(bold ? 700 : 600, 11)
      const textWidth = context.measureText(text).width
      context.fillStyle = current.colors.panel
      context.globalAlpha = 0.9
      context.fillRect(x - textWidth / 2 - 4, y - 8, textWidth + 8, 16)
      context.globalAlpha = 1
      context.fillStyle = current.colors.foreground
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(text, x, y)
    }

    for (const mark of current.marks) {
      const point = position.get(mark.key)
      if (!point) continue
      context.strokeStyle = current.colors.accent
      context.lineWidth = 2.2
      context.beginPath()
      context.arc(point[0], point[1], 10, 0, Math.PI * 2)
      context.stroke()
      chip(mark.text, point[0], point[1] - 20, true)
    }
    if (current.question) {
      const qx = sx(current.question.x)
      const qy = sy(current.question.y)
      for (const link of current.links) {
        const target = position.get(link.key)
        if (target) chip(link.text, (qx + target[0]) / 2, (qy + target[1]) / 2)
      }
    }

    const boxes: LabelBox[] = []
    for (const island of current.islands) {
      const ix = sx(island.x)
      const iy = sy(island.y)
      context.font = font(700, 12)
      const titleWidth = context.measureText(island.title).width
      context.font = font(500, 10.5)
      const subtitleWidth = context.measureText(island.subtitle).width
      const boxWidth = Math.max(titleWidth, subtitleWidth) + 14
      const box: LabelBox = { leafId: island.leafId, left: ix - boxWidth / 2, top: iy - 17, width: boxWidth, height: 34 }
      const outside = box.left + box.width < 0 || box.left > width || box.top + box.height < 0 || box.top > height
      const overlaps = boxes.some((other) => box.left < other.left + other.width && box.left + box.width > other.left && box.top < other.top + other.height && box.top + box.height > other.top)
      if (outside || overlaps) continue
      boxes.push(box)
      context.fillStyle = current.colors.panel
      context.globalAlpha = 0.92
      context.beginPath()
      if (typeof context.roundRect === 'function') context.roundRect(box.left, box.top, box.width, box.height, 6)
      else context.rect(box.left, box.top, box.width, box.height)
      context.fill()
      context.globalAlpha = 1
      context.strokeStyle = current.colors.border
      context.lineWidth = 1
      context.stroke()
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillStyle = current.colors.foreground
      context.font = font(700, 12)
      context.fillText(island.title, ix, iy - 6)
      context.fillStyle = current.colors.muted
      context.font = font(500, 10.5)
      context.fillText(island.subtitle, ix, iy + 8)
    }
    labelBoxesRef.current = boxes

    if (current.question) {
      const qx = sx(current.question.x)
      const qy = sy(current.question.y)
      context.strokeStyle = current.colors.foreground
      context.lineWidth = 2
      context.beginPath()
      context.arc(qx, qy, 10, 0, Math.PI * 2)
      context.stroke()
      context.fillStyle = current.colors.foreground
      context.beginPath()
      context.arc(qx, qy, 4, 0, Math.PI * 2)
      context.fill()
      chip(current.question.label, qx, qy + 24, true)
    }
  }, [])

  const resize = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    const ratio = window.devicePixelRatio || 1
    const size = sizeRef.current
    if (size.width !== width || size.height !== height || size.ratio !== ratio) {
      sizeRef.current = { width, height, ratio }
      canvas.width = Math.max(1, Math.round(width * ratio))
      canvas.height = Math.max(1, Math.round(height * ratio))
      viewRef.current = null
    }
    draw()
  }, [draw])

  useEffect(() => {
    latest.current = { dots, islands, question, links, marks, fitKeys, selectedKey, colors }
    resize()
  })

  useEffect(() => {
    fitScopeRef.current = 'result'
    viewRef.current = null
    draw()
  }, [fitToken, draw])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => resize())
    observer?.observe(canvas)
    const onWheel = (event: WheelEvent) => {
      const view = viewRef.current
      if (!view) return
      event.preventDefault()
      const bounds = canvas.getBoundingClientRect()
      const px = event.clientX - bounds.left
      const py = event.clientY - bounds.top
      const scale = Math.min(view.scale * Math.exp(-event.deltaY * 0.0015), fitScaleRef.current * MAX_ZOOM)
      const factor = scale / view.scale
      viewRef.current = { scale, tx: px - (px - view.tx) * factor, ty: py - (py - view.ty) * factor }
      draw()
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      observer?.disconnect()
      canvas.removeEventListener('wheel', onWheel)
    }
  }, [draw, resize])

  function locate(event: { clientX: number; clientY: number }) {
    const bounds = canvasRef.current!.getBoundingClientRect()
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
  }

  function hitDot(x: number, y: number): MapDot | undefined {
    const view = viewRef.current
    if (!view) return undefined
    const { dots: all } = latest.current
    let best: MapDot | undefined
    let bestDistance = 10 * 10
    for (const dot of all) {
      const distance = (dot.x * view.scale + view.tx - x) ** 2 + (dot.y * view.scale + view.ty - y) ** 2
      if (distance <= bestDistance) {
        best = dot
        bestDistance = distance
      }
    }
    return best
  }

  function onPointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    const point = locate(event)
    const drag = dragRef.current
    if (drag) {
      const view = viewRef.current
      if (!view) return
      if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return
      viewRef.current = { ...view, tx: view.tx + event.clientX - drag.x, ty: view.ty + event.clientY - drag.y }
      dragRef.current = { x: event.clientX, y: event.clientY, moved: true }
      setHover(null)
      draw()
      return
    }
    const dot = hitDot(point.x, point.y)
    setHover(dot ? { left: point.x, top: point.y, text: dot.tip } : null)
  }

  function onPointerUp(event: ReactPointerEvent<HTMLCanvasElement>) {
    const drag = dragRef.current
    dragRef.current = null
    if (canvasRef.current?.hasPointerCapture?.(event.pointerId)) canvasRef.current.releasePointerCapture(event.pointerId)
    if (!drag || drag.moved) return
    const point = locate(event)
    const label = labelBoxesRef.current.find((box) => point.x >= box.left && point.x <= box.left + box.width && point.y >= box.top && point.y <= box.top + box.height)
    if (label) {
      onSelectTopic(label.leafId)
      return
    }
    const dot = hitDot(point.x, point.y)
    if (dot) onSelectChunk(dot.key)
  }

  return <div className="topicMap__stage">
    <canvas ref={canvasRef} className="topicMap__canvas" role="img" aria-label={ariaLabel}
      onPointerDown={(event) => { dragRef.current = { x: event.clientX, y: event.clientY, moved: false }; event.currentTarget.setPointerCapture?.(event.pointerId) }}
      onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerLeave={() => setHover(null)}
      onPointerCancel={() => { dragRef.current = null }}
      onDoubleClick={() => { fitScopeRef.current = 'all'; viewRef.current = null; draw() }} />
    {hover && <div className="topicMap__tip" style={{ left: hover.left + 14, top: hover.top + 14 }}>{hover.text}</div>}
  </div>
}
