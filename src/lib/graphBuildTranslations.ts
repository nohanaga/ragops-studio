import type { Language } from './translations'

const en = {
  hint: 'Build a topic or entity graph, verify it, and open the result in Knowledge Graph Playground.',
  localDisabled: 'Graph building runs only in the local development server. Start it with `npm run dev:graph`. Existing graphs can still be opened in the Playground.',
  profileRequired: 'Select an Azure AI Search connection that uses Microsoft Entra ID and API version 2026-11-01-preview.',
  inputs: 'Inputs', review: 'Review plan', build: 'Build', verify: 'Verify', summary: 'Build summary', service: 'Search service',
  progress: 'Build progress', entity: 'Entity graph', topic: 'Topic graph', history: 'Recent builds',
  entityHint: 'Extract entities and relationships from an existing Blob container with an ontology. A new knowledge source will own the generated indexes.',
  topicHint: 'Build a topic hierarchy from an existing development index with stored chunk vectors. Pause ingestion while the build runs.',
  topicUnsupported: 'In this release, the local Topic Graph runtime is supported on Windows x64 only.',
  storage: 'Source storage resource ID', container: 'Blob container', folder: 'Blob folder', cache: 'Reprocessing cache storage resource ID',
  sourceName: 'New knowledge source name', graphName: 'Graph name', embeddingDeployment: 'Embedding deployment',
  embeddingModel: 'Embedding model', modelEndpoint: 'Azure OpenAI endpoint', deployment: 'Chat deployment', model: 'Chat model',
  tenant: 'Tenant ID', subscription: 'Subscription ID', group: 'Resource group', dataset: 'Dataset name', contentIndex: 'Content index',
  modelGroup: 'Model resource group', modelSubscription: 'Model subscription ID',
  keyField: 'Key field', textField: 'Text field', vectorField: 'Vector field', sourceField: 'Source reference field', output: 'Graph index',
  ontologyHint: 'Review the Ontology Editor draft or paste prepared inline JSON-LD. The builder does not download remote contexts.',
  useDraft: 'Use Ontology Editor draft', prepare: 'Check inputs and review plan', wait: 'Working…', back: 'Back to inputs',
  definition: 'View request definition', approve: 'I approve the changes shown above', start: 'Start build', open: 'Open in Playground',
  entityApproval: 'Create a new Blob knowledge source and allow Foundry IQ to send text to the selected models. Creation starts ingestion. Model and storage costs can apply; the amount is not known. Network access for the managed identity has not been verified.',
  cacheOn: 'A reprocessing cache is configured. The ontology can be updated later while synchronization is not running.',
  cacheOff: 'No reprocessing cache is configured. You cannot change the ontology on this source after creation.',
  topicApproval: 'A new index is created. The tool temporarily adds a scoring profile to the source. It does not configure topic retrieval.',
  topicProgress: 'The official CLI does not stream internal steps. This view shows the current operation and elapsed time.',
  complete: 'Graph verified and ready to open.', noEvidence: 'A relationship was found, but supporting chunks could not be verified.',
  viewNotVerified: 'The CLI verified the index. The Playground connection has not yet verified it.',
  reconcileHint: 'Reconcile the approved build before retrying. The CLI may remove the temporary scoring profile it added.',
  resumeHint: 'Resume only the reconciled build. The CLI may continue graph construction or complete document uploads.',
  refresh: 'Refresh status', reconcile: 'Reconcile and clean up', resume: 'Resume this build',
  documents: 'Verified documents', present: 'Documents present', missing: 'Documents missing',
  processed: 'Items processed', written: 'Triples written in this sync', requestId: 'Request ID', checkedAt: 'Last checked',
  elapsed: 'Elapsed time', runtimeGuide: 'Official runtime setup', indexer: 'Indexer',
  runtimeHint: 'Topic builds need the official runtime, prepared once on this machine.',
  sectionBlob: 'Source documents (Blob)', sectionBlobHint: 'The existing container that the graph is extracted from.',
  sectionEntityOutput: 'Knowledge source to create', sectionEntityOutputHint: 'A new knowledge source that owns the generated indexes. An existing name is never overwritten.',
  sectionModels: 'Models', sectionIndex: 'Source index', sectionIndexHint: 'The existing index whose embedded chunks are grouped into topics.',
  sourceEmbeddingModel: 'Embedding model of the source vectors',
  sectionTopicOutput: 'Topic index to create', sectionTopicOutputHint: 'A new index is created from this name. The source index is only read.',
  sectionLabelModel: 'Model that names the topics', sectionLocation: 'Azure location',
  sectionLocationHint: 'Where the search service is. Fill in the model resource group and subscription only when Azure OpenAI is in a different one.',
  llmHint: 'Only the endpoint and deployment name are taken from the LLM profile. Keys and tokens in it are not used; models are called with Microsoft Entra ID. Profiles do not store the model name, so enter it when the deployment is not named after the model.',
  unlinkedChunks: 'Chunk overlay is unavailable until this topic index is linked for retrieval.',
  localHistoryUnavailable: 'Local Builder records could not be read. Showing graphs recognized by the service.',
  buildNotFound: 'The verified graph no longer matches the index or source on the selected service.',
  entityState: {
    locating: 'Waiting for the new knowledge source and its generated resources. If the create request timed out, check the status without resending it.',
    synchronizing: 'Foundry IQ is synchronizing the knowledge source.',
    empty: 'Synchronization completed, but no relationships were found.',
    complete: 'Graph verified and ready to open.',
  },
  topicState: {
    planned: 'Build has not started.', applying: 'Building and uploading the topic graph…',
    verifying: 'Verifying the registered topic index…', verified: 'Topic index verified by the CLI.',
    unknown: 'Build outcome is unknown. Reconcile before resuming.', reconciling: 'Checking previous writes and restoring temporary settings…',
    reconciled: 'Reconciliation completed. Review the result before resuming.', verifyFailed: 'The target was recorded, but verification could not finish.',
  },
}

