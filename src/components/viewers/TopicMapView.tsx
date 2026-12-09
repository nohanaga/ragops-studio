import { useEffect, useMemo, useRef, useState } from 'react'
import { useTopicChartColors } from '../../hooks/useTopicChartColors'
import { useTopicMapLayout } from '../../hooks/useTopicMapLayout'
import type { SharedLlmConfig } from '../../hooks/useSharedLlmConfig'
import { KNOWLEDGE_GRAPH_API_VERSION } from '../../lib/knowledgeGraph'
import { hasLlmCredential } from '../../lib/llmAuth'
import { callLlmEmbeddings } from '../../lib/llmProvider'
import type { ConnectionProfile } from '../../lib/model'
import { topicWheelLabel } from '../../lib/topicCharts'
import { describeTopicPath, topicBranchColor, type LeafAssignment, type TopicHierarchy } from '../../lib/topicGraphCoverage'
import {
  findNearestTopics, loadChunkFields, searchChunksWithTopicGraph, type ChunkHit, type TopicGraphSampling, type TopicWheelChunks,
} from '../../lib/topicGraphReader'
import {
  buildIslands, cosineSimilarity, groupCoverage, placeAmongNeighbours, rankByCosine, scoreToCosine, shortGroupLabel, summarizeGroups,
  type RankedChunk,
} from '../../lib/topicMap'
import { translations, type Language, type TranslationKey } from '../../lib/translations'
import type { ThemePreference } from '../../types'
import { LlmProfileSelector } from '../builders/LlmProfileSelector'
import { InfoTooltip } from '../InfoTooltip'
import { TopicMapCanvas, type MapAnnotation, type MapDot, type MapIslandLabel } from './TopicMapCanvas'

type Mode = 'islands' | 'document' | 'question'
const MODES = [
  { id: 'islands', icon: 'bi-bullseye', label: 'kgMapModeIslands' },
  { id: 'document', icon: 'bi-file-earmark-text', label: 'kgMapModeDocument' },
  { id: 'question', icon: 'bi-chat-dots', label: 'kgMapModeQuestion' },
] as const satisfies ReadonlyArray<{ id: Mode; icon: string; label: TranslationKey }>

const SAMPLINGS: TopicGraphSampling[] = ['none', 'balanced', 'diverse']
const NEAREST_TOPICS = 5
const MAX_K = 50

const fill = (template: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, String(value)), template)
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
const formatSimilarity = (value: number | undefined) => (value === undefined ? '' : value.toFixed(3))

type ServiceHit = ChunkHit & { rank: number; similarity?: number }
type NearTopic = LeafAssignment & { similarity?: number }
type QuestionResult = {
  id: number
  text: string
  position?: [number, number]
  local: RankedChunk[]
  topics?: NearTopic[]
  topicsError?: string
  sampling: TopicGraphSampling
  hits?: ServiceHit[]
  serviceError?: string
}
type QuestionState = { status: 'idle' } | { status: 'running' } | { status: 'error'; message: string } | { status: 'ready'; result: QuestionResult }

/**
 * The chunks of a topic index on a two-dimensional map. Islands shows every chunk with the leaf topic (island) it belongs
 * to, One document highlights the chunks of one source document, and Question places a question on the map and lists
 * the chunks and topics that are nearest to it on the vectors, next to what a topic graph retrieval returns.
 */
