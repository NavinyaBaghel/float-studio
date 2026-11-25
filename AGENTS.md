# AGENTS.md — Float Autonomous Agent Guidelines

## 1. Overview
Float Studio operates with full autonomous agent capabilities mirroring Cursor AI Code Editor. Autonomous agents in Float can execute multi-file edits, run terminal commands, leverage Plan mode, search external knowledge with `@web`, and inspect live user interfaces with `@browser` (Computer Use).

---

## 2. Agent Principles & Modes

### Plan Mode
- Always use **Plan Mode** for complex tasks requiring changes across more than 2 files or architectural refactors.
- Structure your response into:
  1. **Architecture & Scope**: Identify components, stores, and backend dependencies.
  2. **File Modification Breakdown**: Explicitly list files to create, edit, or delete with concrete target edits.
  3. **Verification Steps**: Specify TypeScript checks, unit tests, and runtime validation.

### Multi-File Editing
- Modify files comprehensively without leaving placeholders (no `// TODO: add rest here` or incomplete blocks).
- Ensure import paths are strictly typed and match existing TypeScript aliases (`@/*` or relative paths).

### Context & Mentions
- `@web`: Trigger web search for real-time documentation, API changes, and latest package releases.
- `@browser`: Trigger Computer Use / browser subagents to test running web applications on `http://localhost:PORT`, inspect visual UI state, and verify interactions.
- `@codebase`: Semantic search across all indexed files.
- `@git`: Inspect active git status, diffs, and branch context.

---

## 3. Extension & Tooling Standards
Float Studio supports 11 core extensions modeled after the Open VSX and Cursor ecosystem:
- **GitLens**: Inline blame annotations and commit history tracking.
- **GitHub Pull Requests**: Review, comment, and merge PRs directly inside the IDE.
- **Tailwind CSS IntelliSense**: Real-time CSS utility preview and class validation.
- **Path IntelliSense & npm IntelliSense**: Path and node module autocompletion.
- **Color Highlight**: Visual inline swatches for HEX/RGB/HSL.
- **Better Comments**: Standardized comment tags (`TODO:`, `!`, `?`, `*`).
- **Bookmarks**: Bookmark lines across files for rapid navigation.
- **Markdown All in One**: Live preview and TOC generation.
- **Rainbow CSV**: Tabular column colorization and inspection.
- **tldraw Diagramming**: Interactive infinite canvas for architecture designs.
- **Model Context Protocol (MCP)**: Tool integration for Notion, Slack, Google Workspace, GitHub.
- **BugBot**: Automated PR reviews with 1-click Composer fix recommendations.

---

## 4. Verification Commands
When working on Float Studio on Windows:
```bash
cmd.exe /c npx tsc --noEmit
cmd.exe /c npm run build
```
Ensure dev server runs cleanly on `http://localhost:3000`.