const ja: typeof en = {
  hint: 'トピックグラフまたはエンティティグラフを構築・検証し、Knowledge Graph Playground で結果を開きます。',
  localDisabled: '構築はローカル開発サーバーでのみ実行できます。`npm run dev:graph` で起動してください。既存のグラフは Playground で開けます。',
  profileRequired: 'Microsoft Entra ID と API バージョン 2026-11-01-preview を使う Azure AI Search 接続を選択してください。',
  inputs: '入力', review: '計画の確認', build: '構築', verify: '検証', summary: '構築の概要', service: '検索サービス',
  progress: '構築の進行状況', entity: 'エンティティグラフ', topic: 'トピックグラフ', history: '最近の構築',
  entityHint: '既存の Blob コンテナーからオントロジーに沿って実体と関係を抽出します。生成されたインデックスは新規ナレッジソースが管理します。',
  topicHint: 'チャンクのベクトルを保存した検証用インデックスからトピックの階層を作ります。構築中は文書の取り込みを止めてください。',
  topicUnsupported: 'このリリースでは、Windows x64 でのみローカルのトピックグラフを構築できます。',
  storage: '入力ストレージのリソース ID', container: 'Blob コンテナー', folder: 'Blob フォルダー', cache: '再処理キャッシュ用ストレージのリソース ID',
  sourceName: '新規ナレッジソース名', graphName: 'グラフ名', embeddingDeployment: '埋め込みのデプロイ名',
  embeddingModel: '埋め込みモデル', modelEndpoint: 'Azure OpenAI エンドポイント', deployment: 'チャットのデプロイ名', model: 'チャットモデル',
  tenant: 'テナント ID', subscription: 'サブスクリプション ID', group: 'リソースグループ', dataset: 'データセット名', contentIndex: 'コンテンツインデックス',
  modelGroup: 'モデルのリソースグループ', modelSubscription: 'モデルのサブスクリプション ID',
  keyField: 'キーフィールド', textField: '本文フィールド', vectorField: 'ベクトルフィールド', sourceField: '出典フィールド', output: 'グラフインデックス',
  ontologyHint: 'Ontology Editor の下書きを確認するか、送信用のインライン JSON-LD を貼り付けてください。外部コンテキストは読み込みません。',
  useDraft: 'Ontology Editor の下書きを使う', prepare: '入力を検証して計画を確認', wait: '処理中…', back: '入力に戻る',
  definition: '送信する定義を表示', approve: '上記の変更を承認します', start: '構築を開始', open: 'Playground で開く',
  entityApproval: '新しい Blob ナレッジソースを作成します。作成と同時に取り込みが始まり、本文が指定したモデルへ送られます。モデルやストレージに費用が発生する場合があります。費用とマネージド ID によるネットワーク到達性は未確認です。',
  cacheOn: '再処理キャッシュを設定します。同期が実行中でなければ、構築後にオントロジーを変更できます。',
  cacheOff: '再処理キャッシュを設定しません。作成後、このナレッジソースのオントロジーは変更できません。',
  topicApproval: '新しいインデックスを作成します。公式ツールは入力側に一時的なスコアリングプロファイルを追加します。検索設定への接続は行いません。',
  topicProgress: '公式 CLI は内部工程を逐次返しません。実行中の操作と経過時間を表示します。',
  complete: 'グラフを検証しました。Playground で開けます。', noEvidence: '関係は取得できましたが、根拠チャンクは確認できませんでした。',
  viewNotVerified: 'CLI の検証は完了しましたが、Playground の接続での読み戻しは未確認です。',
  reconcileHint: '再開の前に前回の書き込みを照合します。公式 CLI が追加した一時スコアリングプロファイルを削除する場合があります。',
  resumeHint: '照合済みの構築のみを再開します。CLI が構築や残りの文書登録を進める場合があります。',
  refresh: '状態を更新', reconcile: '照合と一時設定の復元', resume: 'この構築を再開',
  documents: '検証済み文書数', present: '登録済み文書数', missing: '未登録文書数',
  processed: '処理済み項目数', written: '今回の同期で登録したトリプル数', requestId: '要求 ID', checkedAt: '最終確認時刻',
  elapsed: '経過時間', runtimeGuide: '公式ランタイムの導入方法', indexer: 'インデクサー',
  runtimeHint: 'トピックの構築には、このマシンで一度だけ準備する公式ランタイムが必要です。',
  sectionBlob: '入力文書 (Blob)', sectionBlobHint: 'グラフの抽出元になる既存のコンテナーです。',
  sectionEntityOutput: '作成するナレッジソース', sectionEntityOutputHint: '生成されるインデックスを管理する新規のナレッジソースです。同名の既存ソースは上書きしません。',
  sectionModels: 'モデル', sectionIndex: '入力インデックス', sectionIndexHint: '埋め込み済みのチャンクをトピックに分類する、既存のインデックスです。',
  sourceEmbeddingModel: 'ソースのベクトルを作成した埋め込みモデル',
  sectionTopicOutput: '作成するトピックインデックス', sectionTopicOutputHint: 'この名前から新しいインデックスを作成します。入力インデックスは読み取るだけです。',
  sectionLabelModel: 'トピック名を付けるモデル', sectionLocation: 'Azure 上の場所',
  sectionLocationHint: '検索サービスの場所です。Azure OpenAI が別のリソースグループやサブスクリプションにある場合だけ、モデル側も入力します。',
  llmHint: 'LLM プロファイルからは、エンドポイントとデプロイ名だけを使用します。プロファイルのキーやトークンは使わず、モデルの呼び出しは Microsoft Entra ID の認証で行います。プロファイルにはモデル名が保存されないため、デプロイ名がモデル名と異なる場合は入力してください。',
  unlinkedChunks: '検索に接続していないトピックインデックスでは、チャンクを重ねられません。',
  localHistoryUnavailable: 'Builder の構築記録を読み込めませんでした。サービス側で種類を判定できるグラフを表示します。',
  buildNotFound: '検証済みグラフと、選択中のサービスのインデックスまたはソースが一致しません。',
  entityState: {
    locating: 'ナレッジソースと生成リソースを確認しています。作成要求がタイムアウトした場合も、再送せず状態を確認してください。',
    synchronizing: 'Foundry IQ がナレッジソースを同期しています。',
    empty: '同期は完了しましたが、関係は見つかりませんでした。',
    complete: 'グラフを検証しました。Playground で開けます。',
  },
  topicState: {
    planned: '構築は開始していません。', applying: 'トピックグラフを構築・登録しています…',
    verifying: '登録されたトピックインデックスを検証しています…', verified: 'CLI でトピックインデックスを検証しました。',
    unknown: '構築結果を確認できません。再開の前に照合してください。', reconciling: '前回の書き込みを照合し、一時設定を確認しています…',
    reconciled: '照合しました。結果を確認してから再開してください。', verifyFailed: '登録先は記録されていますが、検証を完了できませんでした。',
  },
}