export function TopicMapView({ profile, language, theme, hierarchy, chunks, labels, sharedLlm, onOpenLlmSettings, selectedKey, onSelectChunk, onSelectTopic }: {
  profile: ConnectionProfile | null
  language: Language
  theme: ThemePreference
  hierarchy: TopicHierarchy
  chunks: TopicWheelChunks
  /** Short labels of the chunks (C1, C2, ...) that the other views use. */
  labels: ReadonlyMap<string, string>
  sharedLlm?: SharedLlmConfig
  onOpenLlmSettings?: () => void
  selectedKey?: string
  onSelectChunk: (key: string) => void
  onSelectTopic: (leafId: string) => void
}) {
  const t = (key: TranslationKey) => translations[language][key]
  const colors = useTopicChartColors(theme)
  const layout = useTopicMapLayout(chunks.vectors)
  const coords = layout.status === 'ready' ? layout.coords : undefined
  const [mode, setMode] = useState<Mode>('islands')

  // Which source document a chunk comes from is read from one string field of the content index.
  const groupFields = chunks.binding.groupFields ?? []
  const [groupChoice, setGroupChoice] = useState('')
  const groupField = groupFields.includes(groupChoice) ? groupChoice : groupFields[0] ?? ''
  const [groupState, setGroupState] = useState<{ source: TopicWheelChunks; field: string; groups?: ReadonlyMap<string, string>; error?: string } | null>(null)
  useEffect(() => {
    if (!groupField || !profile || profile.apiVersion !== KNOWLEDGE_GRAPH_API_VERSION) return
    const controller = new AbortController()
    void (async () => {
      try {
        const values = await loadChunkFields({ profile, language, signal: controller.signal }, chunks.binding, [...chunks.vectors.keys()], [groupField])
        const groups = new Map<string, string>()
        for (const [key, fields] of values) if (fields[groupField]) groups.set(key, fields[groupField])
        if (!controller.signal.aborted) setGroupState({ source: chunks, field: groupField, groups })
      } catch (error) {
        if (!controller.signal.aborted) setGroupState({ source: chunks, field: groupField, error: messageOf(error) })
      }
    })()
    return () => controller.abort()
  }, [chunks, groupField, profile, language])
  const groupResult = groupState?.source === chunks && groupState.field === groupField ? groupState : null
  const groups = groupResult?.groups
  const groupList = useMemo(() => (groups ? summarizeGroups(groups) : []), [groups])
  const [cardChoice, setCardChoice] = useState('')
  const cardValue = groupList.some((group) => group.value === cardChoice) ? cardChoice : groupList[0]?.value ?? ''
  const coverage = groups && cardValue ? groupCoverage(chunks.assignments, groups, cardValue) : undefined

  // The question.
  const [questionText, setQuestionText] = useState('')
  const [count, setCount] = useState(10)
  const [sampling, setSampling] = useState<TopicGraphSampling>('none')
  const embeddingProfiles = sharedLlm?.profiles.filter((item) => (item.modelType ?? 'chat') === 'embeddings') ?? []
  const [profileChoice, setProfileChoice] = useState('')
  const profileId = embeddingProfiles.find((item) => item.id === profileChoice)?.id ?? embeddingProfiles[0]?.id ?? ''
  const [questionState, setQuestionState] = useState<{ source: TopicWheelChunks; state: QuestionState } | null>(null)
  const questionRun = questionState?.source === chunks ? questionState.state : ({ status: 'idle' } as QuestionState)
  const result = questionRun.status === 'ready' ? questionRun.result : undefined
  const controllerRef = useRef<AbortController | null>(null)
  const runCounter = useRef(0)
  useEffect(() => () => controllerRef.current?.abort(), [])

  async function runQuestion() {
    const text = questionText.trim()
    if (!text || !coords || !sharedLlm || !profile) return
    const setState = (state: QuestionState) => setQuestionState({ source: chunks, state })
    const llm = sharedLlm.resolve(profileId)
    const config = llm.buildLlmProviderConfig()
    if (!profileId || !config.endpoint.trim() || !config.model.trim() || !hasLlmCredential(config.auth)) {
      setState({ status: 'error', message: t('kgMapErrorProfile') })
      return
    }
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setState({ status: 'running' })
    try {
      const expected = chunks.vectors.values().next().value?.length ?? 0
      const embed = (dimensions?: number) => callLlmEmbeddings({ config, inputs: [text], signal: controller.signal, dimensions })
      let [vector] = await embed()
      // The index may hold shortened vectors (a text-embedding-3 model asked for fewer `dimensions`), so a longer answer
      // is requested again at the length of the index vectors. Models that cannot shorten their vectors are not asked to.
      if (vector && expected > 0 && vector.length > expected) [vector] = await embed(expected)
      if (!vector?.length) throw new Error(t('kgMapErrorEmptyEmbedding'))
      if (vector.length !== expected) {
        setState({ status: 'error', message: fill(t('kgMapErrorDimension'), { actual: vector.length, expected }) })
        return
      }
      const local = rankByCosine(vector, chunks.vectors, count)
      const next: QuestionResult = { id: ++runCounter.current, text, position: placeAmongNeighbours(coords, local), local, sampling }
      const connection = { profile, language, signal: controller.signal }
      const cosineMetric = chunks.binding.vectorMetric?.toLowerCase() === 'cosine'
      const [topics, hits] = await Promise.allSettled([
        findNearestTopics(connection, chunks.binding, vector, NEAREST_TOPICS),
        searchChunksWithTopicGraph(connection, chunks.binding, vector, { sampling, k: count }),
      ])
      if (controller.signal.aborted) return
      if (topics.status === 'fulfilled') {
        next.topics = topics.value.map((topic) => ({ ...topic, similarity: cosineMetric ? scoreToCosine(topic.score) : undefined }))
      } else next.topicsError = messageOf(topics.reason)
      if (hits.status === 'fulfilled') {
        next.hits = hits.value.map((hit, index) => {
          const own = chunks.vectors.get(hit.key)
          return { ...hit, rank: index + 1, similarity: own ? cosineSimilarity(vector, own) : cosineMetric ? scoreToCosine(hit.score) : undefined }
        })
      } else next.serviceError = messageOf(hits.reason)
      setState({ status: 'ready', result: next })
    } catch (error) {
      if (!controller.signal.aborted) setState({ status: 'error', message: fill(t('kgMapErrorEmbedding'), { detail: messageOf(error) }) })
    }
  }

  const chunkLabel = (key: string) => {
    const group = groups?.get(key)
    return group ? shortGroupLabel(group) : labels.get(key) ?? key
  }
  const topicLabel = (leafId: string) => {
    const node = hierarchy.topics.get(leafId)
    return node ? topicWheelLabel(node) : leafId
  }

  const localKeys = useMemo(() => new Set(result?.local.map((item) => item.key)), [result])
  const dots = useMemo<MapDot[]>(() => {
    if (!coords) return []
    return [...coords].map(([key, [x, y]]) => {
      const leafId = chunks.assignments.get(key)?.leafId
      const leaf = leafId ? hierarchy.topics.get(leafId) : undefined
      const branchColor = leaf ? topicBranchColor(Math.max(0, hierarchy.roots.indexOf(leaf.branchId))) : colors.muted
      const group = groups?.get(key)
      const inCard = mode === 'document' && cardValue !== '' && group === cardValue
      const emphasis: MapDot['emphasis'] = mode === 'document'
        ? (inCard ? 'highlight' : 'dim')
        : mode === 'question' && result ? (localKeys.has(key) ? 'highlight' : 'dim') : 'normal'
      const label = group ? shortGroupLabel(group) : labels.get(key) ?? key
      const path = leafId ? describeTopicPath(hierarchy, leafId) : ''
      return {
        key, x, y, leafId, label, emphasis,
        color: mode === 'document' ? (inCard ? colors.accent : colors.muted) : branchColor,
        haloColor: mode === 'document' ? colors.muted : branchColor,
        tip: [label, key !== label ? key : '', path].filter(Boolean).join('\n'),
      }
    })
  }, [coords, chunks.assignments, hierarchy, colors, groups, mode, cardValue, result, localKeys, labels])

  const islands = useMemo<MapIslandLabel[]>(() => {
    if (!coords) return []
    const copy = translations[language]
    const wanted = mode === 'question' && result?.topics ? new Set([...result.topics.map((topic) => topic.leafId), ...result.local.map((item) => chunks.assignments.get(item.key)?.leafId ?? '')]) : undefined
    const touched = mode === 'document' && groups && cardValue
      ? new Set([...groups].filter(([, value]) => value === cardValue).map(([key]) => chunks.assignments.get(key)?.leafId ?? '')) : undefined
    return buildIslands(hierarchy, chunks.assignments, coords, groups)
      .filter((island) => (wanted ?? touched)?.has(island.leafId) ?? true)
      .map((island) => ({
        leafId: island.leafId, x: island.x, y: island.y, title: island.title,
        subtitle: island.documents > 0
          ? fill(copy.kgMapIslandChunksDocs, { chunks: island.chunks, documents: island.documents })
          : fill(copy.kgMapIslandChunks, { chunks: island.chunks }),
      }))
  }, [coords, hierarchy, chunks.assignments, groups, mode, cardValue, result, language])

  const questionMark = result?.position && mode === 'question' ? { x: result.position[0], y: result.position[1], label: t('kgMapQuestionLabel') } : undefined
  const links = useMemo<MapAnnotation[]>(() => (mode === 'question' ? (result?.local ?? []).map((item, index) => ({ key: item.key, text: `#${index + 1} · ${item.similarity.toFixed(3)}` })) : []), [mode, result])
  const marks = useMemo<MapAnnotation[]>(() => (mode === 'question' ? (result?.hits ?? []).filter((hit) => coords?.has(hit.key)).map((hit) => ({ key: hit.key, text: String(hit.rank) })) : []), [mode, result, coords])
  const fitKeys = useMemo(() => (mode === 'question' && result ? [...result.local.map((item) => item.key), ...(result.hits ?? []).map((hit) => hit.key)] : []), [mode, result])
  const fitToken = mode === 'question' && result ? `question:${result.id}` : 'all'

  const onMap = (key: string) => coords?.has(key) ?? false
  const showGroupControls = mode === 'document'
  const showQuestionControls = mode === 'question'

  return <div className="topicMap">
    <div className="topicWheel__toolbar">
      <div className="actions actions--tight" role="group" aria-label={t('kgMapModes')}>
        {MODES.map((item) => <button key={item.id} type="button" className={`btn btn--sm ${mode === item.id ? 'btn--primary' : 'btn--secondary'}`}
          aria-pressed={mode === item.id} onClick={() => setMode(item.id)}>
          <i className={`bi ${item.icon} icon--mr6`} aria-hidden="true" />{t(item.label)}
        </button>)}
      </div>
    </div>

    {showGroupControls && <div className="topicMap__form">
      {groupFields.length === 0
        ? <div className="notice notice--info" role="status">{t('kgMapGroupNone')}</div>
        : <>
          <label className="field"><span className="field__label">{t('kgMapGroupField')}</span>
            <select className="field__input" value={groupField} onChange={(event) => setGroupChoice(event.target.value)}>
              {groupFields.map((field) => <option key={field} value={field}>{field}</option>)}
            </select>
          </label>
          <label className="field"><span className="field__label">{t('kgMapGroupValue')}</span>
            <select className="field__input" value={cardValue} disabled={groupList.length === 0} onChange={(event) => setCardChoice(event.target.value)}>
              {groupList.map((group) => <option key={group.value} value={group.value}>{`${shortGroupLabel(group.value, 60)} (${group.chunks})`}</option>)}
            </select>
          </label>
        </>}
    </div>}
    {showGroupControls && groupFields.length > 0 && !groupResult && <div className="field__hint" role="status"><i className="bi bi-arrow-repeat spin icon--mr6" aria-hidden="true" />{t('kgMapGroupLoading')}</div>}
    {showGroupControls && groupResult?.error && <div className="notice notice--error" role="alert">{fill(t('kgMapErrorGroup'), { detail: groupResult.error })}</div>}
    {showGroupControls && coverage && coverage.chunks > 0 && <div className="notice notice--info" role="status">{fill(t('kgMapGroupSummary'), { chunks: coverage.chunks, islands: coverage.islands })}</div>}

    {showQuestionControls && <div className="topicMap__question">
      {!sharedLlm || embeddingProfiles.length === 0
        ? <div className="notice notice--info" role="status">
          {t('kgMapNoEmbedding')}
          {onOpenLlmSettings && <> <button type="button" className="btn btn--ghost btn--sm" onClick={onOpenLlmSettings}><i className="bi bi-gear icon--mr6" aria-hidden="true" />{t('llmSettingsTitle')}</button></>}
        </div>
        : <LlmProfileSelector sharedLlm={sharedLlm} selectedProfileId={profileId} onSelect={setProfileChoice} t={t} language={language}
          disabled={questionRun.status === 'running'} onOpenSettings={onOpenLlmSettings} modelType="embeddings" />}
      <label className="field"><span className="field__label">{t('kgMapQuestion')} <span aria-hidden="true">*</span></span>
        <textarea className="field__textarea" rows={2} required value={questionText} placeholder={t('kgMapQuestionPlaceholder')}
          onChange={(event) => setQuestionText(event.target.value)} />
      </label>
      <div className="topicMap__form">
        <label className="field"><span className="field__label">{t('kgMapTopK')} <InfoTooltip tooltipKey="vectorQueryK" language={language} /></span>
          <input className="field__input" type="number" min={1} max={MAX_K} value={count}
            onChange={(event) => setCount(Math.min(MAX_K, Math.max(1, Math.floor(Number(event.target.value)) || 1)))} />
        </label>
        <label className="field"><span className="field__label">{t('kgMapSampling')} <span aria-hidden="true">*</span> <InfoTooltip tooltipKey="topicGraphSampling" language={language} /></span>
          <select className="field__input" value={sampling} onChange={(event) => setSampling(SAMPLINGS.find((item) => item === event.target.value) ?? 'none')}>
            {SAMPLINGS.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      </div>
      <div className="actions">
        <button type="button" className="btn btn--primary" disabled={!coords || !questionText.trim() || embeddingProfiles.length === 0 || questionRun.status === 'running'} onClick={() => void runQuestion()}>
          <i className={`bi ${questionRun.status === 'running' ? 'bi-arrow-repeat spin' : 'bi-crosshair'} icon--mr6`} aria-hidden="true" />
          {t(questionRun.status === 'running' ? 'kgMapQuestionRunning' : 'kgMapQuestionRun')}
        </button>
      </div>
      {questionRun.status === 'error' && <div className="notice notice--error" role="alert">{questionRun.message}</div>}
      {result?.serviceError && <div className="notice notice--error" role="alert">{fill(t('kgMapErrorService'), { detail: result.serviceError })}</div>}
      {result?.topicsError && <div className="notice notice--error" role="alert">{fill(t('kgMapErrorTopics'), { detail: result.topicsError })}</div>}
    </div>}

    {layout.status === 'computing' && <div className="field__hint" role="status"><i className="bi bi-arrow-repeat spin icon--mr6" aria-hidden="true" />{t('kgMapLayoutComputing')}</div>}
    {layout.status === 'error' && <div className="notice notice--error" role="alert">{fill(t('kgMapLayoutError'), { detail: layout.message })}</div>}
    {coords && coords.size === 0 && <div className="field__hint">{t('kgMapEmpty')}</div>}
    {coords && coords.size > 0 && <TopicMapCanvas dots={dots} islands={islands} question={questionMark} links={links} marks={marks} fitKeys={fitKeys} fitToken={fitToken}
      selectedKey={selectedKey} colors={colors} ariaLabel={t('kgMapAria')} onSelectChunk={onSelectChunk} onSelectTopic={onSelectTopic} />}

    {result && mode === 'question' && <div className="topicMap__results">
      <p className="field__hint">{t('kgMapPlacementNote')}</p>
      <h4 className="section__subtitle">{t('kgMapResultsLocal')}</h4>
      <div className="xt__wrap"><table className="xt"><thead><tr>
        <th>{t('kgMapColRank')}</th><th>{t('kgMapColChunk')}</th><th>{t('kgMapColTopic')}</th><th>{t('kgMapColCosine')}</th>
      </tr></thead><tbody>
        {result.local.map((item, index) => <tr key={item.key}>
          <td>{index + 1}</td>
          <td><button type="button" className="btn btn--ghost btn--sm" title={item.key} onClick={() => onSelectChunk(item.key)}>{chunkLabel(item.key)}</button></td>
          <td>{topicLabel(chunks.assignments.get(item.key)?.leafId ?? '') || '-'}</td>
          <td>{formatSimilarity(item.similarity)}</td>
        </tr>)}
      </tbody></table></div>

      {result.hits && <>
        <h4 className="section__subtitle">{fill(t('kgMapResultsService'), { kind: result.sampling })}</h4>
        <div className="xt__wrap"><table className="xt"><thead><tr>
          <th>{t('kgMapColRank')}</th><th>{t('kgMapColChunk')}</th><th>@search.score</th><th>{t('kgMapColCosine')}</th><th>{t('kgMapColOnMap')}</th>
        </tr></thead><tbody>
          {result.hits.map((hit) => <tr key={hit.key}>
            <td>{hit.rank}</td>
            <td>{onMap(hit.key)
              ? <button type="button" className="btn btn--ghost btn--sm" title={hit.key} onClick={() => onSelectChunk(hit.key)}>{chunkLabel(hit.key)}</button>
              : <span title={hit.key} className="topicWheel__key">{hit.key}</span>}</td>
            <td>{hit.score.toFixed(4)}</td>
            <td>{formatSimilarity(hit.similarity)}</td>
            <td>{onMap(hit.key) ? t('kgMapOnMapYes') : t('kgMapOnMapNo')}</td>
          </tr>)}
        </tbody></table></div>
        <p className="field__hint">{t('kgMapScoreNote')}</p>
      </>}

      {result.topics && <>
        <h4 className="section__subtitle">{t('kgMapResultsTopics')}</h4>
        <div className="xt__wrap"><table className="xt"><thead><tr>
          <th>{t('kgMapColRank')}</th><th>{t('kgMapColTopic')}</th><th>@search.score</th><th>{t('kgMapColCosine')}</th>
        </tr></thead><tbody>
          {result.topics.map((topic, index) => <tr key={topic.leafId}>
            <td>{index + 1}</td>
            <td><button type="button" className="btn btn--ghost btn--sm" onClick={() => onSelectTopic(topic.leafId)}>{topicLabel(topic.leafId)}</button></td>
            <td>{topic.score.toFixed(4)}</td>
            <td>{formatSimilarity(topic.similarity)}</td>
          </tr>)}
        </tbody></table></div>
      </>}
    </div>}
    <p className="field__hint">{t('kgMapHint')}</p>
  </div>
}
