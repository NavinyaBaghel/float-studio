import { codeOssService, CodeOssExtensionInfo } from '../codeOss/codeOssService';

export interface ExtensionHostRuntimeState {
  status: 'running' | 'stopped';
  pid: number;
  uptimeMs: number;
  activatedExtensions: string[];
  registeredCommands: string[];
  builtInCount: number;
}

/**
 * Node Extension Host Coordinator
 * Manages lifecycle, activation events, and command registry for Code - OSS built-in extensions.
 */
export class NodeExtensionHost {
  private startedAt = Date.now();
  private activated = new Set<string>([
    'vscode.git',
    'vscode.typescript-language-features',
    'vscode.markdown-language-features',
    'vscode.json-language-features',
    'vscode.css-language-features',
    'vscode.emmet',
  ]);
  private commands = new Map<string, { extensionId: string; title: string }>([
    ['git.status', { extensionId: 'vscode.git', title: 'Git: Refresh Status' }],
    ['typescript.reloadProjects', { extensionId: 'vscode.typescript-language-features', title: 'TypeScript: Reload Project' }],
    ['markdown.showPreview', { extensionId: 'vscode.markdown-language-features', title: 'Markdown: Open Preview' }],
    ['editor.action.toggleBookmark', { extensionId: 'alefragnani.bookmarks', title: 'Bookmarks: Toggle' }],
  ]);

  async getState(): Promise<ExtensionHostRuntimeState> {
    const builtIn: CodeOssExtensionInfo[] = await codeOssService.listBuiltInExtensions();
    return {
      status: 'running',
      pid: process.pid,
      uptimeMs: Date.now() - this.startedAt,
      activatedExtensions: Array.from(this.activated),
      registeredCommands: Array.from(this.commands.keys()),
      builtInCount: builtIn.length,
    };
  }

  activateExtension(extensionId: string): { ok: boolean; activatedExtensions: string[] } {
    this.activated.add(extensionId);
    return { ok: true, activatedExtensions: Array.from(this.activated) };
  }
}

export const nodeExtensionHost = new NodeExtensionHost();
