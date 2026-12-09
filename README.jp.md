<p align="center">
  <img src="./public/icon.png" alt="RAGOps Studio — for Azure AI Search" width="240" height="240">
</p>

# RAGOps Studio — for Azure AI Search

**RAGOps, from query to quality.**

Azure AI Search の高度な機能を学習・実験できる Web ベースの開発ツールです。

![RAGOps Studio — for Azure AI Search](https://img.shields.io/badge/Azure-AI%20Search-0078D4?style=flat-square&logo=microsoft-azure)
![React](https://img.shields.io/badge/React-19.2-61DAFB?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript)
![Vite](https://img.shields.io/badge/Vite-7.2-646CFF?style=flat-square&logo=vite)

> 📦 RAGOps Studio Series
>
> - RAGOps Studio — for Azure AI Search（this repo）: React/TypeScript ベースで検索インデックスの観測・比較・改善を行うワークベンチ（Series #1）
> - [RAGOps Studio — for Document Intelligence / Content Understanding](https://github.com/nohanaga/ragops-studio-for-di-cu/blob/main/README.ja.md): Azure AI Document Intelligence / Content Understanding を用いて文書解析レイヤーを改善するワークベンチ（Series #2）
>
> - English: [README.md](README.md) | [FEATURES.md](FEATURES.md) | [INTRODUCTION.md](docs/INTRODUCTION.md)

![](./docs/images/screenshot1_jp.jpg)

> **📖 RAGOps Studio の詳しい紹介は [INTRODUCTION.jp.md](docs/INTRODUCTION.jp.md) または [Qiita](https://qiita.com/nohanaga/items/f5d6ec340f238c8220be) をご覧ください**

## 特徴

- 🔍 **4つの検索モード**: クラシック検索、セマンティック&ベクトル検索、エージェント検索（Knowledge Retrieval API）、テキスト分析
- 🛠️ **ビルダーツール**: インデックス、インデックスAlias、取り込みパイプライン、ナレッジソース、ナレッジベース、シノニムマップ、スキルセット（ビジュアルパイプラインビルダー）の作成・管理
- 🔖 **Index Builder（インデックスビルダー）**: フィールドマトリックスによるスキーマ編集、インデックスレベル設定エディター、差分確認付き公開、クローンアシスタント、Aliasによる安全な切り替え
- 🔄 **Indexing Pipeline Builder（インデックス取り込みビルダー）**: Azure AI Searchのデータソース→インデクサー→インデックスの取り込みフローを、ドラフト管理とノード別インスペクター付きで設計・公開・実行・検証
- 🧭 **Index Cluster Visualizer（インデックスクラスター可視化）**: EFLCベースのベクトルスキャン、クラスタリング、グラフ探索、LLMメタインデックス生成、Global→Localの2段階検索
- 🧩 **スキルパイプラインビルダー**: ビルトインスキルテンプレート、エンリッチメントツリープレビュー、デバッグランナー付きのビジュアル DAG エディター
- 📝 **Custom Skill LiveEditor**: Custom Skill のブラウザ統合 Python IDE—ローカル実行（Pyodide/WASM）、クラウドデプロイ（Azure Container Apps）、Blob Storage 同期対応
- 🧬 **Eval Dataset Generator**: Azure OpenAI を使用してインデックス内の実ドキュメントから AutoTuning 互換 JSONL 評価データセットを自動生成。多段階品質フィルター（Round-trip Consistency、意味的重複排除、Difficulty Evolution、Hard Negative Mining）および RAFT/HyDE データセット生成対応
- 🎯 **検索パラメータ自動チューニング**: 評価データセットを使用して検索パラメータを自動最適化
- 🧪 **実験管理**: クエリ履歴の保存、結果の比較、エクスポート/インポート
- 🎨 **多機能UI**: 6つのテーマ、日英対応、3ペインレイアウト、リサイズ可能なパネル
- 🧭 **Feature Portal**: カード形式の機能ディレクトリ付きインタラクティブなウェルカム画面。UI 要素ハイライト付きのステップバイステップガイドと、実際に操作しながら学べる Companion モードを搭載
- 💾 **オフライン対応**: IndexedDB でブラウザ内にデータ保存

## セットアップ

### 必要要件
- Node.js 18以降
- Azure AI Search サービス

### インストール

```bash
# リポジトリのクローン
git clone https://github.com/nohanaga/ragops-studio.git
cd ragops-studio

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

### Skill Runtime（オプション）

**Custom Skill LiveEditor** のリモート実行およびクラウドデプロイ機能を使用するには、Skill Runtime（Azure Container Apps 上にデプロイする FastAPI ベースの Python バックエンド）のセットアップが必要です。

セットアップとデプロイ手順は [skill-runtime/README.jp.md](skill-runtime/README.jp.md) を参照してください。

## 使い方

1. **接続設定**: ヘッダーの「Settings」から Azure AI Search のエンドポイントと API キーを設定
2. **モード選択**: Query / Semantic-Vector / Agentic / Analyze のいずれかを選択
3. **クエリ作成**: フォームまたは JSON で検索条件を入力
4. **実行**: 「Run」ボタン（Enter）で実行
5. **結果確認**: 中央ペインで結果を確認、右ペインで JSON を参照

詳細な機能説明は [FEATURES.jp.md](FEATURES.jp.md) を参照してください。

## 主なコマンド

```bash
# 開発サーバー
npm run dev

# プロダクションビルド
npm run build

# リント
npm run lint

# テスト
npm run test

# カバレッジ付きテスト（CI と同じ）
npm run test:coverage

# プレビュー（ビルド後）
npm run preview

# シノニムマップ生成
npm run gen:synonymmap
```

## 技術スタック

- **React 19.2** - UI フレームワーク
- **TypeScript 5.9** - 型安全な開発
- **Vite 7.2** - 高速ビルドツール
- **Bootstrap 5.3** - UI コンポーネント
- **CodeMirror 6** - コードエディター
- **ReactFlow (@xyflow/react)** - フローチャート可視化
- **dagre** - グラフ自動レイアウト
- **Pyodide** - WebAssembly によるブラウザ内 Python 実行
- **IndexedDB (idb)** - クライアントサイドデータベース

## プロジェクト構造

```
ragops-studio/
├── src/
│   ├── components/     # React コンポーネント
│   ├── hooks/          # カスタムフック
│   ├── lib/            # コアロジック（API, DB, 翻訳）
│   ├── types/          # TypeScript 型定義
│   ├── utils/          # ユーティリティ関数
│   └── App.tsx         # メインコンポーネント
├── public/             # 静的ファイル
├── skill-runtime/     # クラウド Skill Runtime（FastAPI + Python）
├── scripts/            # ビルドスクリプト
└── package.json        # npm 設定
```


## セキュリティ / CORS に関する注意

- 本アプリは主に **ローカルでの学習・開発用途** を想定しています。接続設定（API キー / Bearer トークンなど）はブラウザ側で扱われます。
- **API キー等の資格情報をエンドユーザーのブラウザに配布する形での公開運用は推奨されません。** 公開/本番運用を行う場合は、資格情報を **サーバー側** に置き、バックエンド/プロキシ経由で Azure AI Search を呼び出してください。
- Azure AI Search の CORS は制限があります。Microsoft のドキュメントでは、**セキュリティ上の理由により CORS をサポートするのはクエリ API のみ**（インデックスの `corsOptions` で設定）とされています。
- `npm run dev` には、ローカル開発時の CORS 回避のための開発プロキシが含まれます。一方 `npm run preview` はビルド成果物を配信するため、バックエンド/プロキシが無い場合はブラウザから直接リクエストされ CORS で失敗します。

## Azure ログイン (DefaultAzureCredential)

Bearer トークンを手入力する代わりに、`npm run dev` を起動したマシンの Azure サインイン情報を自動的に使用できます。開発サーバーが `@azure/identity` の `DefaultAzureCredential` でトークンを取得するため、`az login` などで事前にサインインしておくだけで利用できます。

- **選択場所**: 接続設定の `authType`、LLM プロファイルの認証方式、Vector Optimizer の Text to Vector、Skill Pipeline のデバッグ実行 (ストレージ) で「Azure ログイン (DefaultAzureCredential)」を選択します。`x-ms-query-source-authorization` にも、サインイン中のユーザーのトークンを自動的に使用するオプションがあります。
- **トークンの扱い**: Azure AI Search と Blob Storage のトークンは開発プロキシ (`/api-proxy`) がサーバー側で付与するため、ブラウザには渡りません。Azure OpenAI はブラウザから直接呼び出すため、有効期限の前に自動更新されるトークンをメモリ上でのみ保持します。いずれも IndexedDB や localStorage には保存されません。
- **資格情報の探索順**: 環境変数、Workload Identity、Managed Identity、Visual Studio Code、Azure CLI、Azure PowerShell、Azure Developer CLI、ブローカーの順です ([Learn](https://learn.microsoft.com/azure/developer/javascript/sdk/authentication/credential-chains))。開発者ツールだけを使う場合は、起動前に環境変数 `AZURE_TOKEN_CREDENTIALS=dev` を設定してください。
- **必要なロール**: サインイン中のアカウントに、Azure AI Search (Search Service Contributor、Search Index Data Contributor など)、Azure OpenAI (Cognitive Services OpenAI User)、Blob Storage (Storage Blob Data Reader など) のロールが必要です。
- **制約**: `npm run dev` で、かつ `*.search.windows.net`、`*.search.azure.com`、`*.blob.core.windows.net` のエンドポイントの場合のみ使用できます。関連するエンドポイントはループバック (localhost) からのリクエストに限定されており、`vite --host` などで公開した場合も他の端末にはトークンを渡しません。

## 貢献

このプロジェクトは個人管理のコミュニティプロジェクトですが、Microsoft Open Source で示されている貢献の考え方を参考に、建設的で安全な参加を歓迎します。

- バグ報告、改善提案、ドキュメント修正、機能追加の Pull Request を歓迎します。
- 変更前に Issue または Discussion で背景と方針を共有すると、レビューが進めやすくなります。
- Pull Request には目的、主な変更点、確認した動作、関連 Issue を記載してください。
- 既存の構成、命名規則、日英対応、セキュリティ上の注意に沿った最小差分を心がけてください。
- AI 生成コンテンツや支援ツールを使用した場合も、投稿者自身が内容を確認し、正確性と適切性に責任を持ってください。

### 行動規範

本プロジェクトでは [Microsoft Open Source Code of Conduct](https://opensource.microsoft.com/codeofconduct/) を参照し、すべての参加者に敬意ある協力的なコミュニケーションを求めます。ハラスメント、不適切な言動、個人情報の無断公開などは許容されません。


## ライセンス

このプロジェクトは [LICENSE](LICENSE) ファイルに基づいてライセンスされています。


これは個人的なプロジェクトであり、マイクロソフトの公式製品ではありません。本プロジェクトはコミュニティ主導で開発されており、現状のまま提供されます。マイクロソフトを含む開発者は、本ソフトウェアの使用に起因するいかなる問題についても責任を負わず、公式なサポートは提供されません。

## 関連リンク

- [Azure AI Search ドキュメント](https://learn.microsoft.com/azure/search/)
- [Azure AI Search REST API リファレンス](https://learn.microsoft.com/rest/api/searchservice/)
- [詳細な機能ガイド](FEATURES.jp.md)
- [Skill Runtime（Custom Skill バックエンド）](skill-runtime/README.jp.md)

---

**RAGOps, from query to quality.**
