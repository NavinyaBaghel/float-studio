import { execFile } from 'child_process';
import { promisify } from 'util';
import { workspaceFs } from '../fs/workspaceFs';

const execFileAsync = promisify(execFile);

export interface GitFileStatus {
  path: string;
  indexStatus: string;
  worktreeStatus: string;
  staged: boolean;
  unstaged: boolean;
}

export interface GitStatusResult {
  isRepo: boolean;
  branch: string;
  ahead: number;
  behind: number;
  files: GitFileStatus[];
}

export interface GitBlameLine {
  line: number;
  hash: string;
  author: string;
  relativeTime: string;
  summary: string;
}

export interface GitCommitInfo {
  hash: string;
  author: string;
  relativeTime: string;
  message: string;
}

function formatRelativeTime(unixSeconds: number): string {
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - unixSeconds);
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

export class GitService {
  private async runGit(args: string[]): Promise<{ stdout: string; stderr: string }> {
    const cwd = workspaceFs.getRoot();
    return execFileAsync('git', args, {
      cwd,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
    });
  }

  async getStatus(): Promise<GitStatusResult> {
    try {
      const { stdout } = await this.runGit(['status', '--porcelain=v1', '-b']);
      const lines = stdout.split(/\r?\n/).filter(Boolean);
      let branch = 'main';
      let ahead = 0;
      let behind = 0;
      const files: GitFileStatus[] = [];

      for (const line of lines) {
        if (line.startsWith('## ')) {
          const header = line.slice(3);
          const branchPart = header.split('...')[0];
          branch = branchPart.replace(/^No commits yet on /, '').trim() || 'main';
          const aheadMatch = header.match(/ahead (\d+)/);
          const behindMatch = header.match(/behind (\d+)/);
          if (aheadMatch) ahead = Number(aheadMatch[1]);
          if (behindMatch) behind = Number(behindMatch[1]);
          continue;
        }

        if (line.length < 4) continue;
        const x = line[0];
        const y = line[1];
        let filePath = line.slice(3).trim();
        if (filePath.includes(' -> ')) {
          filePath = filePath.split(' -> ')[1].trim();
        }
        filePath = filePath.replace(/^"|"$/g, '');

        const staged = x !== ' ' && x !== '?';
        const unstaged = y !== ' ';
        files.push({
          path: filePath,
          indexStatus: x,
          worktreeStatus: y,
          staged,
          unstaged,
        });
      }

      return { isRepo: true, branch, ahead, behind, files };
    } catch {
      return { isRepo: false, branch: 'no-git', ahead: 0, behind: 0, files: [] };
    }
  }

  async getDiff(filePath?: string, staged = false): Promise<string> {
    const args = ['diff'];
    if (staged) args.push('--cached');
    if (filePath) {
      const safe = await workspaceFs.resolveSafePath(filePath);
      args.push('--', safe.rel);
    }
    try {
      const { stdout } = await this.runGit(args);
      return stdout;
    } catch {
      return '';
    }
  }

  async stageFiles(paths: string[]): Promise<void> {
    if (paths.length === 0) {
      await this.runGit(['add', '-A']);
      return;
    }
    const safePaths: string[] = [];
    for (const p of paths) {
      const safe = await workspaceFs.resolveSafePath(p);
      safePaths.push(safe.rel);
    }
    await this.runGit(['add', '--', ...safePaths]);
  }

  async unstageFiles(paths: string[]): Promise<void> {
    if (paths.length === 0) {
      await this.runGit(['reset', 'HEAD']);
      return;
    }
    const safePaths: string[] = [];
    for (const p of paths) {
      const safe = await workspaceFs.resolveSafePath(p);
      safePaths.push(safe.rel);
    }
    await this.runGit(['reset', 'HEAD', '--', ...safePaths]);
  }

  async commit(message: string): Promise<{ output: string }> {
    const clean = message.trim();
    if (!clean) throw new Error('Commit message cannot be empty');
    const { stdout, stderr } = await this.runGit(['commit', '-m', clean]);
    return { output: (stdout || stderr).trim() };
  }

  async getBlame(filePath: string): Promise<GitBlameLine[]> {
    try {
      const safe = await workspaceFs.resolveSafePath(filePath);
      const { stdout } = await this.runGit(['blame', '--line-porcelain', '--', safe.rel]);
      const lines = stdout.split(/\r?\n/);
      const result: GitBlameLine[] = [];

      let currentHash = '';
      let currentLine = 0;
      let author = 'Unknown';
      let authorTime = 0;
      let summary = '';
      const commitCache = new Map<string, { author: string; authorTime: number; summary: string }>();

      for (const raw of lines) {
        const headerMatch = raw.match(/^([0-9a-f]{40})\s+\d+\s+(\d+)/);
        if (headerMatch) {
          currentHash = headerMatch[1];
          currentLine = Number(headerMatch[2]);
          const cached = commitCache.get(currentHash);
          if (cached) {
            author = cached.author;
            authorTime = cached.authorTime;
            summary = cached.summary;
          }
          continue;
        }
        if (raw.startsWith('author ')) {
          author = raw.slice(7).trim();
        } else if (raw.startsWith('author-time ')) {
          authorTime = Number(raw.slice(12).trim()) || 0;
        } else if (raw.startsWith('summary ')) {
          summary = raw.slice(8).trim();
        } else if (raw.startsWith('\t')) {
          if (currentHash) {
            commitCache.set(currentHash, { author, authorTime, summary });
            const isUncommitted = /^0+$/.test(currentHash);
            result.push({
              line: currentLine,
              hash: isUncommitted ? 'uncommitted' : currentHash.slice(0, 7),
              author: isUncommitted ? 'You (Uncommitted)' : author,
              relativeTime: isUncommitted ? 'just now' : formatRelativeTime(authorTime),
              summary: isUncommitted ? 'Working tree edit' : summary,
            });
          }
        }
      }

      return result;
    } catch {
      return [];
    }
  }

  async getLog(limit = 15): Promise<GitCommitInfo[]> {
    try {
      const { stdout } = await this.runGit([
        'log',
        '-n',
        String(Math.min(50, Math.max(1, limit))),
        '--pretty=format:%h%x09%an%x09%ar%x09%s',
      ]);
      return stdout
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => {
          const [hash, author, relativeTime, message] = line.split('\t');
          return { hash, author, relativeTime, message };
        });
    } catch {
      return [];
    }
  }
}

export const gitService = new GitService();
