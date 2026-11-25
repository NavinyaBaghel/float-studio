import { FileNode, TerminalEntry, DiagnosticItem } from '../../types';
import { flattenFileTree } from '../../lib/utils';

export interface ContextTag {
  id: string;
  type: 'file' | 'folder' | 'codebase' | 'git' | 'terminal' | 'problems' | 'docs' | 'web' | 'browser';
  name: string;
  value?: string;
}

export function resolveContextTags(
  tags: ContextTag[],
  files: FileNode[],
  terminalEntries: TerminalEntry[],
  diagnostics: DiagnosticItem[] = []
): string {
  if (tags.length === 0) return '';

  const flat = flattenFileTree(files);
  const sections: string[] = ['[Attached Context via @ Mentions]'];

  for (const tag of tags) {
    if (tag.type === 'file') {
      const file = flat.find((f) => f.path === tag.name || f.path.endsWith('/' + tag.name));
      if (file && file.content) {
        sections.push(`\n--- File: ${file.path} ---\n${file.content}`);
      }
    } else if (tag.type === 'folder') {
      const folderFiles = flat.filter((f) => f.path.startsWith(tag.name + '/'));
      sections.push(`\n--- Folder: ${tag.name} (${folderFiles.length} files) ---`);
      for (const f of folderFiles.slice(0, 5)) {
        if (f.content) {
          sections.push(`\n--- ${f.path} ---\n${f.content.slice(0, 1500)}`);
        }
      }
    } else if (tag.type === 'codebase') {
      sections.push(`\n--- @Codebase: All Project Files Tree ---`);
      sections.push(flat.map((f) => `- ${f.path} (${f.type})`).join('\n'));
    } else if (tag.type === 'terminal') {
      sections.push(`\n--- @Terminal History (Last Output) ---`);
      const recent = terminalEntries.slice(-15);
      sections.push(recent.map((e) => `[${e.type}] ${e.content}`).join('\n'));
    } else if (tag.type === 'problems') {
      sections.push(`\n--- @Problems: Active Linter & Compiler Diagnostics ---`);
      const diagLines = diagnostics.map(
        (d) => `[${d.severity.toUpperCase()}] ${d.filePath}:${d.line}:${d.column} - ${d.message}`
      );
      const errs = terminalEntries.filter((e) => e.type === 'error').slice(-5).map((e) => e.content);
      const combined = [...diagLines, ...errs];
      sections.push(combined.length > 0 ? combined.join('\n') : 'No errors found.');
    } else if (tag.type === 'git') {
      sections.push(`\n--- @Git Workspace Status ---`);
      sections.push(`Tracked workspace files: ${flat.length}`);
    } else if (tag.type === 'web') {
      sections.push(`\n--- @web: Web Search Requested ---`);
      sections.push(tag.value || tag.name);
    } else if (tag.type === 'browser') {
      sections.push(`\n--- @browser & Computer Use ---`);
      sections.push(`Previewing local application on ${window.location.origin}`);
    }
  }

  return sections.join('\n') + '\n\n';
}

export async function resolveContextTagsAsync(
  tags: ContextTag[],
  files: FileNode[],
  terminalEntries: TerminalEntry[],
  diagnostics: DiagnosticItem[] = [],
  userQuery = ''
): Promise<string> {
  if (tags.length === 0) return '';

  const base = resolveContextTags(
    tags.filter((t) => t.type !== 'web' && t.type !== 'git' && t.type !== 'codebase'),
    files,
    terminalEntries,
    diagnostics
  );

  const flat = flattenFileTree(files);
  const extraSections: string[] = [];

  for (const tag of tags) {
    if (tag.type === 'codebase') {
      try {
        const res = await fetch('/api/codebase/search', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key-gemini': localStorage.getItem('float_byok_gemini') || '',
            'x-api-key-openai': localStorage.getItem('float_byok_openai') || '',
          },
          body: JSON.stringify({
            virtualFiles: flat.map((f) => ({ path: f.path, type: f.type, content: f.content })),
            query: userQuery || tag.value || 'architecture',
            topK: 5,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const chunks = (data.results || [])
            .map((c: any) => `File: ${c.filePath} (L${c.startLine}-${c.endLine}, score ${c.score})\n${c.content}`)
            .join('\n\n');
          extraSections.push(`\n--- @Codebase Semantic Matches (${data.mode}) ---\n${chunks}`);
        }
      } catch {
        extraSections.push(`\n--- @Codebase Files ---\n${flat.map((f) => f.path).join('\n')}`);
      }
    } else if (tag.type === 'web') {
      try {
        const searchQuery = tag.value || userQuery || 'documentation';
        const res = await fetch('/api/context/web', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: searchQuery }),
        });
        if (res.ok) {
          const data = await res.json();
          const formatted = (data.results || [])
            .map((r: any) => `- ${r.title} (${r.url})\n  ${r.snippet}`)
            .join('\n');
          extraSections.push(`\n--- @web Live Search (${data.source}) ---\n${formatted}`);
        }
      } catch {
        // Ignore offline fallback
      }
    } else if (tag.type === 'git') {
      try {
        const [stRes, diffRes] = await Promise.all([fetch('/api/git/status'), fetch('/api/git/diff')]);
        const st = stRes.ok ? await stRes.json() : null;
        const df = diffRes.ok ? await diffRes.json() : null;
        if (st?.isRepo) {
          extraSections.push(
            `\n--- @Git Status (Branch: ${st.branch}) ---\nChanged files: ${(st.files || [])
              .map((f: any) => `${f.indexStatus}${f.worktreeStatus} ${f.path}`)
              .join(', ') || 'clean'}\n${df?.diff ? `\nDiff:\n${df.diff.slice(0, 3000)}` : ''}`
          );
        }
      } catch {
        // Ignore git fallback
      }
    }
  }

  return [base, ...extraSections].filter(Boolean).join('\n') + '\n\n';
}
