# RAGOps Studio — for Azure AI Search

[English version](FEATURES.md)

**RAGOps, from query to quality.**

Azure AI Search の高度な機能を学習・実験できる Web ベースの開発ツールです。検索クエリのテスト、セマンティック検索、ベクトル検索、エージェント検索（Knowledge Retrieval API）、テキスト分析など、さまざまな機能を GUI で簡単に試すことができます。

## Table of Contents

1. [検索モード（4つのLabモード）](#1-検索モード4つのlabモード)
2. [ビルダーツール](#2-ビルダーツール)
3. [開発者ツール](#3-開発者ツール)
4. [実験管理（Experiments & Runs）](#4-実験管理experiments--runs)
5. [UI/UX](#5-uiux)
6. [技術スタック](#技術スタック)
7. [セットアップ](#セットアップ)
8. [プロジェクト構造](#プロジェクト構造)
9. [接続設定](#接続設定)
10. [主な使い方](#主な使い方)
11. [開発者向け情報](#開発者向け情報)

## 主な機能

### 1. **検索モード（4つのLabモード）**

#### Query モード（クラシック検索）
- **フルテキスト検索**: `simple` / `full` クエリタイプ
- **[Microsoft Retriever 1](https://learn.microsoft.com/ja-jp/azure/search/agentic-retrieval-how-to-use-microsoft-retriever#search-directly-with-microsoft-retriever-1)**: `queryType: agentic` でナレッジベースを経由せずインデックスを検索（`2026-11-01-preview`）
- **基本パラメータ**: `search`, `top`, `skip`, `count`, `select`, `filter`, `orderby`, `searchMode`, `searchFields`, `facets`, `highlight`
- **スコアリング**: `scoringProfile`, `scoringParameters`
- **高度なオプション**: `minimumCoverage`, `scoringStatistics`, `sessionId`
- **フォーム/JSONモード切替**: GUIフォームまたは生JSONでリクエスト編集
- **検索結果ドキュメント操作**: Results タブから返却されたインデックスドキュメントを編集または削除

![](./docs/images/screenshot2_jp.png)

#### Semantic-Vector モード（セマンティック & ベクトル検索）
- **セマンティック検索**: `queryType='semantic'`, `semanticConfiguration`, `semanticQuery`, `captions`, `answers`, `queryLanguage`
- **ベクトルクエリ**: 複数のベクトルクエリを追加可能
  - `vectorKind`: `text` / `vector` / `imageUrl` / `imageBinary`
  - パラメータ: `vectorFields`, `vectorK`, `vectorWeight`, `vectorExhaustive`, `vectorThresholdKind`, `vectorThresholdValue`, `vectorOversampling`, `vectorPerDocumentVectorLimit`, `vectorFilterOverride`, `vectorQueryRewrites`
- **ハイブリッド検索**: テキストとベクトルの組み合わせ
  - `vectorFilterMode`, `hybridMaxTextRecallSize`, `hybridCountAndFacetMode`
- **speller機能**: スペル修正 (`none` / `lexicon`)
- **debug パラメータ**: `semantic`, `all` などでデバッグ情報取得

![](./docs/images/screenshot3_jp.png)

#### Agentic モード（Knowledge Retrieval API）
- **ナレッジベース検索**: `knowledgeBaseName` を指定してエージェント的な検索
- **ナレッジソースパラメータ**: `knowledgeSourceName`, `includeReferences`, `includeReferenceSourceData`, `alwaysQuerySource`
- **出力制御**: `outputMode`, `maxRuntimeInSeconds`, `maxOutputSize`
- **検索効率**: `retrievalReasoningEffort` (`low` / `medium` / `minimal`)
- **アクティビティログ**: `includeActivity` でプロセスを可視化
- **Activity Flow**: 最新結果・保存済み結果から Agentic Retrieval の内部処理を可視化
  - **トレース**: クエリ計画、ソース検索、推論、回答合成をラウンド別の処理カードで確認
  - **グラフ**: 各アクション、ソースへの分岐、参照、最終結果をノードで表示。移動・拡大縮小に対応
  - **タイムライン**: 記録された開始・完了時刻を共通の時間軸に表示し、処理時間と並列実行を確認
  - **処理の詳細**: 検索要求・最終結果の本文、検索クエリ、モデル、トークン数、ヒット数、生成フィルター・ブースト、参照、RAW JSON を確認
  - **グラフ検索**: `graphSearch` の生成 GQL、結果行、根拠文書を表示
  - **実行状態**: ストリーミング応答を含め、実行中・完了・エラー・未完了を表示
- **名前付きツール**: ツールを選択し、既定値を使用または実行ごとに取得設定を上書き
- **要求単位のソースフィルター**: `filterAddOn` は `2026-11-01-preview` の検索インデックス型ナレッジソースにのみ対応します。未対応の API バージョンやソース種別では、フィルターを無視せず、送信前にエラーを表示します。
- **Retrieve の出力上限**: `2026-11-01-preview` では、指定したバイト数とトークン数の上限をそれぞれ送信します。
- **Microsoft Retriever 1 単体のナレッジベース**: フォームは `minimal` と `extractiveData` を使用し、質問を一つの意味的インテントとして送信します。
- **Microsoft Retriever 1 と外部モデルを併用した `auto`**: `2026-11-01-preview` では、[Auto の初期パス](https://learn.microsoft.com/ja-jp/azure/search/agentic-retrieval-how-to-use-microsoft-retriever#auto-retrieval-reasoning-effort)を使えるように、フォームから質問全文を一つの意味的インテントとして送信します。外部モデルに切り替えるかどうかはサービスが判断します。
- **エンティティグラフ検索**: グラフ対応の Blob ソースで生成 GQL と根拠文書の取得を設定
- **トピックグラフ検索**: 対応ソースでトピック取得方式を継承または上書き
- **API バージョン**: 最低 `2025-11-01-preview`。ツール選択とグラフ取得設定には `2026-11-01-preview` が必要

![](./docs/images/screenshot4_jp.png)

![](./docs/images/screenshot25_jp.jpg)

#### Analyze モード（テキスト分析）
- **Analyze API**: インデックスに対してテキスト分析を実行
- **アナライザー**: `analyzerName` でビルトインまたはカスタムアナライザーをテスト
- **トークナイザー + フィルター**: `tokenizerName`, `charFilters`, `tokenFilters` の組み合わせ
- **ノーマライザー**: `normalizerName` で正規化処理をテスト
- **トークン結果表示**: 分析結果のトークン一覧を表示

![](./docs/images/screenshot5_jp.png)

### 2. **ビルダーツール**

#### Index Builder（インデックスビルダー）
- **インデックス一覧**: 接続中のサービスの全インデックスを表示
- **インデックス作成/更新**: JSON エディターでスキーマを編集して作成・更新
- **Schema Workbench**: Field Matrix で `key`, `searchable`, `filterable`, `sortable`, `facetable`, `retrievable`、Lexical settings、Synonym maps、ベクトル dimensions / profile を編集
- **インデックスレベル設定エディター**: Semantic、Scoring Profiles、Suggesters、Analyzers、Normalizers、Vector profiles をフォームで編集し、JSON に同期
- **グラフプロファイル / トピックグラフエディター**: `graphProfile` のエッジリスト用 22 ロールへのフィールド割り当て、公式サンプルのグラフ用フィールドの追加、`vectorSearch.topicGraphProfiles` (`defaultKind`、`defaultDiversityFactor`、`defaultMinDiversityPoolSize`) の定義、`topicGraphProfile` によるベクトルフィールドとのリンクに対応し、公式ドキュメントの型・属性・範囲に沿って検証（`2026-11-01-preview`）
- **`2026-11-01-preview` のその他のスキーマ追加**: `openAICompatible` ベクトライザーのパラメーターと `random` スコアリング関数 (`seedParameter`)。新しいエディターは他の API バージョンでは参照のみとなり、これらのプロパティを含むインデックスを古い API バージョンで保存しようとすると、サービスへ送信する前に停止
- **差分確認付き公開**: 既存インデックスを更新する前に、セマンティック差分と正規化 JSON 差分を確認
- **依存関係マップ**: 選択中のインデックスについて、ナレッジ ベース、ナレッジ ソース、トピック プロファイル、トピック用インデックスまでの参照関係を図で表示（矢印は参照する側から参照される側）。各リソースはそれぞれのビルダーで開け、インデックスにはドキュメント数を表示し、エディターの未保存の変更も保存前に反映
- **Clone Assistant**: 既存インデックスから置き換え用の定義を作成し、破壊的なスキーマ変更が必要な再構築を支援
- **インデックス削除**: 既存インデックスの削除
- **統計情報取得**: `documentCount`, `storageSize`, `vectorIndexSize` の表示
- **Alias管理**: インデックスAliasの作成・更新・削除・参照先切り替えにより、安全なインデックス入れ替えを支援
- **JSON インポート/エクスポート**: ファイルからのインポート、クリップボードへのエクスポート

![](./docs/images/screenshot6_jp.png)


#### Indexing Pipeline Builder（インデックス取り込みビルダー）
- **パイプラインハブ**: 既存インデクサーを読み込み、関連するデータソースとターゲットインデックスを 1 つのワークスペースで確認
- **ノード別インスペクター**: Pipeline、Source、Target index、Indexer、Run tracker、Raw JSON を文脈を保ったまま切り替え
- **ローカルドラフトライブラリ**: パイプラインドラフトの新規作成、保存、複製、読み込み、削除に対応し、保存前にデータソースのシークレットをマスキング
- **データソース設計**: ソース種別、接続、認証、スコープを設定し、Azure portal の Storage Account URL 貼り付け、接続文字列、System-assigned Managed Identity、User-assigned Managed Identity を選択可能
- **インデクサー設定**: アイデンティティ、スケジュール、フィールドマッピング、出力フィールドマッピング、ソース固有パラメーターを、ターゲット field 候補と検証 notice 付きで編集
- **Raw JSON と Checks**: data source / index / indexer の最終 payload を確認・直接編集し、公開前に検証 issue を確認
- **Publish & Run pipeline**: 既存リソースとの差分を確認してから、データソース公開 → インデックス作成または更新 → インデクサー公開 → インデクサー実行 → ステータス更新を追跡
- **ターゲット検証**: 取り込み後のドキュメント件数、サンプルドキュメント、キー フィールド、マッピング済みフィールドを確認


#### Knowledge Source Builder（ナレッジソースビルダー）
- **ナレッジソース一覧**: 既存のナレッジソースを表示
- **ナレッジソース作成/更新**: 
  - `name`, `kind='searchIndex'`, `description`
  - `searchIndexParameters`: `searchIndexName`, `semanticConfigurationName`, `sourceDataFields`, `searchFields`
- **トピック取得の既定値**: 検索インデックス型ソースで `none` / `balanced` / `diverse` を設定（`2026-11-01-preview`）
- **ナレッジソース削除**: 既存ナレッジソースの削除

![](./docs/images/screenshot8_jp.png)


#### Knowledge Base Builder（ナレッジベースビルダー）
- **ナレッジベース一覧**: 既存のナレッジベースを表示
- **ナレッジベース作成/更新**: `name`, `description`, `knowledgeSources` の配列
- **検索モデル**: Microsoft Retriever 1、GPT-6 系、OpenAI 互換モデルの設定（`2026-11-01-preview`）
- **[名前付きツール](https://learn.microsoft.com/en-us/azure/search/agentic-retrieval-how-to-configure-tools?pivots=rest)**: 対象ソース、フィルター、取得の既定値を設定（`2026-11-01-preview`）
- **ナレッジベース削除**: 既存ナレッジベースの削除

![](./docs/images/screenshot7_jp.png)


#### Synonym Map Builder（シノニムマップビルダー）
- **シノニムマップ一覧**: 既存のシノニムマップを表示
- **Solr形式編集**: 
  - 等価シノニム（カンマ区切り）: `東京, Tokyo, とうきょう`
  - 明示的マッピング（=> 記法）: `TV, television => テレビ`
- **ルール編集UI**: フォームでシノニムルールを個別に追加・編集
- **検証機能**: ルール数制限（最大20000）、書式チェック
- **作成/更新/削除**: シノニムマップの完全なCRUD操作
- **ファイルインポート**: .txt ファイルからのインポート

![](./docs/images/screenshot9_jp.png)


#### Skill Pipeline Builder（スキルパイプラインビルダー）

Azure AI Search のスキルセットをビジュアルフローエディターでオーサリングできるビルダーです。各スキルをノード、入出力をエッジとして左から右への DAG（有向非巡回グラフ）で可視化します。

- **ビジュアルフローエディター**: ReactFlow + dagre による自動レイアウトの DAG 表示
  - ドキュメントノード → スキルノード → インデクサーノード → インデックスノードの4層構造
  - ドラッグ＆ドロップでスキル間の入出力を接続
  - ノードの選択・移動・削除、エッジの接続・削除を GUI で操作
- **スキルセットの CRUD 操作**:
  - 既存のスキルセット一覧表示・読み込み（`listSkillsets` / `getSkillset`）
  - スキルセットの作成・更新（`createOrUpdateSkillset`）、削除（`deleteSkillset`）
  - JSON のインポート/エクスポート（クリップボードコピー、ファイル読み込み）
- **ビルトインスキルテンプレート（15種類）**: ワンクリックでスキルノードを追加
  - テキスト系: Text Split, Key Phrase Extraction, Language Detection, PII Detection, Text Translation, Sentiment V3, Entity Recognition V3, Entity Linking V3, Text Merge
  - ビジョン系: OCR, Image Analysis
  - ユーティリティ系: Conditional, Document Extraction
  - AI 系: Azure OpenAI Embedding, ChatCompletion (GenAI Prompt), Custom Web API
- **エンリッチメントツリー（`/document/…` パス）**:
  - スキル間の入出力パスをツリー構造で可視化
  - パス補完付きの EnrichmentPathPicker コンボボックス
  - 配列出力の自動 `/*` ワイルドカード伝播（Collection 型スキル出力を自動検出）
  ![](./docs/images/screenshot31_jp.png)
- **インデクサー連携**:
  - 既存インデクサーの読み込み（`listIndexers` / `getIndexerDefinition`）
  - `outputFieldMappings` の GUI 編集（エンリッチメントパス → インデックスフィールド）
  - インデクサーノードからインデックスノードへの接続
- **右ペイン: スキル JSON 編集**:
  - 選択スキルの JSON を CodeMirror で編集
  - スキルセットレベルプロパティ（`indexProjections`, `knowledgeStore`, `cognitiveServices` 等）の編集
  - 変更前後の JSON 差分ハイライト表示
- **Debug Runner（デバッグランナー）**:
  - Azure Blob Storage 接続設定（接続文字列、コンテナ名）
  - デバッグ用の一時リソース（データソース、インデックス、インデクサー、スキルセット）の自動プロビジョニング
  - Knowledge Store プロジェクション経由でスキル出力を実データでプレビュー
  - Shaper スキルの自動生成
  - プロビジョニング → 実行 → 取得 → クリーンアップの4ステップ UI
  - 自動クリーンアップ機能（デバッグ完了後に一時リソースを自動削除）
- **エンリッチメントツリープレビュー**:
  - デバッグ実行後のスキル出力値を `/document/…` パスごとにツリー表示
  - 実際のエンリッチメント結果の展開・折りたたみ表示
  - フィールドマッピングの可視化
  ![](./docs/images/screenshot30_jp.png)

- **Azure への Publish（差分確認付き公開）**:
  - ビルダーから直接 Azure AI Search にスキルセットを Publish（作成/更新）
  - Publish 前にフルスクリーンの差分確認ダイアログを表示
  - **セマンティック Diff ビュー**: 追加/削除/変更/並び替えを構造的に表示するテーブル
    ![](./docs/images/screenshot29_jp.png)
  - **テキスト Diff ビュー**: 正規化済み JSON の左右並列比較（CodeMirror による行ハイライト）
    ![](./docs/images/screenshot28_jp.png)
  - ターゲットスキルセット名の選択: 既存スキルセットのドロップダウンまたは新規作成
  - 新規 vs 更新の自動判別（CREATE NEW / UPDATE EXISTING バッジ）
  - ノイズ除去: `@odata.etag`、JSON キー順序、`null` vs 欠損、空配列 vs 欠損を自動無視
  - 差分サマリーのクリップボードコピー
  - フォーマットのみの変更検出通知
- **パイプライン状態の保存/復元**:
  - LocalStorage によるパイプライン構成の永続化
  - 複数パイプラインの保存・切替・削除

![](./docs/images/screenshot24_jp.png)

![](./docs/images/screenshot27_jp.gif)

#### Custom Skill LiveEditor（カスタムスキルライブエディター）

RAGOps Studio を離れることなく、Azure AI Search の Custom Skill をブラウザ上で開発・テスト・デプロイできる Python 統合開発環境です。

- **3つのタブで構成されたワークスペース**:
  - **Code タブ**: CodeMirror による Python シンタックスハイライト付きエディター、スキルの入出力がコード内で参照されているかを示す I/O 接続パネル（🟢 接続済み / 🟡 テストデータ未設定 / 🔴 未接続）
  - **Test タブ**: JSON テスト入出力エディター、stdout/stderr キャプチャ付き実行ログ、バリデーション通知、実行時間表示
  - **Settings タブ**: ランタイム URL 設定、ヘルスチェック、スキルのロード/パブリッシュ操作
- **2つの実行モード**:
  - **Local Run（Pyodide）**: WebAssembly 経由でブラウザ内で Python コードを直接実行 — サーバー不要、即座にフィードバック
  - **Remote Run**: クラウドランタイム（Azure Container Apps + FastAPI）上で実行し、本番環境に近いテストが可能
- **クラウドランタイムアーキテクチャ**:
  - Azure Container Apps 上の FastAPI ベースの Skill Host
  - Dynamic Skill Loading: コードを Azure Blob Storage に保存し、コンテナの再デプロイなしでランタイム時にロード
  - 6つの HTTP エンドポイント: `/health`, `/simulate`, `/execute`, `/upload`, `/skills/{name}`, `/skills/{name}/code`
  - スキルモジュール規約: `def process(input: dict) -> dict`
  - Azure Container Apps 用デプロイスクリプト同梱（`deploy-aca.ps1`, `deploy-aca.sh`）
- **Blob Storage 連携**:
  - アップロードフロー: ローカルコード → 差分プレビュー → 確認 → POST /upload → Blob Storage
  - ダウンロードフロー: エディター起動時に自動ロード、手動ロードボタン、競合時の差分表示
  - SHA-256 ハッシュによる同期状態追跡とビジュアルステータスバッジ（Synced / Dirty / Unknown）
- **スキルパイプラインとの統合**:
  - Skill Pipeline Builder のスキルノードから直接起動
  - スキルの入出力定義に基づくサンプル Python コードの自動生成
  - アップロード成功後に Custom Web API スキルの URI を自動更新
  - ドラフト永続化: リンクされたスキルノードごとにエディター状態を自動保存
- **Diff モード**: ローカルとリモートのコードが異なる場合のサイドバイサイド比較（ハンクナビゲーション付き）
- **ダーク/ライトテーマ対応**、**多言語対応**（日本語/英語）

![](./docs/images/screenshot32_jp.gif)

### 3. **開発者ツール**

#### Search Pipeline Visualizer（検索パイプライン可視化）
- **4ステージ比較**: `text`, `vector`, `hybrid`, `semantic_hybrid` の4つの検索ステージを並列実行
- **ステージごとの結果**: 各ステージで同じクエリを実行して結果を比較
- **スコア変化の追跡**: 
  - Text/Vectorステージ: `@search.score`
  - Hybridステージ: `@search.score`（RRF適用後）
  - Semantic Hybridステージ: `@search.score` と `@search.rerankerScore`
- **ドキュメント比較**: 各ステージでどのドキュメントが返されるかを可視化
- **キーフィールド自動推定**: インデックスから一意キーフィールドを自動判定

![](./docs/images/screenshot12_jp.png)

#### QPS Tester（クエリパフォーマンステスター）
- **5つの検索モード同時測定**: `query`, `semantic`, `vector`, `hybrid`, `semantic_hybrid`
- **並行実行**: 指定した並行数でリクエストを同時実行
- **パフォーマンス指標**: 
  - QPS（Queries Per Second）
  - レイテンシー（p50, p95）
  - 成功/エラー数
- **結果保存**: 実験ランとしてテスト結果を保存

![](./docs/images/screenshot10_jp.png)

#### Index Cluster Visualizer（インデックスクラスタ可視化）
- **EFLC ベースのインデックス探索**: 既存のベクトル field をスキャンし、Embedding-First Lightweight Clustering で似た文書グループを発見
- **Adaptive Sampling**: チャンク型、独立型、不明のインデックス構造を検出し、特定ソース文書への偏りを抑えるサンプリング戦略を選択
- **クラスタリングと 2D 射影**: K-Means++、任意の Macro → Micro 階層クラスタリング、PCA、UMAP、t-SNE、PCA → UMAP による 2D 射影を実行
- **クラスタ散布図とドキュメント閲覧**: 散布図でクラスタをホバーまたは選択し、クラスタ内の所属ドキュメントを確認
- **クラスタ関係グラフ**: セントロイド類似度グラフ、ブリッジ文書、共通ファセット/キーワード、エッジ信頼度を確認し、マクログラフからマイクロクラスタグラフへドリルダウン
- **EFLC v1/v2 要約方式**: 軽量な v1 を維持しつつ、v2 では Role-aware evidence、複数ファセット命名、兄弟クラスタとの差分となる inclusion / exclusion criteria、ETA トポロジー診断、HSA による bottom-up マクロ要約を利用
- **メタインデックス生成**: クラスタ要約、ファセット、条件、セントロイド情報、Trace、token usage を Azure AI Search のメタインデックスに保存
- **Global → Local 2 段階検索**: 先にメタインデックスを検索し、macro / micro / facet / question node を経由して候補を絞り込み、元インデックスで Local 検索を実行。Trace と Stats も確認可能
- **可視化データと Meta JSON の永続化**: `.ragvis.json` は座標やグラフ構造、`.ragmeta.json` は LLM 要約、Trace、token usage、再利用可能な Meta 状態として保存


#### Knowledge Graph Playground / Ontology Editor
- **グラフの閲覧**: [エンティティグラフ](https://learn.microsoft.com/azure/search/agentic-knowledge-source-how-to-entity-graph)と[トピックグラフ](https://learn.microsoft.com/azure/search/agentic-knowledge-source-how-to-topic-graph)を可視化し、属性やトピックのタイトルを確認（`2026-11-01-preview`）
- **トピックのホイール表示**: トピックインデックスでは「ホイール」タブで、階層を [Apache ECharts](https://echarts.apache.org/) のサンバーストで確認できます。扇形の幅はコーパスに占める割合で、トピックをクリックするとその階層に拡大します。「チャンクを重ねる」では、参照元のコンテンツインデックスのチャンク（最大 500 件）を、最も近い末端トピックに割り当てて表示し（推定値）、チャンクをクリックすると本文を表示します
- **トピックのツリー表示**: 「ツリー」タブでは、同じ階層を ECharts のツリーで確認できます。横・縦・放射のレイアウト、展開・折りたたみ、移動・拡大縮小に対応し、読み込んだ階層・チャンク・選択はホイールと共有します。Tab キーで開くトピック一覧から、キーボードだけでも操作できます
- **GQL 検索**: クエリを実行し、結果グラフ、表、根拠文書、診断を表示
- **GQL 入力ガイド（初心者向け）**: 取得したグラフの型・関係名・名前から作るテンプレート、実在するパターンを一覧できる「グラフの地図」、条件を選んで作るビルダーから始められます。入力中の候補表示、実行前の書き方チェック（全角記号、`==`、存在しない型名など）、クエリの各節の読み解きにも対応
  - ガイドの表示・非表示はブラウザーに保存され、ページを再読み込みしても維持されます。
- **グラフ文書の編集**: フォームや JSON で修正・プレビューし、差分確認後に管理対象外のインデックスへ保存
- **オントロジー編集**: JSON-LD の型と関係を編集し、既存の Blob ソースに適用（再処理キャッシュが必要）

#### Knowledge Graph Builder

ツールメニューの **Builders → Knowledge Graph Builder**、または Playground の **「グラフを構築」**から開きます。既存の Playground とは別タブで、入力・計画の承認・構築・検証を行います。完了後は **「Playground で開く」**で構築したグラフへ移動します。トピックを検索設定に自動で接続することはありません。

- **エンティティグラフ**: 既存の Blob コンテナーとインライン JSON-LD を使用します。Azure CLI にサインインし、対象のストレージ設定を読み取れることが必要です。Foundry IQ が新規ナレッジソースの同期と抽出を行います。[Azure 側の前提条件](https://learn.microsoft.com/azure/search/agentic-knowledge-source-how-to-entity-graph#prerequisites)
- **トピックグラフ**: Windows x64 で、埋め込み済みの検証用インデックスと公式 Topic Graph ランタイムを使用します。固定コミットの [Foundry IQ Skills](https://github.com/microsoft/azure-skills/archive/7847020998043c6231929b364c35393b7cdab270.zip) を展開し、Python 3.12〜3.14 で `bootstrap.py setup topicgraph` を明示的に実行します。その後、[公式 CLI の `download-native` 手順](https://github.com/microsoft/azure-skills/blob/7847020998043c6231929b364c35393b7cdab270/.github/plugins/foundry-iq-skills/skills/foundry-iq/workflows/graph/topic-graph-build/references/native-runtime.md)でネイティブ実行ファイルを確認・取得します。アプリからの自動インストールは行いません。

**有効化の方法**: `npm run dev` の代わりに **`npm run dev:graph`** で開発サーバーを起動します。構築はループバック接続で、Microsoft Entra ID の Search 接続（`2026-11-01-preview`）でのみ動作します。既存のグラフの閲覧は、通常の `npm run dev` でも行えます。

**トピックグラフの準備（初回のみ）**: リポジトリ直下に `.env.graph.local` を作成します（`*.local` は Git の管理対象外です）。

```dotenv
FOUNDRY_IQ_PLUGIN_ROOT=D:\tools\foundry-iq-skills
FOUNDRY_IQ_PYTHON=C:\Python312\python.exe
```

`FOUNDRY_IQ_PLUGIN_ROOT` は、`graph` フォルダーを含む、展開した `foundry-iq-skills` フォルダーです。`FOUNDRY_IQ_PYTHON` は、`bootstrap.py setup topicgraph` で使った Python 実行ファイルの絶対パスです。不足があると、Builder が手順を画面に表示します。

**モデルの指定**: チャットと埋め込みのモデルは、**LLM モデル設定**のプロファイル（Azure OpenAI のみ）から選択します。使うのは各プロファイルのエンドポイントとデプロイ名だけで、キーやトークンは使いません。プロファイルにはモデル名が保存されないため、デプロイ名がモデル名と同じ場合だけ自動で入力されます。異なる場合は入力してください。

**トピックグラフの入力フォーム**: 入力は「入力インデックス（インデックス、キー、本文、ベクトル、出典の各フィールドと、ソースのベクトルを作成した埋め込みモデル。インデックスのベクトライザーに定義があれば自動で入力されます）」「作成するトピックインデックス」「トピック名を付けるモデル」「Azure 上の場所」の順にまとめています。

### Eval Dataset Generator（評価データセットジェネレーター）
- **LLM による評価データセット自動生成**: Azure AI Search インデックス内の実ドキュメントから、Search Parameter AutoTuning 互換の JSONL 評価データセットを自動生成
- **2つの生成モード**:
  - **Classic モード**: インデックスから N 件のドキュメントをサンプリングし、Azure OpenAI でドキュメントごとに M 件のクエリを生成
  - **Ragas モード**: 4 象限（Single/Multi × Specific/Abstract）にクエリ総数を largest-remainder 法で按分し、Persona・Style（web_search/chat/formal/informal）・Length（short/medium/long）を直交軸として多様なクエリ分布を実現
- **多段階品質パイプライン**:
  - **表層重複排除**: Jaccard 類似度による重複排除（閾値: 0.85）
  - **Round-trip Consistency（Promptagator）**: 再検索して元ドキュメントが top-k に入らないクエリを棄却
  - **意味的重複排除**: Azure OpenAI Embeddings のコサイン類似度による重複排除
  - **Difficulty Evolution（Evol-Instruct）**: パラフレーズ・否定・集約・抽象化によるクエリ難化
  - **Hard Negative Mining（DPR スタイル）**: expected_ids 外の上位 k 件を `hard_negative_ids` として記録し、対比学習信号を強化
- **Domain Schema 注入（RAGEval）**: ドメイン固有のエンティティ・関係・制約をプロンプトに注入し、事実性とスキーマ整合性を向上
- **NDCG 互換 relevance_grades**: 関連度スコアを自動付与（`expected_ids[0]` → 3、副ドキュメント → 2、hard negatives → 0）
- **Entity-KG**: ドキュメントごとに固有名詞・専門用語を LLM 抽出し、entity Jaccard で multi-hop ペアを精緻化（token Jaccard へ自動フォールバック）
- **RAFT (Retrieval Augmented Fine-Tuning)**: オラクル文書 + ディストラクター文書を組み合わせた Chain-of-Thought Fine-Tuning データセットを生成し、RAFT JSONL としてエクスポート（Zhang et al., 2024）
- **LLM 認証**: Azure OpenAI 向けの API Key、Bearer Token、Azure AD（Entra ID）認証に対応
- **データセット永続化**: 生成済みデータセットを localStorage（`ragops.evalDatasets.v1`）に保存・読み込み・削除
- **JSONL エクスポート**: JSONL 形式でのダウンロード、または Search Parameter AutoTuning への直接送信
- **リアルタイム進捗表示**: フェーズごとの進捗表示（サンプリング → 生成 → グラウンディング → 埋め込み → 難化 → ハードネガティブ → 完了）
- **キャンセル対応**: 任意の時点で生成をキャンセル可能（部分的な結果は保持）

#### Search Parameter AutoTuning（検索パラメータ自動チューニング）
- **パラメータ自動最適化**: パラメータの組み合わせを網羅的にテストして最適な設定を発見
- **JSONLデータセット対応**: クエリ/回答フィールドを含むJSONL形式の評価データセットをアップロード
- **複数の最適化目標**: 
  - Precision@k: 上位k件中の関連文書の割合
  - Recall@k: 全関連文書のうち取得できた割合
  - NDCG (Normalized Discounted Cumulative Gain): ランク付き関連度スコア
  - MRR (Mean Reciprocal Rank): 最初の関連結果の逆順位の平均
- **パラメータグリッドサーチ**: 
  - インデックス選択: 複数のインデックスを横断テスト
  - ベクトルウェイト: ハイブリッド検索の重み付けを最適化（0.0-1.0）
  - ベクトルk: 異なる取得件数（k値）をテスト
  - ハイブリッドmaxTextRecallSize: テキスト再現率の上限を最適化
  - クエリタイプ: クエリ構文の比較 (`simple`, `full`, `semantic`)
  - ベクトル閾値: `vectorSimilarity` と `searchScore` の閾値設定をテスト
- **リアルタイム進捗追跡**: 最適化の進行状況をライブ更新で監視
- **結果可視化**: スコア付きでパラメータの組み合わせをランキング表示
- **最良設定の自動検出**: 最適なパラメータを自動識別して適用
- **実行履歴**: 最適化結果を実験ランとして保存し将来の参照用に保持
- **復帰機能**: 過去の最適化ランを復元・レビュー可能

![](./docs/images/screenshot11_jp.png)

#### Filter Builder Modal（フィルタービルダー）
- **OData フィルター構築**: GUIでフィルター式を構築
- **複数条件の組み合わせ**: AND/OR ロジック
- **演算子サポート**: `eq`, `ne`, `gt`, `ge`, `lt`, `le`, `search.in` など
- **構文検証**: フィルター式の検証とプレビュー

![](./docs/images/screenshot15_jp.png)

#### Index Inspector Modal（インデックスインスペクター）
- **スキーマ詳細表示**: フィールド定義、ベクトル設定、セマンティック構成などを表示
- **JSON ビューアー**: インデックス定義の完全なJSONを表示
- **クリップボードコピー**: 定義をコピーして再利用可能

#### Text to Vector Modal（テキストからベクトル変換）
- **テキスト埋め込み変換**: text-embedding-ada-002 などを使用
- **ベクトル次元確認**: 生成されたベクトルの次元数を表示
- **結果のコピー**: 生成されたベクトルをクエリに貼り付け可能

#### JWT Decoder Modal（JWT デコーダー）
- **JWT トークン解析**: `x-ms-query-source-authorization` 用のトークンをデコード
- **ヘッダー・ペイロード表示**: JWT の各部を JSON で表示
- **JWE対応**: 暗号化トークン（JWE）も部分的に解析
- **有効期限確認**: `exp`, `iat`, `nbf` などのタイムスタンプを ISO8601 とローカル時刻で表示

#### Vector Optimizer（ベクトルオプティマイザー）
- **ベクトル最適化計算**: `quantization`, `truncationDimension`, `stored`, `rescoring` の組み合わせによるサイズ計算
- **最適化設定比較**:
  - 量子化: `scalarQuantization` (int8) / `binaryQuantization` (1bit)
  - `truncationDimension`: MRL による次元削減
  - `stored`: ソースデータの保存有無
  - `rescoring`: 再スコアリング用の全精度コピー保持
- **理論サイズ計算**: vector index, source, originals の各要素のバイト数を表示
- **オーバーヘッド注記**: HNSW グラフなど実際のオーバーヘッドについての説明

![](./docs/images/screenshot14_jp.png)

### 4. **実験管理（Experiments & Runs）**

![](./docs/images/screenshot13_jp.png)

#### 実験（Experiments）
- **実験作成**: 名前、説明、タグ、ピン留めで実験を整理
- **実験一覧**: 更新日時順に表示、ピン留め実験を上位表示
- **デフォルトコンテキスト**: 実験ごとに apiVersion などを保存
- **実験削除**: 実験と配下の全ラン・アーティファクトを一括削除

#### ラン（Runs）
- **ラン保存**: クエリ実行結果をランとして保存
  - `runType`: 例）`query`, `semantic`, `vector`, `hybrid`, `semantic_hybrid`, `analyze`, `agentic_retrieve`, `qps_test`, `auto_tuning`
  - `status`: `success` / `error` / `canceled`
  - `context`: endpoint / apiVersion / authType（必要に応じて indexName / knowledgeBaseName）
  - `params`: リクエストボディ
  - `metrics`: レイテンシ/経過時間、request id など
  - `startedAt` / `endedAt`: 実行時刻
- **ラン一覧**: 実験配下のランを時系列表示（最大200件）
- **ラン選択**: 複数ラン（最大10件）を選択して結果を並べて比較
- **表比較**: `query` / `semantic` / `vector` / `hybrid` / `semantic_hybrid` / `agentic_retrieve` の順位付き結果を列単位で比較
  - 同一文書の順位変化、検索スコア、リランカースコア、応答時間、RAW 結果を表示
  - **Agentic Retrieval の多様性比較**: Agentic の Run を 2 件以上選ぶと、ソース別の `kind`、`diversityFactor`、`minDiversityPoolSize` を基準 Run と比較できます。表示するのはリクエストに記録された値です。上書きがない場合、実行当時の実効値は表示しません。各 Run のヘッダーには `retrievalReasoningEffort`(サービスが適用した値。応答の `agenticReasoning` アクティビティから読み取り、なければリクエストの値)も表示します。モデルによる計画を行う `low` 以上の Run と `minimal` の Run を取り違えないためです。モデルの計画で実行ごとに生成クエリが変わるため、比較には `minimal` を使ってください。
  - **上位文書の差分**: 上位 K 件（5、10、20、50）をソース名と文書キー（または Blob URL）で照合し、重複を除いて共通・追加・脱落を集計します。同じ質問と KB で `extractiveData` を使い、Activity と参照を含めて実行してください。照合情報や順位付きデータがない場合は集計しません。文書の差分はトピックの網羅率を示すものではありません。
  - **トピックの網羅状況**: 「トピックを読み込む」で、ナレッジソースからコンテンツインデックス、ベクトルフィールドにリンクされたトピックグラフ プロファイル、トピックインデックスの順にたどります。トピックの階層と、比較対象の上位チャンクのベクトル(コンテンツインデックスの保存済みベクトル)を読み取り(書き込みなし)、各チャンクのベクトルでトピックインデックスをベクトル検索して、最も近い重心(`HasCentroidVector`)を持つ末端トピックに割り当てます。重心ベクトルを取得可能(retrievable)にする必要はありません。Run ごとに、トピックのツリーマップ(全 Run で同じ配置)、順位別のトピック色の帯、ヒットしたトピック数、実効トピック数(各トピックの割合 p から exp(−Σ p ln p))、カバー率(ヒットしたトピックのコーパス占有率の合計)を表示し、基準 Run との実効トピック数の差も確認できます。公開済みのトピックインデックスにはチャンクごとの所属が保存されていないため(公式ツールの `list-members` も重心への近さで判定します)、割り当ては構築時の分類と完全には一致しない推定値です。接続プロファイルの API バージョンは `2026-11-01-preview` が必要です。
  - スコア尺度は検索モードごとに異なるため、異種モード間では順位と同一文書の移動を中心に比較
- **ラン削除**: 個別ランの削除
- **クエリフィルター**: クエリテキストでランを絞り込み
- **実験ノート**: 実行前にメモを記録し、次に保存される Run に注釈を紐付け
  - ビルダーエリアに折りたたみ可能なノートパネル
  - ノートは Run データの一部として IndexedDB に永続化（`note` フィールド）
  - ラン一覧でジャーナルアイコン付きでノートプレビューを表示
  ![](./docs/images/screenshot26_jp.jpg)

#### アーティファクト（Artifacts）
- **アーティファクト保存**: ランに紐づく追加データ
  - QPSテスト結果
  - その他カスタムデータ
- **アーティファクト取得**: ランIDから関連アーティファクトを取得

#### エクスポート/インポート
- **Bundle形式**: JSON形式でラン・アーティファクトをまとめてエクスポート
  - `kind`: `'ragops-studio:runs'`
  - `version`: `1`
  - `exportedAt`: エクスポート日時（ISO8601）
  - `runs`, `artifacts` の配列
- **インポート**: エクスポートしたBundleを別環境でインポート

### Feature Portal（フィーチャーポータル）
- **ウェルカム画面 / 機能ディレクトリ**: RAGOps Studio の全機能をカード形式で一覧表示する起動時画面
- **カテゴリ別グルーピング**: 検索モード、ビルダーツール、最適化 & テスト、開発者ツール、実験管理、Azure AI Search 機能（Coming Soon）の 6 カテゴリで整理
- **機能カード**: 各カードに機能名・アイコン・説明を表示し、クリックで直接機能を起動
- **ステップバイステップガイド**: カードの `?` ボタンをクリックして使い方ガイドを表示
  - **2つのガイドモード**: Basic（初心者向け簡易版）と Advanced（詳細版 + Tips）
  - **Modal モード**: ポータルからフルオーバーレイでガイドを表示
  - **Companion モード**: 機能起動後もフローティングで持続し、対象の UI 要素をハイライト
  - **DOM 要素ハイライト**: アクティブなステップに対応する UI 要素をハイライトし、スムーズにスクロール
  - **Tips セクション**: 各機能のエキスパート向けヒントとベストプラクティス
  - **ドキュメントリンク**: Microsoft Learn の公式ドキュメントへの直接リンク
- **起動時表示の制御**: 「次回から自動表示しない」チェックボックスで非表示設定（localStorage に永続化）
- **日英バイリンガル対応**: すべてのカードタイトル・説明・ガイド内容が日本語と英語で利用可能

### 5. **UI/UX**

#### テーマ
- **6つのテーマ**: System, Dark, Light, Midnight, Forest, Solarized
- **システム連動**: Systemテーマ選択時はOS設定に追従

#### 多言語対応
- **2言語サポート**: 日本語（ja）、英語（en）
- **ブラウザ言語自動検出**: 初回起動時にブラウザ言語を検出
- **UI完全翻訳**: 全てのラベル、メッセージ、エラー文が翻訳済み

#### レイアウト
- **3ペイン構造**: 
  - 左ペイン: 実験・ラン一覧（リサイズ可能）
  - 中央ペイン: クエリビルダー / 各種ビルダー / ツール
  - 右ペイン: JSON ビューアー（リクエスト/レスポンス/ファセット、リサイズ・折りたたみ可能）
- **タブ機能**: 
  - Builder: メインクエリビルダー
  - Latest: 最新の実行結果
  - Run タブ: 選択したランの結果（最大10個まで開ける）
  - ツールタブ: QPS Tester, Search Pipeline Visualizer, Vector Optimizer, 各種Builder
- **ドラッグリサイズ**: パネル境界をドラッグしてサイズ調整、設定はブラウザに保存

## 技術スタック

### フロントエンド
- **React 19.2** - UI フレームワーク
- **TypeScript 5.9** - 型安全な開発
- **Vite 7.2** - 高速ビルドツール
- **Bootstrap 5.3** - UI コンポーネント

### 主要ライブラリ
- **@uiw/react-codemirror 4.25** - CodeMirror 6 ベースの React コンポーネント
  - @codemirror/lang-json - JSON 構文ハイライト
  - @codemirror/search - 検索・置換機能
  - @uiw/codemirror-theme-github - GitHub テーマ
- **react-window 2.2** - 仮想スクロール（大量データの効率的な表示）
- **idb 8.0** - IndexedDB ラッパー（クライアントサイドデータベース）
- **diff 8.0** - テキスト差分計算
- **DOMPurify 3.3** - XSS 対策（HTML サニタイゼーション）
- **uuid 13.0** - UUID v4 生成
- **undici 7.16** - 高速 HTTP クライアント（fetch polyfill）
- **@xyflow/react 12** - フローチャート可視化（Skill Pipeline Builder で使用）
- **dagre 0.8** - 有向グラフの自動レイアウト
- **Pyodide** - WebAssembly によるブラウザ内 Python 実行（Custom Skill LiveEditor で使用）

### 開発ツール
- **ESLint 9.39** + **typescript-eslint 8.46** - コード品質チェック
- **Vitest 4.0** - ユニットテスト

## セットアップ

### 必要要件
- Node.js 18以降
- npm または yarn

### インストール

```bash
# 依存パッケージのインストール
npm install
```

### 開発サーバーの起動

```bash
npm run dev
```

ブラウザで `http://localhost:5173` を開きます。

### ビルド

```bash
npm run build
```

ビルド成果物は `dist/` ディレクトリに出力されます。

### その他のコマンド

```bash
# ESLint による静的解析
npm run lint

# シノニムマップの生成
npm run gen:synonymmap

# テストの実行
npm run test

# プレビュー（ビルド後の確認）
npm run preview
```

## プロジェクト構造

```
ragops-studio/
├── src/
│   ├── components/          # React コンポーネント
│   │   ├── AppHeader.tsx    # ヘッダー（言語/テーマ切替、ツールメニュー）
│   │   ├── InfoTooltip.tsx  # ツールチップコンポーネント
│   │   ├── builders/        # 各種ビルダーコンポーネント
│   │   │   ├── AgenticBuilderForm.tsx        # エージェント検索フォーム
│   │   │   ├── AnalyzeBuilderForm.tsx        # テキスト分析フォーム
│   │   │   ├── ClassicSearchBuilderForm.tsx  # クラシック検索フォーム
│   │   │   ├── BuilderActions.tsx            # 実行ボタン等のアクション
│   │   │   ├── BuilderConnectionSection.tsx  # 接続情報セクション
│   │   │   ├── BuilderErrorNotice.tsx        # エラー表示
│   │   │   ├── BuilderTabPane.tsx            # ビルダータブペイン
│   │   │   ├── FilterQueryBuilder.tsx        # フィルタークエリ入力
│   │   │   ├── IndexBuilder.tsx              # インデックスビルダー
│   │   │   ├── KnowledgeBaseBuilder.tsx      # ナレッジベースビルダー
│   │   │   ├── KnowledgeSourceBuilder.tsx    # ナレッジソースビルダー
│   │   │   ├── SearchParameterAutoTuning.tsx # 検索パラメータ自動チューニング
│   │   │   ├── SkillPipelineBuilder.tsx       # スキルパイプラインビルダー
│   │   │   ├── SkillPipelineDebugRunner.tsx   # デバッグランナー
│   │   │   ├── SkillPipelineEnrichmentTreePreview.tsx # エンリッチメントツリー
│   │   │   ├── SkillPipelineRightPane.tsx     # スキルパイプライン右ペイン
│   │   │   ├── EnrichmentPathPicker.tsx       # エンリッチメントパスピッカー
│   │   │   ├── PublishDiffModal.tsx           # スキルセット Publish 差分確認
│   │   │   ├── SkillCodeEditor.tsx            # Custom Skill Python コードエディター
│   │   │   ├── SynonymMapBuilder.tsx         # シノニムマップビルダー
│   │   │   └── VectorOptimizerBuilder.tsx    # ベクトルオプティマイザー
│   │   ├── modals/          # モーダルダイアログ
│   │   │   ├── FilterBuilderModal.tsx        # フィルタービルダー
│   │   │   ├── IndexInspectorModal.tsx       # インデックスインスペクター
│   │   │   ├── JwtDecoderModal.tsx           # JWT デコーダー
│   │   │   └── TextToVectorModal.tsx         # テキスト→ベクトル変換
│   │   └── viewers/         # 結果表示・可視化コンポーネント
│   │       ├── JsonViewer.tsx                # JSON 表示
│   │       ├── LeftPane.tsx                  # 左ペイン（実験・ラン一覧）
│   │       ├── QueryPerformanceTester.tsx    # QPS テスター
│   │       ├── RequestJsonEditor.tsx         # リクエスト JSON エディター
│   │       ├── ResultViewPanel.tsx           # 結果表示パネル
│   │       ├── RightJsonViewerPane.tsx       # 右ペイン（JSON ビューアー）
│   │       ├── AgenticActivityTimeline.tsx    # エージェントアクティビティタイムライン
│   │       └── SearchPipelineVisualizer.tsx  # 検索パイプライン可視化
│   ├── hooks/               # カスタムフック
│   │   └── useApiOperations.ts  # API 操作フック（Execute処理）
│   ├── lib/                 # コアロジック
│   │   ├── aiSearchRest.ts  # Azure AI Search REST API クライアント
│   │   ├── azureBlobStorage.ts # Azure Blob Storage REST クライアント
│   │   ├── analyzeCatalog.ts # アナライザーカタログ定義
│   │   ├── db.ts            # IndexedDB 操作
│   │   ├── diffText.ts      # テキスト差分計算
│   │   ├── model.ts         # データモデル定義
│   │   ├── odataFilter.ts   # OData フィルター解析
│   │   ├── odataFilter.test.ts # OData フィルターテスト
│   │   ├── pyodideRunner.ts # Pyodide WASM Python 実行
│   │   ├── skillRuntime.ts  # Skill Runtime HTTP クライアント
│   │   └── translations.ts  # 多言語対応（ja/en）
│   ├── types/               # TypeScript 型定義
│   │   ├── app.ts           # アプリケーション型
│   │   └── index.ts         # エクスポート
│   ├── utils/               # ユーティリティ関数
│   │   ├── apiHelpers.ts           # API ヘルパー関数
│   │   ├── appRequestBodies.ts     # リクエストボディ構築
│   │   ├── debugRunnerHelpers.ts   # デバッグランナーヘルパー
│   │   ├── enrichmentTree.ts       # エンリッチメントツリー構築
│   │   ├── helpers.ts              # 汎用ヘルパー
│   │   ├── localStorage.ts         # ローカルストレージ操作
│   │   ├── searchFacets.ts         # ファセット抽出
│   │   ├── skillPipelineOutputFieldMappings.ts # outputFieldMappings ヘルパー
│   │   ├── skillsetDiff.ts                 # スキルセットセマンティック差分計算
│   │   └── index.ts                # エクスポート
│   └── App.tsx              # メインアプリケーションコンポーネント
├── skill-runtime/           # クラウド Skill Runtime（Python）
│   ├── main.py              # FastAPI Skill Host サーバー
│   ├── Dockerfile           # コンテナイメージ定義
│   ├── requirements.txt     # Python 依存パッケージ
│   └── skills/              # スキルモジュールディレクトリ
├── scripts/                 # ビルドスクリプト
│   ├── generateSynonymMap.mjs  # シノニムマップ生成スクリプト
│   └── skill-runtime/       # ACA デプロイスクリプト（deploy-aca.ps1/.sh）
├── public/                  # 静的ファイル
├── index.html               # HTML エントリーポイント
├── vite.config.ts           # Vite 設定
├── tsconfig.json            # TypeScript 設定
└── package.json             # npm パッケージ設定
```

## 接続設定

アプリケーション起動後、ヘッダーの「Settings」から Azure AI Search の接続情報を設定します：

### 認証方式
1. **API Key 認証**（推奨）
   - Endpoint: Azure AI Search サービスのエンドポイント URL（例: `https://your-service.search.windows.net`）
   - API Key: 管理者キーまたはクエリキー
   - API バージョン: データプレーン REST API バージョン（新規接続の既定値: `2026-08-01-preview`。グラフ検索では `2026-11-01-preview` を選択）

2. **Bearer Token 認証**
   - Endpoint: Azure AI Search サービスのエンドポイント URL
   - Bearer Token: Azure AD トークン（`Bearer` プレフィックスあり/なし両対応）
   - API Version: REST API バージョン

### その他の設定
- **Query Source Authorization**: Knowledge Retrieval API 用の `x-ms-query-source-authorization` ヘッダー（オプション）
- **Connection Profiles**: 複数の接続プロファイルを作成して切り替え可能
- **Display Fields**: 結果表示時のタイトル/テキストフィールド設定
  - `displayTitleFields`: タイトルに使うフィールド（カンマ区切り、デフォルト: `title,name,id,key,documentId,chunkId,path,url,metadata_storage_name`）
  - `displayTextFields`: テキストに使うフィールド（カンマ区切り、デフォルト: `text,content,description,chunk`）

### 開発環境のプロキシ
開発時（`npm run dev`）は、CORS エラー回避のため Vite の開発プロキシを自動使用します。Azure AI Search エンドポイント（`*.search.windows.net` または `*.search.azure.com`）への接続は `/api-proxy` 経由で行われます。

Serverless Developer（プレビュー）も通常のAzure AI Searchエンドポイントと認証方式で接続できます。Serverlessのインデクサー機能を使用する場合は、接続設定で`2026-05-01-preview`以降を選択してください。Serverlessではインデックスエイリアスなど、一部の機能はサポートされません。

## 主な使い方

### 基本的な検索フロー

1. **接続設定**: ヘッダーの Settings から Azure AI Search に接続
2. **モード選択**: 画面上部のタブでモード選択（Query / Semantic-Vector / Agentic / Analyze）
3. **インデックス/ナレッジベース選択**: 
   - Query/Semantic-Vector/Analyze: `indexName` を選択
   - Agentic: `knowledgeBaseName` を選択
4. **クエリ作成**: 
   - **Form モード**: GUI でパラメータを入力（デフォルト）
   - **JSON モード**: 「JSON」タブで JSON を直接編集
5. **実行**: 「Run」ボタン（または Ctrl/Cmd + Enter）でクエリ実行
6. **結果確認**: 
   - 中央ペイン: ドキュメント一覧、ファセット、エラー表示
   - 右ペイン: Request/Response/Facets の JSON 表示

### 実験管理

1. **実験作成**: 左ペインの「+ New Experiment」で新しい実験を作成
2. **実行**: 実験を選択した状態でクエリを実行
  - 実行ごとにRunが自動で保存される
3. **履歴確認**: 実験配下のランをクリックして過去の結果を再確認
4. **複数ラン比較**: 
   - ランのチェックボックスを選択（最大10個）
   - タブに各ランの結果が表示される
   - 並べて比較できる
5. **エクスポート**: 「Export Runs」で選択したランを JSON ファイルに出力
6. **インポート**: 「Import Runs」で他の環境からエクスポートしたランをインポート

### 開発者ツールの使い方

#### Search Pipeline Visualizer
1. ヘッダー「Tools」→「Search Pipeline Visualizer」を選択
2. index, search, vector text などを入力
3. 「Run All Stages」で4ステージ（text, vector, hybrid, semantic_hybrid）を並列実行
4. 各ステージのスコアと返却ドキュメントを比較

#### QPS Tester
1. ヘッダー「Tools」→「QPS Tester」を選択
2. Query/Semantic-Vector モードで検索条件を設定
3. Requests per mode（モードごとのリクエスト数）と Concurrency（並行数）を設定
4. 「Run Test」で5つのモード（query, semantic, vector, hybrid, semantic_hybrid）のパフォーマンスを測定
5. 結果を Run として保存可能

#### ビルダー系ツール
- ヘッダー「Tools」から各ビルダーを開く
- 一覧から既存リソースを選択して編集、または新規作成
- JSON エディターで直接編集し、Create/Update で保存

## 開発者向け情報

### データ永続化

- **IndexedDB** を使用してブラウザ内にデータを保存
- データベース名: `ragops-studio`、バージョン: 1
- ストア構成:
  - **experiments**: 実験データ（`experimentId`, `name`, `description`, `tags`, `pinned`, `createdAt`, `updatedAt`, `defaultContext`）
  - **runs**: ランデータ（`runId`, `experimentId`, `runType`, `status`, `startedAt`, `endedAt`, `context`, `params`, `metrics`, `artifactIds`, `note`）
  - **artifacts**: アーティファクト（`artifactId`, `runId`, `type`, `content`, `createdAt`）
  - **settings**: 設定データ（`id='app'`, `settings`）
- `src/lib/db.ts` でデータベース操作を実装
- 初回起動時に `ensureSeedData()` でデフォルトプロファイルと最初の実験を自動作成

### API クライアント

- `src/lib/aiSearchRest.ts` で Azure AI Search REST API との通信を実装
- 標準的な `fetch` API を使用
- 実装されている API 関数:
  - **searchDocuments**: POST /indexes/{indexName}/docs/search（検索）
  - **analyzeIndex**: POST /indexes/{indexName}/analyze（テキスト分析）
  - **agenticRetrieve**: POST /knowledgebases/{knowledgeBaseName}/retrieve（Knowledge Retrieval API）
  - **listIndexes**: GET /indexes（インデックス一覧）
  - **getIndexDefinition**: GET /indexes/{indexName}（インデックス定義取得）
  - **getIndexStatistics**: GET /indexes/{indexName}/stats（統計情報）
  - **createOrUpdateIndex**: PUT /indexes/{indexName}（インデックス作成/更新）
  - **deleteIndex**: DELETE /indexes/{indexName}（インデックス削除）
  - **listKnowledgeBases**: GET /knowledgebases（ナレッジベース一覧）
  - **getKnowledgeBase**: GET /knowledgebases/{name}（ナレッジベース取得）
  - **createOrUpdateKnowledgeBase**: PUT /knowledgebases/{name}（作成/更新）
  - **deleteKnowledgeBase**: DELETE /knowledgebases/{name}（削除）
  - **listKnowledgeSources**: GET /knowledgesources（ナレッジソース一覧）
  - **getKnowledgeSource**: GET /knowledgesources/{name}（取得）
  - **createOrUpdateKnowledgeSource**: PUT /knowledgesources/{name}（作成/更新）
  - **deleteKnowledgeSource**: DELETE /knowledgesources/{name}（削除）
  - **listSynonymMaps**: GET /synonymmaps（シノニムマップ一覧）
  - **getSynonymMap**: GET /synonymmaps/{name}（取得）
  - **createOrUpdateSynonymMap**: PUT /synonymmaps/{name}（作成/更新）
  - **deleteSynonymMap**: DELETE /synonymmaps/{name}（削除）
  - **listSkillsets**: GET /skillsets（スキルセット一覧）
  - **getSkillset**: GET /skillsets/{name}（スキルセット取得）
  - **createOrUpdateSkillset**: PUT /skillsets/{name}（スキルセット作成/更新）
  - **deleteSkillset**: DELETE /skillsets/{name}（スキルセット削除）
  - **listIndexers**: GET /indexers（インデクサー一覧）
  - **getIndexerDefinition**: GET /indexers/{name}（インデクサー定義取得）
  - **createOrUpdateIndexer**: PUT /indexers/{name}（インデクサー作成/更新）
  - **deleteIndexer**: DELETE /indexers/{name}（インデクサー削除）
  - **runIndexer**: POST /indexers/{name}/run（インデクサー実行）
  - **getIndexerStatus**: GET /indexers/{name}/status（インデクサー状態取得）
  - **createOrUpdateDataSource**: PUT /datasources/{name}（データソース作成/更新）
  - **deleteDataSource**: DELETE /datasources/{name}（データソース削除）
- **Azure Blob Storage REST クライアント** (`src/lib/azureBlobStorage.ts`):
  - Account SAS トークンのクライアントサイド生成（Web Crypto API / HMAC-SHA256）
  - Blob 一覧取得、JSON Blob の読み込み、コンテナ削除
  - Knowledge Store プロジェクションデータの取得・解析
- エラーハンドリング: RestResult 型で成功/失敗を統一的に処理
- リクエスト ID トラッキング: `x-ms-client-request-id`（UUID v4）を自動付与、レスポンスの `request-id` ヘッダーを取得
- 開発環境プロキシ: `import.meta.env.DEV` 時は `/api-proxy` 経由で Azure へ接続（CORS 回避）

### 状態管理

- React の `useState` / `useEffect` / `useMemo` / `useCallback` を使用
- グローバル状態は `App.tsx` で管理:
  - 実験・ラン一覧
  - 現在の検索フォーム（`SearchFormState` / `AgenticFormState` / `AnalyzeFormState`）
  - UI状態（`centerTab`, `labMode`, `builderMode`, `isRightPaneCollapsed` など）
  - 結果データ（`latestResponse`, `runResultMap`, `resultPages`）
- カスタムフック:
  - `useApiOperations`: API 実行ロジック（onExecute, onExecuteAllModes）を抽象化
- ローカルストレージ:
  - `localStorage` に `theme`, `paneSizes`, `isRightPaneCollapsed` を保存
  - `src/utils/localStorage.ts` でラッパー関数を提供

### テスト

```bash
npm run test
```

- **Vitest** を使用したユニットテスト
- テストファイル: `src/lib/odataFilter.test.ts`
  - OData フィルター式の解析テスト
  - 演算子、論理演算、関数呼び出しなどの検証

### リクエストボディ構築

- `src/utils/appRequestBodies.ts` で各モードのリクエストボディを構築:
  - **buildSearchBodyFromForm**: `SearchFormState` → Search API リクエストボディ
    - `vectorQueries` 配列の構築（`text`/`vector`/`imageUrl`/`imageBinary`）
    - semantic パラメータの展開
    - 空文字列・デフォルト値の除外
  - **buildAgenticBodyFromForm**: `AgenticFormState` → Knowledge Retrieval API リクエストボディ
  - **buildAnalyzeBodyFromForm**: `AnalyzeFormState` → Analyze API リクエストボディ

### コードエディター

- **CodeMirror 6** ベースの `@uiw/react-codemirror` を使用
- 使用箇所:
  - Request JSON Editor（中央ペイン）
  - JSON Viewer（右ペイン）
  - 各種ビルダーの JSON エディター
- 機能:
  - JSON 構文ハイライト（`@codemirror/lang-json`）
  - 検索・置換（`@codemirror/search`）
  - テーマ切替（githubLight / githubDark）
  - 行番号表示
  - 折りたたみ（foldGutter）

### ファセット表示

- `src/utils/searchFacets.ts` で Search API レスポンスから `@search.facets` を抽出
- 各ファセットフィールドの値と件数を表示
- 右ペインの「Facets」タブに表示

### OData フィルター解析

- `src/lib/odataFilter.ts` で OData フィルター式をトークン化・解析
- サポート機能:
  - 演算子: `eq`, `ne`, `gt`, `ge`, `lt`, `le`, `and`, `or`, `not`
  - 関数: `search.in`, `geo.distance`, `search.ismatch` など
  - 文字列リテラル、数値、`null`, `true`/`false`
- Filter Builder Modal で使用

## ライセンス

このプロジェクトは [LICENSE](LICENSE) ファイルに基づいてライセンスされています。

## 貢献

プルリクエストを歓迎します。大きな変更の場合は、まず Issue を開いて変更内容を議論してください。

## 関連リンク

- [Azure AI Search ドキュメント](https://learn.microsoft.com/azure/search/)
- [Azure AI Search REST API リファレンス](https://learn.microsoft.com/rest/api/searchservice/)
- [React ドキュメント](https://react.dev/)
- [Vite ドキュメント](https://vitejs.dev/)