export const buildCopy = { en, ja }

const errors: Record<string, [string, string]> = {
  LOCAL_DISABLED: ['構築機能が有効になっていません。', 'Graph building is not enabled.'],
  LOCAL_ACCESS_REQUIRED: ['同じローカル開発サーバーから Builder を開いてください。', 'Open the Builder from the same local development server.'],
  LOCAL_OPERATION_FAILED: ['ローカル処理に失敗しました。ランタイムと Azure CLI のサインインを確認してください。', 'The local operation failed. Check the runtime and your Azure CLI sign-in.'],
  TOPIC_PLATFORM_UNSUPPORTED: [ja.topicUnsupported, en.topicUnsupported],
  RUNTIME_SETUP_REQUIRED: ['トピックグラフの公式ランタイムが未準備です。次の手順で準備してください。', 'The official Topic Graph runtime is not prepared. Prepare it as follows.'],
  NATIVE_SETUP_REQUIRED: ['トピックグラフのネイティブ実行ファイルが未取得です。次の手順で取得してください。', 'The native Topic Graph executable has not been downloaded. Download it as follows.'],
  LLM_PROFILE_INVALID: ['選択した LLM プロファイルを使えません。Azure OpenAI のプロファイルで、エンドポイントが https://<リソース名>.openai.azure.com の形式であり、デプロイ名が設定されている必要があります。', 'The selected LLM profile cannot be used. It must be an Azure OpenAI profile with an https://<resource>.openai.azure.com endpoint and a deployment name.'],
  RUNTIME_VERSION_MISMATCH: ['設定されたランタイムが対応する固定版と一致しません。', 'The configured runtime does not match the supported pinned version.'],
  TOPIC_DOCTOR_FAILED: ['公式 CLI の事前確認に失敗しました。Azure の接続とモデルの設定を確認してください。', 'The official CLI readiness check failed. Check the Azure connection and model settings.'],
  TOPIC_PLAN_UNSUPPORTED: ['公式 CLI の計画に未対応の変更が含まれるか、接続先が一致しません。', 'The official CLI plan has unsupported changes or does not match the connection.'],
  TOPIC_SOURCE_UNSUPPORTED: ['ソースは管理対象外で、取得可能な本文と保存・取得可能な HNSW ベクトルが必要です。文書単位のアクセス制御には対応していません。', 'Use an unmanaged source with retrievable text and stored, retrievable HNSW vectors. Document-level access control is not supported.'],
  ARM_CHECK_FAILED: ['ストレージ設定を確認できません。Azure CLI のサインイン、対象テナントと読み取り権限を確認してください。', 'Could not verify storage settings. Check the Azure CLI sign-in, tenant, and read permissions.'],
  BLOB_SETTINGS_UNSUPPORTED: ['入力には標準 Blob ストレージが必要です。論理削除を有効にし、階層型名前空間とバージョン管理は無効にしてください。', 'Use standard Blob storage with native soft delete enabled and hierarchical namespace and versioning disabled.'],
  CACHE_STORAGE_UNSUPPORTED: ['再処理キャッシュには汎用 v2 ストレージが必要です。', 'The reprocessing cache requires a general-purpose v2 storage account.'],
  INVALID_INPUT: ['入力値を確認してください。識別子、名前、接続先の形式が一致しません。', 'Check the input format for identifiers, names, and endpoints.'],
  ONTOLOGY_INVALID: ['有効なインライン JSON-LD を指定してください。最大 128 宣言、65,536 UTF-16 コード単位です。', 'Provide valid inline JSON-LD with at most 128 declarations and 65,536 UTF-16 code units.'],
  SOURCE_EXISTS: ['同名のナレッジソースがあります。既存のソースは上書きしません。', 'A knowledge source with this name exists. It will not be overwritten.'],
  JOB_ALREADY_EXISTS: ['同じ対象に構築記録があります。最近の構築から状態を確認してください。', 'A build record exists for this target. Check the recent builds.'],
  CAPACITY_REQUIRED: ['必要なサービス枠が不足しているか、確認できません。', 'The required service capacity is insufficient or could not be verified.'],
  PLAN_CHANGED: ['計画または対象が変わりました。現在の状態を確認してから操作してください。', 'The plan or its target changed. Check the current state before continuing.'],
  SOURCE_OWNERSHIP_UNCONFIRMED: ['登録済みソースと今回の構築記録が一致しません。処理を停止しました。', 'The registered source does not match this build record. Processing stopped.'],
  SYNC_FAILED: ['同期で処理に失敗した項目があります。インデクサーの診断を確認してください。', 'Some items failed to synchronize. Check the generated indexer diagnostics.'],
  GRAPH_BINDING_INVALID: ['生成されたグラフと根拠インデックスの対応を確認できません。', 'Could not verify the generated graph and its evidence index.'],
  TOPIC_COUNT_MISMATCH: ['登録先の件数が公式 CLI の検証結果と一致しません。', 'The registered document count does not match the official CLI verification.'],
  TOPIC_SOURCE_CHANGED: ['構築前と入力インデックスの定義が一致しません。一時設定が残っていないか確認してください。', 'The source definition differs from its pre-build state. Check for temporary settings.'],
  CLI_OUTPUT_INVALID: ['公式 CLI の応答が対応する形式と一致しません。', 'The official CLI response does not match the supported format.'],
  READBACK_FAILED: ['結果を読み戻せませんでした。接続と構築状態を確認してください。', 'Could not read the result. Check the connection and build state.'],
  MONITOR_PAUSED: ['監視を一時停止しました。「状態を更新」で確認を再開できます。', 'Monitoring paused. Use Refresh status to check again.'],
  LOCAL_PROCESS_INTERRUPTED: ['開発サーバー側の実行状態を確認できません。再実行の前に照合してください。', 'The local job state could not be confirmed. Reconcile before retrying.'],
}

