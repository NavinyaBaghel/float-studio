import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import chokidar, { FSWatcher } from 'chokidar';

export interface DiskFileNode {
  id: string;
  name: string;
  path: string;
  type: 'file' | 'folder';
  content?: string;
  children?: DiskFileNode[];
  isOpen?: boolean;
  size?: number;
}

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.cache',
  '.turbo',
  'coverage',
  'code-oss',
]);

const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.svg', '.woff', '.woff2',
  '.ttf', '.eot', '.mp3', '.mp4', '.webm', '.pdf', '.zip', '.tar', '.gz',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.lockb',
]);

const MAX_INLINE_FILE_BYTES = 128 * 1024; // 128 KB for in-tree text hydration

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

export class WorkspaceFS {
  private root: string;
  private watcher: FSWatcher | null = null;
  private listeners = new Set<(event: string, relPath: string) => void>();

  constructor(initialRoot?: string, options?: { watch?: boolean }) {
    this.root = path.resolve(initialRoot || process.env.FLOAT_WORKSPACE_ROOT || process.cwd());
    try {
      this.root = fsSync.realpathSync(this.root);
    } catch {
      // Keep resolved path if realpath fails
    }
    if (options?.watch !== false && process.env.FLOAT_NO_WATCH !== '1') {
      this.startWatcher();
    }
  }

  async close(): Promise<void> {
    if (this.watcher) {
      await this.watcher.close().catch(() => {});
      this.watcher = null;
    }
  }

  getRoot(): string {
    return this.root;
  }

  getProjectName(): string {
    return path.basename(this.root) || 'Workspace';
  }

  async setRoot(newRoot: string): Promise<string> {
    const resolved = path.resolve(newRoot);
    const stat = await fs.stat(resolved);
    if (!stat.isDirectory()) {
      throw new Error(`Target path is not a directory: ${newRoot}`);
    }
    this.root = await fs.realpath(resolved);
    this.startWatcher();
    return this.root;
  }

