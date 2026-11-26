import { execFile } from 'child_process';
import { promisify } from 'util';
import { workspaceFs } from '../fs/workspaceFs';

const execFileAsync = promisify(execFile);

export interface GitHubPullSummary {
  number: number;
  title: string;
  state: string;
  author: string;
  headRef: string;
  baseRef: string;
  htmlUrl: string;
  updatedAt: string;
}

export interface GitHubPullFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string;
}

export class GitHubPrService {
  private async resolveRepo(): Promise<{ owner: string; repo: string }> {
    const { stdout } = await execFileAsync('git', ['remote', 'get-url', 'origin'], {
      cwd: workspaceFs.getRoot(),
      windowsHide: true,
    });
    const url = stdout.trim();
    const match = url.match(/github\.com[:/]([^/]+)\/([^/.]+)(?:\.git)?$/i);
    if (!match) {
      throw new Error(`Origin remote "${url}" is not a recognized GitHub repository URL.`);
    }
    return { owner: match[1], repo: match[2] };
  }

  private async requestGitHub(apiPath: string, token?: string, init?: RequestInit): Promise<any> {
    const authToken = token || process.env.GITHUB_TOKEN;
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Float-Studio-IDE',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const res = await fetch(`https://api.github.com${apiPath}`, {
      ...init,
      headers: { ...headers, ...(init?.headers || {}) },
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`GitHub API ${res.status}: ${errText}`);
    }
    return res.json();
  }

  async listPullRequests(token?: string): Promise<{ owner: string; repo: string; pulls: GitHubPullSummary[] }> {
    const { owner, repo } = await this.resolveRepo();
    const data = await this.requestGitHub(`/repos/${owner}/${repo}/pulls?state=open&per_page=15`, token);
    const pulls: GitHubPullSummary[] = (Array.isArray(data) ? data : []).map((pr: any) => ({
      number: pr.number,
      title: pr.title,
      state: pr.state,
      author: pr.user?.login || 'unknown',
      headRef: pr.head?.ref || '',
      baseRef: pr.base?.ref || '',
      htmlUrl: pr.html_url,
      updatedAt: pr.updated_at,
    }));
    return { owner, repo, pulls };
  }

  async getPullRequestFiles(prNumber: number, token?: string): Promise<GitHubPullFile[]> {
    const { owner, repo } = await this.resolveRepo();
    const data = await this.requestGitHub(`/repos/${owner}/${repo}/pulls/${prNumber}/files?per_page=30`, token);
    return (Array.isArray(data) ? data : []).map((f: any) => ({
      filename: f.filename,
      status: f.status,
      additions: f.additions,
      deletions: f.deletions,
      patch: f.patch,
    }));
  }

  async postReview(prNumber: number, body: string, token?: string): Promise<any> {
    const authToken = token || process.env.GITHUB_TOKEN;
    if (!authToken) throw new Error('GITHUB_TOKEN is required to submit PR reviews.');
    const { owner, repo } = await this.resolveRepo();
    return this.requestGitHub(`/repos/${owner}/${repo}/pulls/${prNumber}/reviews`, authToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'COMMENT', body }),
    });
  }

  async mergePullRequest(prNumber: number, token?: string): Promise<any> {
    const authToken = token || process.env.GITHUB_TOKEN;
    if (!authToken) throw new Error('GITHUB_TOKEN is required to merge pull requests.');
    const { owner, repo } = await this.resolveRepo();
    return this.requestGitHub(`/repos/${owner}/${repo}/pulls/${prNumber}/merge`, authToken, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merge_method: 'squash' }),
    });
  }
}

export const githubPrService = new GitHubPrService();