const ZIP = 'https://github.com/microsoft/azure-skills/archive/7847020998043c6231929b364c35393b7cdab270.zip'

/** Concrete remediation for errors that the user can resolve. Text between backticks is rendered as code. */
const steps: Record<string, [string[], string[]]> = {
  LOCAL_DISABLED: [
    ['1. 開発サーバーを停止します (Ctrl+C)。', '2. `npm run dev:graph` で起動し直し、このページを再読み込みします。'],
    ['1. Stop the development server (Ctrl+C).', '2. Start it again with `npm run dev:graph`, then reload this page.'],
  ],
  RUNTIME_SETUP_REQUIRED: [
    [
      `1. 固定版の Foundry IQ Skills \`${ZIP}\` を展開し、graph フォルダーを含む foundry-iq-skills フォルダーを用意します。`,
      '2. Python 3.12〜3.14 で `python -I "<foundry-iq-skills>\\graph\\runtime\\bootstrap.py" setup topicgraph` を実行します。',
      '3. リポジトリ直下の `.env.graph.local` に `FOUNDRY_IQ_PLUGIN_ROOT=<foundry-iq-skills の絶対パス>` と `FOUNDRY_IQ_PYTHON=<python.exe の絶対パス>` を書きます。',
      '4. `npm run dev:graph` で開発サーバーを起動し直します。',
    ],
    [
      `1. Extract the pinned Foundry IQ Skills release \`${ZIP}\` and locate the foundry-iq-skills folder that contains graph.`,
      '2. With Python 3.12–3.14, run `python -I "<foundry-iq-skills>\\graph\\runtime\\bootstrap.py" setup topicgraph`.',
      '3. In `.env.graph.local` at the repository root, set `FOUNDRY_IQ_PLUGIN_ROOT=<absolute path of foundry-iq-skills>` and `FOUNDRY_IQ_PYTHON=<absolute path of python.exe>`.',
      '4. Restart the development server with `npm run dev:graph`.',
    ],
  ],
  NATIVE_SETUP_REQUIRED: [
    [
      '1. `python -I "<foundry-iq-skills>\\graph\\runtime\\bootstrap.py" run topicgraph topic-graph-build download-native` を実行し、表示された取得元と SHA-256 を確認します。',
      '2. 問題なければ、表示された plan_id を使い、同じコマンドに `--approve-download --plan-id <plan_id>` を付けて再実行します。',
      '3. このページに戻り、もう一度「入力を検証して計画を確認」を押します。',
    ],
    [
      '1. Run `python -I "<foundry-iq-skills>\\graph\\runtime\\bootstrap.py" run topicgraph topic-graph-build download-native` and review the source and SHA-256 it shows.',
      '2. If they look right, run the same command again with `--approve-download --plan-id <plan_id>` using the plan_id it printed.',
      '3. Return to this page and choose Check inputs and review plan again.',
    ],
  ],
  LLM_PROFILE_INVALID: [
    ['LLM プロファイルの歯車アイコンから LLM モデル設定を開き、Azure OpenAI のプロファイルを追加または修正してください。'],
    ['Open LLM Settings with the gear icon next to the LLM profile and add or fix an Azure OpenAI profile.'],
  ],
}

export function buildErrorSteps(language: Language, code: string): string[] {
  return steps[code]?.[language === 'ja' ? 0 : 1] ?? []
}

export function buildErrorMessage(language: Language, code: string): string {
  const known = errors[code]
  if (known) return known[language === 'ja' ? 0 : 1]
  if (/^HTTP_(401|403)$/.test(code)) return `${language === 'ja' ? '認証、ロール、接続条件を確認してください。' : 'Check authentication, roles, and connectivity.'} (${code})`
  return `${language === 'ja' ? '構築処理を完了できませんでした。' : 'The build operation could not complete.'} (${code})`
}