  onFsChange(listener: (event: string, relPath: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private startWatcher() {
    if (this.watcher) {
      this.watcher.close().catch(() => {});
      this.watcher = null;
    }

    this.watcher = chokidar.watch(this.root, {
      ignored: (filePath: string) => {
        const rel = path.relative(this.root, filePath);
        if (!rel) return false;
        const parts = toPosix(rel).split('/');
        return parts.some((part) => IGNORED_DIRS.has(part));
      },
      ignoreInitial: true,
      persistent: true,
      depth: 8,
    });

    const emit = (event: string, fullPath: string) => {
      const rel = toPosix(path.relative(this.root, fullPath));
      if (!rel || rel.startsWith('..')) return;
      for (const listener of this.listeners) {
        try {
          listener(event, rel);
        } catch {
          // Ignore listener failure
        }
      }
    };

    this.watcher
      .on('add', (p) => emit('add', p))
      .on('change', (p) => emit('change', p))
      .on('unlink', (p) => emit('unlink', p))
      .on('addDir', (p) => emit('addDir', p))
      .on('unlinkDir', (p) => emit('unlinkDir', p));
  }

  /**
   * Resolves a user-supplied relative path strictly within workspace root.
   * Rejects ../ traversal, encoded %2e%2e sequences, null bytes, and symlink escapes.
   */
  async resolveSafePath(rawPath: string, options?: { allowProtected?: boolean }): Promise<{ abs: string; rel: string }> {
    if (!rawPath || typeof rawPath !== 'string') {
      throw new Error('Invalid empty path');
    }
    if (rawPath.includes('\0')) {
      throw new Error('Invalid null byte in path');
    }

    let decoded = rawPath;
    try {
      decoded = decodeURIComponent(rawPath);
    } catch {
      // Keep rawPath if malformed URI encoding, still checked below
    }

    const rawSegments = rawPath.split(/[/\\]/);
    const decodedSegments = decoded.split(/[/\\]/);
    if (
      rawSegments.some((s) => s === '..' || s.toLowerCase() === '%2e%2e') ||
      decodedSegments.some((s) => s === '..') ||
      rawPath.toLowerCase().includes('%2e%2e')
    ) {
      throw new Error(`Path traversal rejected: ${rawPath}`);
    }

    const stripped = decoded.replace(/^[/\\]+/, '');
    if (path.isAbsolute(decoded) && !toPosix(path.resolve(decoded)).startsWith(toPosix(this.root))) {
      throw new Error(`Absolute path outside workspace root rejected: ${rawPath}`);
    }

    const abs = path.resolve(this.root, stripped);
    const rel = toPosix(path.relative(this.root, abs));

    if (!rel || rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
      if (abs !== this.root) {
        throw new Error(`Path escapes workspace root: ${rawPath}`);
      }
    }

    const parts = rel.split('/').filter(Boolean);
    if (!options?.allowProtected) {
      if (parts.some((p) => p === '.git' || p === 'node_modules' || p === '.env' || p.startsWith('.env.'))) {
        throw new Error(`Access to protected path "${rel}" is restricted`);
      }
    }

    // Verify canonical realpath on existing targets or nearest existing ancestor
    let probe = abs;
    while (probe && probe !== path.dirname(probe)) {
      if (fsSync.existsSync(probe)) {
        const realProbe = await fs.realpath(probe);
        const relReal = path.relative(this.root, realProbe);
        if (relReal.startsWith('..') || path.isAbsolute(relReal)) {
          throw new Error(`Symlink escape outside workspace root rejected: ${rawPath}`);
        }
        break;
      }
      probe = path.dirname(probe);
    }

    return { abs, rel };
  }

  async buildFileTree(includeContent = true): Promise<DiskFileNode[]> {
    let counter = 0;
    const MAX_ENTRIES = 1500;

    const walk = async (dirAbs: string, relPrefix: string, depth: number): Promise<DiskFileNode[]> => {
      if (depth > 8 || counter >= MAX_ENTRIES) return [];

      let dirents;
      try {
        dirents = await fs.readdir(dirAbs, { withFileTypes: true });
      } catch {
        return [];
      }

      // Folders first, then files alphabetically
      dirents.sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

      const nodes: DiskFileNode[] = [];
      for (const entry of dirents) {
        if (counter >= MAX_ENTRIES) break;
        if (IGNORED_DIRS.has(entry.name)) continue;

        const entryRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        const entryAbs = path.join(dirAbs, entry.name);
        counter++;

        if (entry.isDirectory()) {
          const children = await walk(entryAbs, entryRel, depth + 1);
          nodes.push({
            id: entryRel,
            name: entry.name,
            path: entryRel,
            type: 'folder',
            isOpen: depth === 0 && (entry.name === 'src' || entry.name === 'docs' || entry.name === 'data'),
            children,
          });
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          let content: string | undefined;
          let size = 0;
          try {
            const stat = await fs.stat(entryAbs);
            size = stat.size;
            if (includeContent && !BINARY_EXTS.has(ext) && size <= MAX_INLINE_FILE_BYTES) {
              content = await fs.readFile(entryAbs, 'utf-8');
            }
          } catch {
            // Skip unreadable file contents
          }

          nodes.push({
            id: entryRel,
            name: entry.name,
            path: entryRel,
            type: 'file',
            content,
            size,
          });
        }
      }

      return nodes;
    };

    return walk(this.root, '', 0);
  }

  async readFile(relPath: string): Promise<{ path: string; content: string }> {
    const { abs, rel } = await this.resolveSafePath(relPath, { allowProtected: false });
    const content = await fs.readFile(abs, 'utf-8');
    return { path: rel, content };
  }

  async writeFile(relPath: string, content: string): Promise<{ path: string }> {
    const { abs, rel } = await this.resolveSafePath(relPath, { allowProtected: false });
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, content, 'utf-8');
    return { path: rel };
  }

  async createEntry(relPath: string, type: 'file' | 'folder', content = ''): Promise<{ path: string }> {
    const { abs, rel } = await this.resolveSafePath(relPath, { allowProtected: false });
    if (type === 'folder') {
      await fs.mkdir(abs, { recursive: true });
    } else {
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, content, 'utf-8');
    }
    return { path: rel };
  }

  async deleteEntry(relPath: string): Promise<{ path: string }> {
    const { abs, rel } = await this.resolveSafePath(relPath, { allowProtected: false });
    await fs.rm(abs, { recursive: true, force: true });
    return { path: rel };
  }

  async renameEntry(oldRelPath: string, newRelPath: string): Promise<{ oldPath: string; newPath: string }> {
    const src = await this.resolveSafePath(oldRelPath, { allowProtected: false });
    const dst = await this.resolveSafePath(newRelPath, { allowProtected: false });
    await fs.mkdir(path.dirname(dst.abs), { recursive: true });
    await fs.rename(src.abs, dst.abs);
    return { oldPath: src.rel, newPath: dst.rel };
  }
}

export const workspaceFs = new WorkspaceFS();
