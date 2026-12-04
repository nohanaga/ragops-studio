import { useEffect, useEffectEvent, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { isJsonObject, type JsonObject } from '../../app/json'
import { createOrUpdateKnowledgeSource, listIndexes } from '../../lib/aiSearchRest'
import {
  buildEndpoint, detectVectorModel, entityDefinition, GraphBuildError, graphBuildLocal, graphBuildRecords, guessModelName, hashGraphBuildValue, llmChoice,
  observeEntity, ontologyValue, preflightEntity, topicSourceStamp, unwrapBuild, verifyBuiltTopic, type EntityBuildInput, type EntityProgress,
} from '../../lib/graphBuild'
import { readTopicBuildInput, searchService, type EntityJob, type GraphBuildResult, type TopicBuildInput, type TopicJob } from '../../lib/graphBuildModel'
import { buildCopy, buildErrorMessage, buildErrorSteps } from '../../lib/graphBuildTranslations'
import { KNOWLEDGE_GRAPH_API_VERSION, responseDocuments } from '../../lib/knowledgeGraph'
import type { ConnectionProfile, LlmModelType } from '../../lib/model'
import { translations, paramTooltips, type Language } from '../../lib/translations'
import type { SharedLlmConfig } from '../../hooks/useSharedLlmConfig'
import type { ThemePreference } from '../../types'
import { InfoTooltip } from '../InfoTooltip'
import { GraphJsonEditor } from './GraphJsonEditor'
import { GraphWorkspace } from './GraphWorkspace'
import { LlmProfileSelector } from './LlmProfileSelector'

type Props = {
  active: boolean
  profile: ConnectionProfile | null
  language: Language
  theme: ThemePreference
  ontologyJson: string
  sharedLlm: SharedLlmConfig
  onOpenLlmSettings: () => void
  onOpenOntology: () => void
  onOpenPlayground: (result?: GraphBuildResult) => void
}

type EntityDraft = Pick<EntityBuildInput, 'storageId' | 'container' | 'folder' | 'cacheId' | 'sourceName' | 'graphName'>
const EMPTY_ENTITY: EntityDraft = { storageId: '', container: '', folder: '', cacheId: '', sourceName: '', graphName: '' }
type TopicDraft = Omit<TopicBuildInput, 'endpoint' | 'modelEndpoint' | 'deployment' | 'model' | 'embeddingModel'>
const EMPTY_TOPIC: TopicDraft = {
  tenant: '', subscription: '', group: '', index: '', dataset: '', keyField: '', textField: '',
  vectorField: '', sourceField: '', modelGroup: '', modelSubscription: '',
}
type BuildKind = GraphBuildResult['kind']
type Stage = 'input' | 'review' | 'monitor'
type FieldProps = {
  language: Language; label: string; value: string; onChange: (value: string) => void
  info: keyof typeof paramTooltips.en; options?: string[]; required?: boolean; full?: boolean; disabled?: boolean
}

function BuildField({ language, label, value, onChange, options, required = true, full = false, disabled = false, info }: FieldProps) {
  return <label className={`field${full ? ' field--full' : ''}`}>
    <span className="field__label">{label}{required ? ' *' : ''} <InfoTooltip language={language} tooltipKey={info} /></span>
    {options
      ? <select className="field__input" aria-label={label} value={value} required={required} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        <option value="">{translations[language].kgSelect}</option>
        {options.map((option) => <option key={option}>{option}</option>)}
      </select>
      : <input className="field__input" aria-label={label} value={value} required={required} disabled={disabled} onChange={(event) => onChange(event.target.value)} />}
  </label>
}

/** One labelled group of inputs. Reuses the Playground's divider (`kgAdvanced`), subtitle and form grid. */
function FormSection({ icon, title, hint, children }: { icon: string; title: string; hint?: string; children: ReactNode }) {
  return <section className="kgAdvanced">
    <div className="section__subtitle"><i className={`bi ${icon} icon--mr6`} aria-hidden="true" />{title}</div>
    {hint && <p className="field__hint">{hint}</p>}
    <div className="form form--mt10">{children}</div>
  </section>
}

function FactTable({ label, rows }: { label: string; rows: Array<[string, ReactNode]> }) {
  return <section className="skillEditor">
    <table className="seGrid kgSelectionGrid" aria-label={label}>
      <colgroup><col className="seGrid__colKey" /><col /></colgroup>
      <tbody>{rows.map(([key, value]) => <tr key={key}>
        <td className="seGrid__key" role="rowheader">{key}</td>
        <td className="seGrid__val"><div className="kgSelectionGrid__value">{value}</div></td>
      </tr>)}</tbody>
    </table>
  </section>
}

const topicRunning = (state?: TopicJob['state']) => state === 'applying' || state === 'verifying' || state === 'reconciling'
const asError = (error: unknown) => error instanceof GraphBuildError ? error : new GraphBuildError('READBACK_FAILED')
/** Renders text between backticks as inline code, like the hints elsewhere in the Playground. */
const withCode = (text: string) => text.split('`').map((part, index) => index % 2 ? <code key={index}>{part}</code> : part)

export function KnowledgeGraphBuilder({ active, profile, language, theme, ontologyJson, sharedLlm, onOpenLlmSettings, onOpenOntology, onOpenPlayground }: Props) {
  const c = buildCopy[language]
  const t = translations[language]
  const endpoint = profile ? buildEndpoint(profile) : ''
  const profileReady = !!profile && !!searchService(endpoint) && profile.apiVersion === KNOWLEDGE_GRAPH_API_VERSION && profile.authType === 'bearer' && !!profile.bearerToken?.trim()
  const [capability, setCapability] = useState<{ topic: boolean } | null>(null)
  const [kind, setKind] = useState<BuildKind>('entity')
  const [stage, setStage] = useState<Stage>('input')
  const [entity, setEntity] = useState(EMPTY_ENTITY)
  const [topic, setTopic] = useState(EMPTY_TOPIC)
  const [chatProfileId, setChatProfileId] = useState('')
  const [embeddingProfileId, setEmbeddingProfileId] = useState('')
  const [chatModelInput, setChatModelInput] = useState<string>()
  const [embeddingModelInput, setEmbeddingModelInput] = useState<string>()
  const [sourceModelInput, setSourceModelInput] = useState<string>()
  const [ontologyOverride, setOntologyOverride] = useState<string>()
  const [indexes, setIndexes] = useState<JsonObject[]>([])
  const [topicJobs, setTopicJobs] = useState<TopicJob[]>([])
  const [entityJobs, setEntityJobs] = useState<EntityJob[]>([])
  const [entityPlan, setEntityPlan] = useState<{ job: EntityJob; body: JsonObject; ontologyInput: string; input: EntityBuildInput }>()
  const [entityJob, setEntityJob] = useState<EntityJob>()
  const [topicJob, setTopicJob] = useState<TopicJob>()
  const [topicApproval, setTopicApproval] = useState<{ input: TopicBuildInput; sourceStamp: string }>()
  const [entityProgress, setEntityProgress] = useState<EntityProgress>()
  const [result, setResult] = useState<GraphBuildResult>()
  const [busy, setBusy] = useState(false)
  const [approved, setApproved] = useState(false)
  const [error, setError] = useState<GraphBuildError>()
  const [lastChecked, setLastChecked] = useState<number>()
  const [monitorRevision, setMonitorRevision] = useState(0)
  const stageHeading = useRef<HTMLHeadingElement>(null)
  const resumed = useRef(false)
  const monitorKey = `ragops.graph-build.monitor:${endpoint}`
  const ontologyInput = ontologyOverride ?? ontologyJson
  // Only Azure OpenAI profiles work with Foundry IQ. Their keys are never read; only the endpoint and deployment name are used.
  const azureLlm: SharedLlmConfig = { ...sharedLlm, profiles: sharedLlm.profiles.filter((item) => item.provider === 'azure-openai') }
  const pickProfile = (type: LlmModelType, id: string) => {
    const candidates = azureLlm.profiles.filter((item) => (item.modelType ?? 'chat') === type)
    return candidates.find((item) => item.id === id) ?? candidates[0]
  }
  const chatProfile = pickProfile('chat', chatProfileId)
  const embeddingProfile = pickProfile('embeddings', embeddingProfileId)
  const chatModel = chatModelInput ?? guessModelName(chatProfile?.deployment)
  const embeddingModel = embeddingModelInput ?? guessModelName(embeddingProfile?.deployment)
  const sourceModel = sourceModelInput ?? detectVectorModel(indexes.find((index) => index.name === topic.index), topic.vectorField)

  useEffect(() => {
    if (active && stage !== 'input') stageHeading.current?.focus()
  }, [active, stage])

  const readCapabilities = useEffectEvent(async (signal: AbortSignal) => {
    try {
      const supported = await graphBuildLocal<{ topic: boolean }>('/capabilities', {}, signal)
      if (!signal.aborted) setCapability(supported)
    } catch (reason) { if (!signal.aborted) setError(asError(reason)) }
  })

  const readHistory = useEffectEvent(async (signal: AbortSignal) => {
    try {
      const [entities, topics] = await Promise.all([
        graphBuildRecords.entities(endpoint),
        capability?.topic ? graphBuildLocal<TopicJob[]>('/jobs', { endpoint }, signal) : Promise.resolve([]),
      ])
      if (!signal.aborted) {
        setEntityJobs(entities)
        setTopicJobs(topics.filter((job) => job.state !== 'planned'))
        if (!resumed.current) {
          resumed.current = true
          const id = sessionStorage.getItem(monitorKey)
          const previous = [...entities, ...topics].find((item) => item.id === id)
          if (previous && (!('state' in previous) || previous.state !== 'planned')) setMonitor(previous)
        }
      }
    } catch (reason) { if (!signal.aborted) setError(asError(reason)) }
  })

  useEffect(() => {
    if (!active || !import.meta.env.DEV) return
    const request = new AbortController()
    void readCapabilities(request.signal)
    return () => request.abort()
  }, [active])

  useEffect(() => {
    if (!active || !profileReady || !capability || stage !== 'input') return
    const request = new AbortController()
    void readHistory(request.signal)
    return () => request.abort()
  }, [active, profileReady, endpoint, capability, stage])

  const readIndexes = useEffectEvent(async (signal: AbortSignal) => {
    if (!profile) return
    try {
      const response = await listIndexes({ profile, language, apiVersion: profile.apiVersion, signal })
      if (!signal.aborted) setIndexes(responseDocuments(unwrapBuild(response)).filter((index) => !index.graphProfile))
    } catch (reason) { if (!signal.aborted) setError(asError(reason)) }
  })

  useEffect(() => {
    if (!active || kind !== 'topic' || !profileReady || !capability?.topic) return
    const request = new AbortController()
    void readIndexes(request.signal)
    return () => request.abort()
  }, [active, kind, profileReady, capability])

  const observe = useEffectEvent(async (signal: AbortSignal): Promise<boolean> => {
    if (!profile) return false
    const connection = { profile, language, signal }
    if (kind === 'entity' && entityJob) {
      const progress = await observeEntity(connection, entityJob)
      if (signal.aborted) return false
      setEntityProgress(progress)
      setResult(progress.result)
      setLastChecked(Date.now())
      return progress.state === 'locating' || progress.state === 'synchronizing'
    }
    if (kind === 'topic' && topicJob) {
      const jobs = await graphBuildLocal<TopicJob[]>('/jobs', { endpoint }, signal)
      if (signal.aborted) return false
      const latest = jobs.find((item) => item.id === topicJob.id)
      if (!latest) throw new GraphBuildError('PLAN_CHANGED')
      setTopicJob(latest)
      setLastChecked(Date.now())
      if (latest.state === 'verified') {
        const verified = await verifyBuiltTopic(connection, latest)
        if (signal.aborted) return false
        await graphBuildRecords.saveTopic(verified)
        if (!signal.aborted) setResult(verified)
      }
      return topicRunning(latest.state)
    }
    return false
  })

  const monitoredId = kind === 'entity' ? entityJob?.id : topicJob?.id
  useEffect(() => {
    if (!active || !profileReady || stage !== 'monitor' || !monitoredId) return
    const controller = new AbortController()
    const until = Date.now() + 30 * 60_000
    let timer: number | undefined
    let retries = 0
    async function poll() {
      try {
        const again = await observe(controller.signal)
        if (controller.signal.aborted) return
        setError(undefined)
        retries = 0
        if (again && Date.now() < until) timer = window.setTimeout(poll, 5_000)
        else if (again) setError(new GraphBuildError('MONITOR_PAUSED'))
      } catch (reason) {
        if (controller.signal.aborted) return
        const fault = asError(reason)
        const delay = Math.max(5000 * 2 ** retries, fault.retryAfterMs ?? 0)
        if (/^HTTP_(0|429|502|503|504)$/.test(fault.code) && retries < 3 && Date.now() + delay < until) {
          retries++
          timer = window.setTimeout(poll, delay)
        } else setError(fault)
      }
    }
    timer = window.setTimeout(poll, 0)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [active, profileReady, stage, monitoredId, monitorRevision])

  async function prepare(event: FormEvent) {
    event.preventDefault()
    if (!profile || !capability || !profileReady || busy) return
    setBusy(true)
    setError(undefined)
    setApproved(false)
    try {
      if (kind === 'entity') {
        const chat = llmChoice(chatProfile)
        const embedding = llmChoice(embeddingProfile)
        const input: EntityBuildInput = {
          ...entity, modelEndpoint: chat.endpoint, deployment: chat.deployment, model: chatModel,
          embeddingEndpoint: embedding.endpoint, embeddingDeployment: embedding.deployment, embeddingModel,
        }
        const id = crypto.randomUUID()
        const body = entityDefinition(input, ontologyInput, id)
        await preflightEntity({ profile, language }, input)
        const job: EntityJob = { id, endpoint, sourceName: input.sourceName, graphName: input.graphName,
          ontologyHash: await hashGraphBuildValue(ontologyValue(body)), startedAt: 0 }
        setEntityPlan({ job, body, ontologyInput, input })
      } else {
        const chat = llmChoice(chatProfile)
        const input = readTopicBuildInput({ ...topic, endpoint, embeddingModel: sourceModel, modelEndpoint: chat.endpoint, deployment: chat.deployment, model: chatModel })
        if (!input) throw new GraphBuildError('INVALID_INPUT')
        const sourceStamp = await topicSourceStamp({ profile, language }, input)
        const plan = await graphBuildLocal<TopicJob>('/plan', { ...input, sourceStamp })
        setTopicJob(plan)
        setTopicApproval({ input, sourceStamp })
      }
      setStage('review')
    } catch (reason) { setError(asError(reason)) }
    finally { setBusy(false) }
  }

  async function start() {
    if (!profile || busy || !approved) return
    setBusy(true)
    setError(undefined)
    try {
      if (kind === 'entity' && entityPlan) {
        if (entityPlan.ontologyInput !== ontologyInput) throw new GraphBuildError('PLAN_CHANGED')
        await preflightEntity({ profile, language }, entityPlan.input)
        const job = { ...entityPlan.job, startedAt: Date.now() }
        try { await graphBuildRecords.addEntity(job) }
        catch (reason) {
          if (reason instanceof DOMException && reason.name === 'ConstraintError') throw new GraphBuildError('JOB_ALREADY_EXISTS')
          throw reason
        }
        markMonitored(job.id)
        const put = await createOrUpdateKnowledgeSource({ profile, language, knowledgeSourceName: job.sourceName, body: entityPlan.body, createOnly: true })
        if (!put.ok && put.status >= 400 && put.status < 500 && ![408, 429].includes(put.status)) {
          await graphBuildRecords.removeEntity(job)
          unwrapBuild(put)
        }
        setEntityProgress({ state: 'locating', requestId: put.requestId })
        setEntityJob(job)
      } else if (kind === 'topic' && topicJob && topicApproval) {
        const sourceStamp = await topicSourceStamp({ profile, language }, topicApproval.input)
        if (sourceStamp !== topicApproval.sourceStamp) throw new GraphBuildError('PLAN_CHANGED')
        markMonitored(topicJob.id)
        setTopicJob(await graphBuildLocal<TopicJob>('/apply', { endpoint, index: topicJob.index, id: topicJob.id, planId: topicJob.planId, sourceStamp, approved: true }))
      } else throw new GraphBuildError('PLAN_CHANGED')
      setResult(undefined)
      setLastChecked(undefined)
      setApproved(false)
      setStage('monitor')
    } catch (reason) { setError(asError(reason)) }
    finally { setBusy(false) }
  }

  async function recover(action: 'verify' | 'reconcile' | 'resume') {
    if (!topicJob || busy || (action !== 'verify' && !approved)) return
    setBusy(true)
    setError(undefined)
    try {
      setTopicJob(await graphBuildLocal<TopicJob>(`/${action}`, {
        endpoint, index: topicJob.index, id: topicJob.id, planId: topicJob.planId, approved: true,
      }))
      setApproved(false)
      setMonitorRevision((value) => value + 1)
    } catch (reason) { setError(asError(reason)) }
    finally { setBusy(false) }
  }

  const setEntityField = (key: keyof EntityDraft, value: string) => setEntity((previous) => ({ ...previous, [key]: value }))
  const setTopicField = (key: keyof TopicDraft, value: string) => setTopic((previous) => ({ ...previous, [key]: value }))
  const selectedIndex = indexes.find((index) => index.name === topic.index)
  const fields = Array.isArray(selectedIndex?.fields) ? selectedIndex.fields.filter(isJsonObject) : []
  const fieldOptions = (filter: (field: JsonObject) => boolean) => fields.filter(filter).flatMap(({ name }) => typeof name === 'string' ? [name] : [])
  const textFields = fieldOptions((field) => field.type === 'Edm.String' && field.retrievable !== false)
  const status = kind === 'topic' && topicJob ? c.topicState[topicJob.state] : c.entityState[entityProgress?.state ?? 'locating']
  function markMonitored(id: string) {
    try { sessionStorage.setItem(monitorKey, id) }
    catch { /* The job remains accessible through the durable build history. */ }
  }
  const setMonitor = (job: TopicJob | EntityJob) => {
    setError(undefined)
    setResult(undefined)
    setLastChecked(undefined)
    setApproved(false)
    if ('planId' in job) { setTopicJob(job); setKind('topic') }
    else { setEntityJob(job); setEntityProgress(undefined); setKind('entity') }
    markMonitored(job.id)
    setStage('monitor')
  }
  const startOver = () => {
    try { sessionStorage.removeItem(monitorKey) }
    catch { /* History is available even when session storage is disabled. */ }
    setError(undefined)
    setApproved(false)
    setStage('input')
  }
  const topicFailure = topicJob?.code ?? (topicJob?.state === 'unknown' ? 'LOCAL_OPERATION_FAILED' : undefined)
  const step = stage === 'input' ? 0 : stage === 'review' ? 1
    : result || (kind === 'topic' && (topicJob?.state === 'verified' || topicJob?.state === 'verifying')) ? 3 : 2
  const stepIcon = ['bi-sliders', 'bi-clipboard-check', 'bi-activity', 'bi-patch-check'][step]
  const stepLabel = [c.inputs, c.review, c.build, c.verify][step]
  const docsUrl = kind === 'topic'
    ? 'https://learn.microsoft.com/azure/search/agentic-knowledge-source-how-to-topic-graph'
    : 'https://learn.microsoft.com/azure/search/agentic-knowledge-source-how-to-entity-graph'
  const blocked = !profileReady || !capability || busy || (kind === 'topic' && !capability.topic)
  const llmField = (type: LlmModelType) => <LlmProfileSelector key={type} sharedLlm={azureLlm} modelType={type} language={language}
    t={(key) => translations[language][key]} disabled={blocked} onOpenSettings={onOpenLlmSettings}
    selectedProfileId={type === 'chat' ? chatProfileId : embeddingProfileId}
    onSelect={(id) => {
      if (type === 'chat') { setChatProfileId(id); setChatModelInput(undefined) }
      else { setEmbeddingProfileId(id); setEmbeddingModelInput(undefined) }
    }} />
  const summaryRows: Array<[string, ReactNode]> = [[c.service, endpoint || '-'], [t.kgKind, kind === 'entity' ? c.entity : c.topic]]
  if (kind === 'entity') {
    const sourceName = stage === 'monitor' ? entityJob?.sourceName : entity.sourceName
    if (sourceName) summaryRows.push([c.sourceName, sourceName])
    if (stage === 'review' && entityPlan) {
      const { input } = entityPlan
      summaryRows.push([c.container, input.folder ? `${input.container} / ${input.folder}` : input.container],
        [c.deployment, `${input.deployment} (${input.model})`], [c.embeddingDeployment, `${input.embeddingDeployment} (${input.embeddingModel})`],
        [c.modelEndpoint, input.modelEndpoint])
    }
    if (result) summaryRows.push([c.output, result.indexName])
  } else {
    const index = stage === 'monitor' ? topicJob?.index : topic.index
    if (index) summaryRows.push([c.contentIndex, index])
    if (stage === 'review' && topicApproval) {
      summaryRows.push([c.deployment, `${topicApproval.input.deployment} (${topicApproval.input.model})`], [c.modelEndpoint, topicApproval.input.modelEndpoint])
    }
    if (stage !== 'input' && topicJob) summaryRows.push([c.output, topicJob.target || `${topicJob.targetPrefix}…`])
  }
  const facts: Array<[string, ReactNode]> = []
  if (kind === 'topic') {
    if (topicJob?.count !== undefined) facts.push([c.documents, topicJob.count])
    if (topicJob?.state === 'reconciled') facts.push([c.present, topicJob.present ?? 0], [c.missing, topicJob.missing ?? 0])
  } else {
    if (entityProgress?.processed !== undefined) facts.push([c.processed, entityProgress.processed])
    if (entityProgress?.written !== undefined) facts.push([c.written, entityProgress.written])
    if (entityProgress?.requestId) facts.push([c.requestId, entityProgress.requestId])
  }
  const startedAt = kind === 'topic' ? topicJob?.startedAt : entityJob?.startedAt
  if (lastChecked) facts.push([c.checkedAt, new Date(lastChecked).toLocaleTimeString(language)])
  if (lastChecked && startedAt) facts.push([c.elapsed, `${Math.round(Math.max(0, lastChecked - startedAt) / 1000)} s`])
  const history = [...entityJobs, ...topicJobs]
  return <div className="pane__centerContent kgWorkbench">
    <header className="section kgHeader">
      <div className="kgHeader__heading">
        <h2 className="section__title"><i className="bi bi-hammer icon--mr6" aria-hidden="true" />{t.knowledgeGraphBuilder}</h2>
        <div className="app__hint">{c.hint}</div>
      </div>
      <div className="actions">
        <span className="kgBadge">{KNOWLEDGE_GRAPH_API_VERSION}</span>
        <button type="button" className="btn btn--secondary" onClick={() => onOpenPlayground()}><i className="bi bi-diagram-3 icon--mr6" aria-hidden="true" />{t.knowledgeGraphPlayground}</button>
      </div>
    </header>
    {!import.meta.env.DEV && <div className="notice notice--warning" role="status">{withCode(c.localDisabled)}</div>}
    {!profileReady && <div className="notice notice--warning" role="status">{c.profileRequired}</div>}
    {error && <div className="notice notice--error" role="alert">
      <div>
        {buildErrorMessage(language, error.code)}{error.resourceName && <> {c.indexer}: <code>{error.resourceName}</code></>}
        {error.requestId && <> ({error.requestId})</>}
      </div>
      {buildErrorSteps(language, error.code).map((line) => <div key={line}>{withCode(line)}</div>)}
    </div>}
    <GraphWorkspace language={language}>
      <section className="section kgPanel kgCanvasPanel">
        <div className="kgPanel__header">
          <h3 className="section__title" tabIndex={-1} ref={stageHeading}><i className={`bi ${stepIcon} icon--mr6`} aria-hidden="true" />{stage === 'monitor' ? c.progress : stepLabel}</h3>
          <span className="kgBadge">{step + 1} / 4 · {stepLabel}</span>
          <a className="kgDocsLink" href={docsUrl} target="_blank" rel="noreferrer"><i className="bi bi-box-arrow-up-right" /> {t.kgDocs}</a>
        </div>
        {stage === 'input' && <form onSubmit={prepare}>
          {kind === 'topic' && capability && !capability.topic && <div className="notice notice--warning" role="status">{c.topicUnsupported}</div>}
          <div className="form">
            <label className="field field--full">
              <span className="field__label">{t.kgKind} <InfoTooltip language={language} tooltipKey="kgBuildKind" /></span>
              <select className="field__input" aria-label={t.kgKind} value={kind} disabled={busy} onChange={(event) => setKind(event.target.value === 'topic' ? 'topic' : 'entity')}>
                <option value="entity">{c.entity}</option>
                <option value="topic">{c.topic}</option>
              </select>
              <span className="field__hint">{kind === 'entity' ? c.entityHint : c.topicHint}</span>
            </label>
          </div>
            {kind === 'entity' ? <>
              <FormSection icon="bi-cloud-arrow-down" title={c.sectionBlob} hint={c.sectionBlobHint}>
                {([
                  ['storageId', c.storage, 'kgBuildStorage', true, true], ['cacheId', c.cache, 'kgBuildCache', false, true],
                  ['container', c.container, 'kgBuildContainer', true, false], ['folder', c.folder, 'kgBuildFolder', false, false],
                ] as const).map(([key, label, info, required, full]) => <BuildField key={key} language={language} label={label} info={info}
                  value={entity[key]} required={required} full={full} disabled={blocked} onChange={(value) => setEntityField(key, value)} />)}
              </FormSection>
              <FormSection icon="bi-box-seam" title={c.sectionEntityOutput} hint={c.sectionEntityOutputHint}>
                {([
                  ['sourceName', c.sourceName, 'kgBuildSource'], ['graphName', c.graphName, 'kgBuildGraphName'],
                ] as const).map(([key, label, info]) => <BuildField key={key} language={language} label={label} info={info}
                  value={entity[key]} disabled={blocked} onChange={(value) => setEntityField(key, value)} />)}
              </FormSection>
              <FormSection icon="bi-cpu" title={c.sectionModels} hint={c.llmHint}>
                {llmField('chat')}
                <BuildField language={language} label={c.model} info="kgBuildModel" value={chatModel} disabled={blocked} onChange={setChatModelInput} />
                {llmField('embeddings')}
                <BuildField language={language} label={c.embeddingModel} info="kgBuildModel" value={embeddingModel} disabled={blocked} onChange={setEmbeddingModelInput} />
              </FormSection>
            </> : <>
              <FormSection icon="bi-database" title={c.sectionIndex} hint={c.sectionIndexHint}>
                <BuildField language={language} label={c.contentIndex} info="kgBuildIndex" value={topic.index} full disabled={blocked}
                  options={indexes.flatMap(({ name }) => typeof name === 'string' ? [name] : [])}
                  onChange={(index) => { setSourceModelInput(undefined); setTopic((previous) => ({ ...previous, index, keyField: '', textField: '', vectorField: '', sourceField: '' })) }} />
                {([
                  ['keyField', c.keyField, 'kgBuildKeyField', fieldOptions((field) => field.key === true), true],
                  ['textField', c.textField, 'kgBuildTextField', textFields, true],
                  ['vectorField', c.vectorField, 'kgBuildVectorField', fieldOptions((field) => typeof field.dimensions === 'number'), true],
                  ['sourceField', c.sourceField, 'kgBuildSourceField', textFields, false],
                ] as const).map(([key, label, info, options, required]) => <BuildField key={key} language={language} label={label} info={info}
                  value={topic[key]} options={options} required={required} disabled={blocked}
                  onChange={(value) => { if (key === 'vectorField') setSourceModelInput(undefined); setTopicField(key, value) }} />)}
                <BuildField language={language} label={c.sourceEmbeddingModel} info="kgBuildSourceEmbedding" value={sourceModel} full disabled={blocked} onChange={setSourceModelInput} />
              </FormSection>
              <FormSection icon="bi-box-seam" title={c.sectionTopicOutput} hint={c.sectionTopicOutputHint}>
                <BuildField language={language} label={c.dataset} info="kgBuildDataset" value={topic.dataset} full disabled={blocked} onChange={(value) => setTopicField('dataset', value)} />
              </FormSection>
              <FormSection icon="bi-cpu" title={c.sectionLabelModel} hint={c.llmHint}>
                {llmField('chat')}
                <BuildField language={language} label={c.model} info="kgBuildModel" value={chatModel} disabled={blocked} onChange={setChatModelInput} />
              </FormSection>
              <FormSection icon="bi-geo-alt" title={c.sectionLocation} hint={c.sectionLocationHint}>
                {([
                  ['tenant', c.tenant, 'kgBuildTenant', true], ['subscription', c.subscription, 'kgBuildSubscription', true],
                  ['group', c.group, 'kgBuildResourceGroup', true],
                  ['modelSubscription', c.modelSubscription, 'kgBuildModelSubscription', false], ['modelGroup', c.modelGroup, 'kgBuildModelGroup', false],
                ] as const).map(([key, label, info, required]) => <BuildField key={key} language={language} label={label} info={info}
                  value={topic[key]} required={required} disabled={blocked} onChange={(value) => setTopicField(key, value)} />)}
              </FormSection>
            </>}
          {kind === 'entity' && <details className="kgAdvanced" open>
            <summary className="section__subtitle"><i className="bi bi-bezier2 icon--mr6" aria-hidden="true" />{t.ontologyEditor}</summary>
            <p className="field__hint">{c.ontologyHint}</p>
            <GraphJsonEditor value={ontologyInput} onChange={setOntologyOverride} language={language} theme={theme} readOnly={busy} height="180px" />
            <div className="actions actions--tight">
              <button type="button" className="btn btn--secondary btn--sm" onClick={onOpenOntology}><i className="bi bi-box-arrow-up-right icon--mr6" aria-hidden="true" />{t.ontologyEditor}</button>
              {ontologyOverride !== undefined && <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => setOntologyOverride(undefined)}>{c.useDraft}</button>}
            </div>
          </details>}
          <div className="actions">
            <button className="btn btn--primary" disabled={blocked}>
              <i className="bi bi-clipboard-check icon--mr6" aria-hidden="true" />{busy ? c.wait : c.prepare}
            </button>
          </div>
        </form>}
        {stage === 'review' && <>
          {kind === 'entity' ? <>
            <div className="notice notice--warning" role="status">{c.entityApproval}</div>
            <p className="field__hint">{entity.cacheId ? c.cacheOn : c.cacheOff}</p>
            <details className="kgAdvanced">
              <summary className="section__subtitle"><i className="bi bi-braces icon--mr6" aria-hidden="true" />{c.definition}</summary>
              <GraphJsonEditor value={JSON.stringify(entityPlan?.body, null, 2)} language={language} theme={theme} readOnly height="240px" />
            </details>
          </> : <>
            <div className="notice notice--warning" role="status">
              {topicJob?.approval.split('\n').filter((line) => line.trim()).map((line, index) => <div key={index}>{line}</div>)}
            </div>
            <p className="field__hint">{c.topicApproval}</p>
          </>}
          <div className="kgGqlOptions">
            <label className="kgGqlOptions__item"><input type="checkbox" checked={approved} onChange={(event) => setApproved(event.target.checked)} /> {c.approve}</label>
          </div>
          <div className="actions">
            <button type="button" className="btn btn--secondary" disabled={busy} onClick={startOver}><i className="bi bi-arrow-left icon--mr6" aria-hidden="true" />{c.back}</button>
            <button type="button" className="btn btn--primary" disabled={!approved || busy || !profileReady} onClick={() => void start()}><i className="bi bi-play-fill icon--mr6" aria-hidden="true" />{busy ? c.wait : c.start}</button>
          </div>
        </>}
        {stage === 'monitor' && <>
          <div role="status" className={`notice ${result && (kind === 'topic' || entityProgress?.state !== 'empty') ? 'notice--success' : 'notice--warning'}`}>
            {result ? (kind === 'entity' && entityProgress?.state === 'empty' ? c.entityState.empty : c.complete) : status}
          </div>
          {kind === 'topic' && topicJob?.state === 'verified' && !result && <p className="field__hint">{c.viewNotVerified}</p>}
          {kind === 'topic' && topicFailure && <div className="notice notice--error" role="alert">{buildErrorMessage(language, topicFailure)}</div>}
          {kind === 'topic' && topicJob?.state === 'applying' && <p className="field__hint">{c.topicProgress}</p>}
          {kind === 'entity' && entityProgress?.state === 'complete' && !entityProgress.evidence && <div className="notice notice--warning" role="status">{c.noEvidence}</div>}
          {facts.length > 0 && <FactTable label={c.progress} rows={facts} />}
          {kind === 'topic' && (topicJob?.state === 'unknown' || topicJob?.state === 'reconciled') && <>
            <p className="field__hint">{topicJob.state === 'unknown' ? c.reconcileHint : c.resumeHint}</p>
            <div className="kgGqlOptions">
              <label className="kgGqlOptions__item"><input type="checkbox" checked={approved} onChange={(event) => setApproved(event.target.checked)} /> {c.approve}</label>
            </div>
          </>}
          <div className="actions">
            <button type="button" className="btn btn--secondary" disabled={busy} onClick={startOver}><i className="bi bi-arrow-left icon--mr6" aria-hidden="true" />{c.back}</button>
            <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => setMonitorRevision((value) => value + 1)}><i className="bi bi-arrow-clockwise icon--mr6" aria-hidden="true" />{c.refresh}</button>
            {kind === 'topic' && topicJob?.state === 'verifyFailed' && <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void recover('verify')}>{c.verify}</button>}
            {kind === 'topic' && topicJob?.state === 'unknown' && <button type="button" className="btn btn--secondary" disabled={!approved || busy} onClick={() => void recover('reconcile')}>{c.reconcile}</button>}
            {kind === 'topic' && topicJob?.state === 'reconciled' && <button type="button" className="btn btn--secondary" disabled={!approved || busy} onClick={() => void recover('resume')}>{c.resume}</button>}
            {result && <button type="button" className="btn btn--primary" onClick={() => onOpenPlayground(result)}><i className="bi bi-diagram-3 icon--mr6" aria-hidden="true" />{c.open}</button>}
          </div>
        </>}
      </section>
      <aside className="section kgPanel kgInspector">
        <div className="kgPanel__header">
          <h3 className="section__title"><i className="bi bi-list-ul icon--mr6" aria-hidden="true" />{c.summary}</h3>
          <span className="kgBadge">{t.kgReadOnly}</span>
        </div>
        <FactTable label={c.summary} rows={summaryRows} />
        {kind === 'topic' && <p className="field__hint">{c.runtimeHint} <a href="https://github.com/microsoft/azure-skills/blob/7847020998043c6231929b364c35393b7cdab270/.github/plugins/foundry-iq-skills/skills/foundry-iq/workflows/graph/topic-graph-build/references/plan-and-apply.md#preflight" target="_blank" rel="noreferrer">{c.runtimeGuide}</a></p>}
        {stage === 'input' && history.length > 0 && <details className="kgAdvanced" open>
          <summary className="section__subtitle"><i className="bi bi-clock-history icon--mr6" aria-hidden="true" />{c.history}</summary>
          <div className="actions actions--wrap actions--tight">
            {history.map((job) => <button key={job.id} type="button" className="btn btn--secondary btn--sm" disabled={busy} onClick={() => setMonitor(job)}>
              {'planId' in job ? job.target || job.index : job.sourceName}
            </button>)}
          </div>
        </details>}
      </aside>
    </GraphWorkspace>
  </div>
}
