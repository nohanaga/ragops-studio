<p align="center">
  <img src="./public/icon.png" alt="RAGOps Studio — for Azure AI Search" width="240" height="240">
</p>

# RAGOps Studio — for Azure AI Search

**RAGOps, from query to quality.**

A web-based development tool for learning and experimenting with advanced features of Azure AI Search.

![RAGOps Studio — for Azure AI Search](https://img.shields.io/badge/Azure-AI%20Search-0078D4?style=flat-square&logo=microsoft-azure)
![React](https://img.shields.io/badge/React-19.2-61DAFB?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript)
![Vite](https://img.shields.io/badge/Vite-7.2-646CFF?style=flat-square&logo=vite)

> 📦 RAGOps Studio Series
>
> - RAGOps Studio — for Azure AI Search (this repo): A React/TypeScript workbench for observing, comparing, and improving search index quality (Series #1)
> - [RAGOps Studio — for Document Intelligence / Content Understanding](https://github.com/nohanaga/ragops-studio-for-di-cu): A workbench for refining the document parsing layer with Azure AI Document Intelligence and Content Understanding (Series #2)
>
> - 日本語版: [README.jp.md](README.jp.md) | [FEATURES.jp.md](FEATURES.jp.md) | [INTRODUCTION.jp.md](docs/INTRODUCTION.jp.md)

![](./docs/images/screenshot1_en.jpg)

> **📖 For a comprehensive introduction to RAGOps Studio, see [Introduction](docs/INTRODUCTION.md)**

## Features

- 🔍 **4 Search Modes**: Classic search, Semantic & Vector search, Agentic search (Knowledge Retrieval API), Text analysis
- 🛠️ **Builder Tools**: Create and manage indexes, index aliases, indexing pipelines, knowledge sources, knowledge bases, synonym maps, and skillsets (visual pipeline builder)
- 🔖 **Index Builder**: Field Matrix schema editing, index-level configuration editors, diff-reviewed publishing, Clone Assistant, and Alias-based index swaps
- 🔄 **Indexing Pipeline Builder**: Design, publish, run, and verify Azure AI Search data source → indexer → index ingestion flows with draft management and per-node inspectors
- 🧭 **Index Cluster Visualizer**: EFLC-based vector scanning, clustering, graph exploration, LLM meta-index generation, and Global → Local 2-stage search
- 🧩 **Skill Pipeline Builder**: Visual DAG editor for skillset authoring with built-in skill templates, enrichment tree preview, and debug runner
- 📝 **Custom Skill LiveEditor**: Browser-integrated Python IDE for Custom Skills with local execution (Pyodide/WASM), cloud deployment (Azure Container Apps), and Blob Storage sync
- 🧬 **Eval Dataset Generator**: Automatically generate AutoTuning-compatible JSONL evaluation datasets from index documents using Azure OpenAI, with multi-stage quality filters (round-trip consistency, semantic dedup, difficulty evolution, hard negative mining), and RAFT/HyDE dataset generation
- 📊 **Performance Testing**: QPS tester, search pipeline visualizer
- 🎯 **Search Parameter AutoTuning**: Automatically optimize search parameters using evaluation datasets
- 🧪 **Experiment Management**: Save query history, compare results, export/import
- 🎨 **Rich UI**: 6 themes, bilingual (EN/JP), 3-pane layout, resizable panels
- 🧭 **Feature Portal**: Interactive welcome screen with card-based feature directory, step-by-step guided walkthroughs with UI element highlighting, and companion mode for hands-on learning
- 💾 **Offline Support**: Data storage in browser using IndexedDB

## Setup

### Requirements
- Node.js 18 or later
- Azure AI Search service

### Installation

```bash
# Clone the repository
git clone https://github.com/nohanaga/ragops-studio.git
cd ragops-studio

# Install dependencies
npm install
```

### Start Development Server

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

### Build

```bash
npm run build
```

Build artifacts will be output to the `dist/` directory.

### Skill Runtime (Optional)

To use the **Custom Skill LiveEditor**'s remote execution and cloud deployment features, you need to set up the Skill Runtime — a FastAPI-based Python backend deployed on Azure Container Apps.

See [skill-runtime/README.md](skill-runtime/README.md) for setup and deployment instructions.

## Usage

1. **Connection Settings**: Configure your Azure AI Search endpoint and API key from the "Settings" in the header
2. **Select Mode**: Choose from Query / Semantic-Vector / Agentic / Analyze
3. **Create Query**: Enter search conditions using the form or JSON editor
4. **Execute**: Click "Run" button (or Enter)
5. **View Results**: Check results in the center pane, JSON in the right pane

For detailed feature documentation, see [FEATURES.md](FEATURES.md).

## Commands

```bash
# Development server
npm run dev

# Production build
npm run build

# Lint
npm run lint

# Test
npm run test

# Test with coverage (as in CI)
npm run test:coverage

# Preview (after build)
npm run preview

# Generate synonym map
npm run gen:synonymmap
```

## Tech Stack

- **React 19.2** - UI framework
- **TypeScript 5.9** - Type-safe development
- **Vite 7.2** - Fast build tool
- **Bootstrap 5.3** - UI components
- **CodeMirror 6** - Code editor
- **ReactFlow (@xyflow/react)** - Flow chart visualization
- **dagre** - Automatic graph layout
- **Pyodide** - In-browser Python execution via WebAssembly
- **IndexedDB (idb)** - Client-side database

## Project Structure

```
ragops-studio/
├── src/
│   ├── components/     # React components
│   ├── hooks/          # Custom hooks
│   ├── lib/            # Core logic (API, DB, translations)
│   ├── types/          # TypeScript type definitions
│   ├── utils/          # Utility functions
│   └── App.tsx         # Main component
├── public/             # Static files
├── skill-runtime/     # Cloud Skill Runtime (FastAPI + Python)
├── scripts/            # Build scripts
└── package.json        # npm configuration
```

## Security & CORS notice

- This app is primarily a **local development/learning tool**. Connection settings (including API keys or bearer tokens) are handled by the browser.
- **Do not ship a public deployment that exposes Azure AI Search credentials to end users.** For production/public use, put credentials on a **server-side** component and call Azure AI Search via your own back-end/proxy.
- Azure AI Search CORS is limited. Microsoft documentation notes that, **for security reasons, only query APIs support CORS** (configured via index `corsOptions`).
- `npm run dev` includes a development proxy to avoid CORS during local development. `npm run preview` serves the production build and will make direct browser requests unless you provide a back-end/proxy.

## Azure sign-in (DefaultAzureCredential)

Instead of pasting bearer tokens, the app can use the Azure sign-in of the machine that runs `npm run dev`. The dev server gets tokens with `DefaultAzureCredential` from `@azure/identity`, so signing in beforehand (for example with `az login`) is enough.

- **Where to select it**: choose "Azure sign-in (DefaultAzureCredential)" for the connection `authType`, the LLM profile auth mode, Text to Vector in the Vector Optimizer, and the storage option in the Skill Pipeline debug run. `x-ms-query-source-authorization` can also use the signed-in user's token automatically.
- **Token handling**: the dev proxy (`/api-proxy`) attaches Azure AI Search and Blob Storage tokens on the server side, so they never reach the browser. Azure OpenAI is called directly from the browser, so only that token is kept in memory and refreshed before it expires. Nothing is written to IndexedDB or localStorage.
- **Credential order**: environment variables, Workload Identity, Managed Identity, Visual Studio Code, Azure CLI, Azure PowerShell, Azure Developer CLI, then the broker ([Learn](https://learn.microsoft.com/azure/developer/javascript/sdk/authentication/credential-chains)). To use developer tools only, set `AZURE_TOKEN_CREDENTIALS=dev` before starting the server.
- **Required roles**: the signed-in account needs roles on Azure AI Search (for example Search Service Contributor and Search Index Data Contributor), Azure OpenAI (Cognitive Services OpenAI User), and Blob Storage (for example Storage Blob Data Reader).
- **Limits**: available only with `npm run dev` and `*.search.windows.net`, `*.search.azure.com`, or `*.blob.core.windows.net` endpoints. The related endpoints accept loopback (localhost) requests only, so a server exposed with `vite --host` does not hand tokens to other machines.

## Contributing

This project is a personally maintained community project, but it welcomes constructive and safe participation by following the contribution principles used by Microsoft Open Source where applicable.

- Bug reports, improvement suggestions, documentation fixes, and feature pull requests are welcome.
- Before making a change, consider opening an issue or discussion to share the background and proposed direction.
- Pull requests should describe the purpose, main changes, validation performed, and related issues.
- Keep changes focused and consistent with the existing architecture, naming, bilingual support, and security guidance.
- If you use AI-generated content or assistance tools, you are still responsible for reviewing the result and ensuring that it is accurate, appropriate, and contribution-ready.

### Code of Conduct

This project refers to the [Microsoft Open Source Code of Conduct](https://opensource.microsoft.com/codeofconduct/) and expects all participants to communicate with respect and care. Harassment, inappropriate conduct, or publishing another person's private information without permission is not acceptable. 


## License

This project is licensed under the terms specified in the [LICENSE](LICENSE) file.


This is a personal project and is not an official Microsoft product. This project is community-driven and provided AS-IS without any warranties. The developers, including Microsoft, assume no responsibility for any issues arising from the use of this software, and no official support is provided.

## Related Links

- [Azure AI Search Documentation](https://learn.microsoft.com/azure/search/)
- [Azure AI Search REST API Reference](https://learn.microsoft.com/rest/api/searchservice/)
- [Introduction](docs/INTRODUCTION.md)
- [Detailed Feature Guide](FEATURES.md)
- [Skill Runtime (Custom Skill Backend)](skill-runtime/README.md)

---

**RAGOps, from query to quality.**
