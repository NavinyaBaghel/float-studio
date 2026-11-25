# Float Studio (`float-studio`)

> Production-complete AI-first Code Studio & Editor with the full Cursor feature suite, multi-model engine, Composer agent workflows, and native Monaco intelligence.

---

## ⚡ Cursor Features & Capabilities

### 1. Cursor Tab (AI Inline Code Completion)
- **Native Ghost Text**: Integrated with Monaco's `registerInlineCompletionsProvider` to deliver ultra-low latency predictive code continuations.
- **Keyboard Navigation**: Press `Tab` to accept suggestions, `Esc` or continue typing to dismiss.
- **Configurable**: Toggleable on/off via the status bar or Settings.

### 2. Cursor Inline Edit (`Cmd/Ctrl + K`)
- **Floating AI Refactoring Widget**: Press `Cmd/Ctrl + K` in the editor over any line or selection.
- **Streaming Replacements**: Enter natural language instructions (e.g. *"Refactor into async/await"*, *"Add strict TypeScript types"*).
- **Inline Diff Preview**: View additions and deletions, then press `Enter` to accept or `Esc` to reject.

### 3. Cursor Composer (`Cmd/Ctrl + I`)
- **Multi-File Agent Powerhouse**: Docked or floating modal to build, refactor, and generate entire features across multiple files simultaneously.
- **Checkpoints & Snapshots**: Automated workspace snapshots before every run with one-click `Restore Checkpoint` undo history.
- **Live Multi-File Diff Cards**: Review syntax-highlighted diffs per file with individual `Accept` / `Reject` or global `Accept All` / `Reject All`.

### 4. `@` Context Mentions Engine
- Triggered by typing `@` in Chat, Composer, or Inline Edit:
  - `@Files` & `@Folders`: Reference specific workspace files or directories.
  - `@Codebase`: Query the entire semantic index.
  - `@Git`: Inject workspace git status and changed files.
  - `@Terminal`: Attach recent terminal outputs and logs.
  - `@Problems`: Inject compiler & linter diagnostics.
  - `@Docs` & `@Web`: Attach external documentation and references.

### 5. Codebase Indexing & Semantic Search
- **BM25 & Trigram Tokenizer**: High-speed chunking and relevance ranking across all project files.
- **Fast Code Search API**: Powers `@Codebase` context retrieval.

### 6. Project Rules (`.cursorrules` & `.floatrules`)
- Automatic detection of `.cursorrules` in project root.
- System-prompt injection across all AI workflows (Tab, Edit, Composer, Chat).
- Dedicated in-IDE editor and template library in Settings.

### 7. Terminal AI & "Fix with AI" Diagnostics
- **Interactive Terminal**: Real-time command execution, history recall, and output inspection.
- **Terminal Cmd+K**: Natural language to shell command generator.
- **Instant "Fix with AI"**: One-click action on any terminal error or compiler problem that opens Composer pre-loaded with the error and stack trace.

### 8. Multi-Model Provider & BYOK Architecture
- **Supported Providers**: Google Gemini (Flash, Pro), OpenAI (GPT-4o, o1, o3-mini), Anthropic (Claude 3.7 Sonnet, 3.5 Sonnet), xAI (Grok 3, Grok 2), DeepSeek (V3, R1), and Local Ollama.
- **BYOK (Bring Your Own Key)**: Direct local storage persistence and per-request secure header injection.

### 9. Git Source Control & Status Bar
- Visual change tracking (`M` Modified, `U` Untracked, `D` Deleted).
- **AI Commit Message Generator**: 1-click generation of conventional commit messages based on diffs.
- **Cursor Status Bar**: Branch status, error indicators, Cursor Tab toggle, model selector, and language stats.

---

## 🛠️ Getting Started

### Prerequisites
- Node.js 18+
- npm or bun

### Local Development
```bash
# 1. Install dependencies
npm install

# 2. Configure environment (optional, or use BYOK in-app)
cp .env.example .env.local

# 3. Start development server
npm run dev
```

### Production Build
```bash
npm run build
npm start
```
