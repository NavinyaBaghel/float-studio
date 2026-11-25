# Cursor AI Code Editor: Features & Extensions Guide

An overview of Cursor's AI-native editing capabilities, codebase context tools, cloud workflows, and extension ecosystem.

Cursor is an AI-native code editor forked from Visual Studio Code. It preserves familiar VS Code shortcuts, settings, and extension compatibility while integrating autonomous AI agents, multi-file editing, and deep semantic codebase understanding directly into the development workflow.

---

## 1. Core AI & Editor Features

### Agent & Multi-File Editing
Run autonomous agents capable of creating and editing multiple files simultaneously, executing terminal commands, searching the web via `@web`, and structuring complex tasks using **Plan mode** before applying code modifications.

### Tab Autocomplete & Inline Edit
Receive multi-line, context-aware predictive completions as you type with **Tab**, apply targeted refactors with inline edit prompts (`Ctrl+K` / `Cmd+K`), and use Composer/chat modes (`Cmd+I` / `Cmd+L`) for broader feature scaffolding.

### Codebase Context & Rules
Leverage automatic semantic codebase indexing, `@-mentions` (including `@browser` and Computer Use for interacting with local apps or simulators), persistent project instructions via `.cursor/rules/` or `AGENTS.md`, and reusable custom skills.

### Cloud & Workflow Integrations
Offload tasks to background and cloud agents (including interactive canvases), automate pull request reviews with **BugBot**, and connect external tools like Notion, Slack, and Google Workspace via Cursor plugins and Model Context Protocol (MCP) servers.

---

## 2. Extension Management & Security

- **Installing Extensions:** Open the Extensions sidebar using `Ctrl+Shift+X` (Windows/Linux) or `Cmd+Shift+X` (macOS), search by keyword or extension name, and install with one click. You can also import existing profiles and keybindings directly from VS Code.
- **Open VSX & First-Party Replacements:** Because Cursor is a VS Code fork, extensions are sourced primarily from the Open VSX Registry rather than the proprietary Microsoft Visual Studio Marketplace. When certain Microsoft-exclusive extensions are unavailable, Cursor provides maintained first-party Anysphere alternatives.
- **Supply-Chain & Malware Protection:** Extension queries and downloads route through `marketplace.cursorapi.com`, incorporating automated malware scanning, blocklists, publisher verification, and enterprise allowlists. Developers should still verify publisher identities and version compatibility before installing third-party packages.

---

## 3. Recommended Extensions for Cursor

| Extension | Category | Key Benefit in Cursor |
| :--- | :--- | :--- |
| **GitLens** | Source Control | Inline Git blame annotations, commit history inspection, and branch comparisons alongside AI generated edits. |
| **GitHub Pull Requests** | Collaboration | Review, comment on, and merge GitHub PRs directly inside the editor without context switching. |
| **Tailwind CSS IntelliSense** | Frontend / CSS | Utility class autocomplete, hover CSS previews, and linting for Tailwind-based UI projects. |
| **Path IntelliSense** | Productivity | Instant filename and relative path autocompletion across imports and asset references. |
| **npm IntelliSense** | JavaScript / Node | Autocompletes installed npm module names in `import` and `require` statements. |
| **Color Highlight / Color Info** | UI / Styling | Renders visual color swatches and format conversions inline for hex, RGB, and HSL values. |
| **Better Comments** | Readability | Categorizes code annotations into color-coded alerts, TODOs, queries, and highlights. |
| **Bookmarks** | Navigation | Marks and jumps between key lines across large codebases quickly. |
| **Markdown All in One** | Documentation | Keyboard shortcuts, live preview, and table-of-contents generation for READMEs and `AGENTS.md` files. |
| **Rainbow CSV** | Data | Color-codes columns and provides SQL-like querying for CSV and TSV datasets. |
| **tldraw Diagramming** | Diagramming | Embeds an interactive infinite whiteboard inside Cursor for architecture sketches and wireframes. |

---

## 4. Built-in Float Studio Integration

Float Studio incorporates direct native support for all 11 recommended extensions:
1. **Interactive Whiteboard:** Access the embedded `tldraw` canvas from Extensions panel or Command Palette.
2. **Markdown All in One:** Live preview and table of contents for markdown documents.
3. **Rainbow CSV:** Multi-colored column inspection and filtering for tabular data.
4. **BugBot PR Reviews:** Automated pull request review and inline Composer refactoring.
5. **Model Context Protocol (MCP):** Connect to Notion, Slack, Google Workspace, GitHub, and custom stdio/SSE servers.
6. **Plan Mode & Multi-file Agents:** Structured plan generation followed by multi-file autonomous execution.
