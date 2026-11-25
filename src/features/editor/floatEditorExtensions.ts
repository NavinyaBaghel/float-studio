import { useIDEStore } from '../../store';
import { useExtensionsStore } from '../../store/extensionsStore';
import { flattenFileTree } from '../../lib/utils';
import { DiagnosticItem } from '../../types';

export interface CompletionCandidate {
  label: string;
  insertText: string;
  detail: string;
  kind: 'file' | 'module' | 'tailwind';
  replaceLen: number;
}

export interface GitBlameLine {
  line: number;
  hash: string;
  author: string;
  relativeTime: string;
  summary: string;
}

const TAILWIND_HINTS: Record<string, string> = {
  flex: 'display: flex;',
  'inline-flex': 'display: inline-flex;',
  grid: 'display: grid;',
  hidden: 'display: none;',
  'items-center': 'align-items: center;',
  'justify-between': 'justify-content: space-between;',
  'justify-center': 'justify-content: center;',
  'flex-col': 'flex-direction: column;',
  'gap-1': 'gap: 0.25rem;',
  'gap-2': 'gap: 0.5rem;',
  'gap-3': 'gap: 0.75rem;',
  'gap-4': 'gap: 1rem;',
  'p-2': 'padding: 0.5rem;',
  'p-3': 'padding: 0.75rem;',
  'p-4': 'padding: 1rem;',
  'px-3': 'padding-left: 0.75rem; padding-right: 0.75rem;',
  'py-1.5': 'padding-top: 0.375rem; padding-bottom: 0.375rem;',
  'rounded-lg': 'border-radius: 0.5rem;',
  'rounded-xl': 'border-radius: 0.75rem;',
  'text-xs': 'font-size: 0.75rem;',
  'text-sm': 'font-size: 0.875rem;',
  'font-semibold': 'font-weight: 600;',
  'font-mono': 'font-family: monospace;',
  'text-white': 'color: #ffffff;',
  'bg-purple-600': 'background-color: #9333ea;',
  'border': 'border-width: 1px;',
  'truncate': 'overflow: hidden; text-overflow: ellipsis;',
  'w-full': 'width: 100%;',
  'h-full': 'height: 100%;',
};

export function isExtEnabled(id: string): boolean {
  const ext = useExtensionsStore.getState().extensions.find((e) => e.id === id);
  return Boolean(ext && ext.isInstalled && ext.isEnabled);
}

export function getIntelliSenseSuggestions(lineBeforeCursor: string): CompletionCandidate[] {
  const importMatch = lineBeforeCursor.match(/(?:import\s+.*?\s+from\s+|require\s*\(\s*)(['"])([^'"]*)$/);
  if (importMatch) {
    const typed = importMatch[2];
    const files = useIDEStore.getState().files;
    const flat = flattenFileTree(files);

    if (typed.startsWith('.')) {
      if (!isExtEnabled('christian-kohler.path-intellisense')) return [];
      return flat
        .filter((f) => f.type === 'file')
        .map((f) => {
          const cleaned = './' + f.path.replace(/\.(tsx|ts|jsx|js)$/, '');
          return {
            label: cleaned,
            insertText: cleaned,
            detail: `Path (${f.path})`,
            kind: 'file' as const,
            replaceLen: typed.length,
          };
        })
        .filter((c) => c.label.toLowerCase().includes(typed.toLowerCase()))
        .slice(0, 12);
    }

    if (!isExtEnabled('christian-kohler.npm-intellisense')) return [];
    const pkgFile = flat.find((f) => f.path === 'package.json');
    let pkgNames = ['react', 'react-dom', 'zustand', 'lucide-react', 'express', '@google/genai', 'clsx', 'uuid'];
    if (pkgFile?.content) {
      try {
        const pkg = JSON.parse(pkgFile.content);
        pkgNames = [
          ...Object.keys(pkg.dependencies || {}),
          ...Object.keys(pkg.devDependencies || {}),
        ];
      } catch {
        // Ignore parse error
      }
    }
    return pkgNames
      .filter((n) => !typed || n.toLowerCase().includes(typed.toLowerCase()))
      .slice(0, 12)
      .map((name) => ({
        label: name,
        insertText: name,
        detail: 'npm package',
        kind: 'module' as const,
        replaceLen: typed.length,
      }));
  }

  // Tailwind CSS IntelliSense
  const twMatch = lineBeforeCursor.match(/(?:className|class)\s*=\s*["']([^"']*)$/);
  if (twMatch && isExtEnabled('bradlc.vscode-tailwindcss')) {
    const token = twMatch[1].split(/\s+/).pop() || '';
    return Object.entries(TAILWIND_HINTS)
      .filter(([cls]) => !token || cls.includes(token))
      .slice(0, 12)
      .map(([cls, css]) => ({
        label: cls,
        insertText: cls,
        detail: css,
        kind: 'tailwind' as const,
        replaceLen: token.length,
      }));
  }

  return [];
}

export function getBetterCommentClass(lineText: string): string | null {
  if (!isExtEnabled('aaron-bond.better-comments')) return null;
  const idx = lineText.indexOf('//');
  if (idx === -1) return null;
  const rest = lineText.slice(idx + 2).trimStart();
  if (rest.startsWith('!')) return 'text-red-400 font-semibold';
  if (rest.startsWith('?')) return 'text-blue-400';
  if (rest.startsWith('TODO:') || rest.startsWith('FIXME:')) return 'text-amber-400 font-semibold';
  if (rest.startsWith('*')) return 'text-emerald-400';
  return null;
}

export function extractColorLiterals(lineText: string): string[] {
  if (!isExtEnabled('naumovs.color-highlight')) return [];
  const matches = lineText.match(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b|rgba?\([^)]+\)|hsla?\([^)]+\)/g);
  return matches ? Array.from(new Set(matches)).slice(0, 3) : [];
}

/**
 * Pure-TS lightweight syntax/JSON/bracket diagnostics (zero Monaco worker).
 */
export function computeLightweightDiagnostics(filePath: string, content: string): DiagnosticItem[] {
  const out: DiagnosticItem[] = [];
  if (filePath.endsWith('.json')) {
    try {
      JSON.parse(content);
    } catch (err: any) {
      out.push({
        id: `${filePath}:json:1`,
        filePath,
        line: 1,
        column: 1,
        severity: 'error',
        message: `JSON Syntax Error: ${err?.message || 'Invalid JSON'}`,
        source: 'float-json',
      });
    }
    return out;
  }

  if (/\.(ts|tsx|js|jsx)$/.test(filePath)) {
    let braceBalance = 0;
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      for (const ch of ln) {
        if (ch === '{') braceBalance++;
        else if (ch === '}') braceBalance--;
      }
    }
    if (braceBalance !== 0) {
      out.push({
        id: `${filePath}:brace:${lines.length}`,
        filePath,
        line: lines.length,
        column: 1,
        severity: 'warning',
        message: braceBalance > 0 ? `Unclosed '{' brace (${braceBalance} remaining)` : `Unexpected extra '}' brace`,
        source: 'float-ts',
      });
    }
  }
  return out;
}
