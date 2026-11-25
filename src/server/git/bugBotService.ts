import { gitService } from './gitService';
import { workspaceFs } from '../fs/workspaceFs';
import { ModelRouter } from '../providers/router';

export interface BugBotFinding {
  id: string;
  type: 'security' | 'bug' | 'performance' | 'style';
  file: string;
  line: number;
  message: string;
  recommendation: string;
  source: 'ai' | 'static';
}

export class BugBotService {
  private modelRouter = new ModelRouter();

  async scanWorkspace(options?: { model?: string; targetFiles?: string[] }): Promise<{
    findings: BugBotFinding[];
    scannedScope: string;
  }> {
    const diffUnstaged = await gitService.getDiff(undefined, false);
    const diffStaged = await gitService.getDiff(undefined, true);
    const combinedDiff = [diffStaged, diffUnstaged].filter(Boolean).join('\n').trim();

    let analysisTarget = '';
    let scannedScope = 'git diff';

    if (combinedDiff.length > 0) {
      analysisTarget = combinedDiff.slice(0, 24000);
      scannedScope = 'Live Git Diff (staged + working tree)';
    } else {
      // Fallback: inspect specified files or key source files on disk
      const tree = await workspaceFs.buildFileTree(true);
      const collected: Array<{ path: string; content: string }> = [];
      const walk = (nodes: any[]) => {
        for (const n of nodes) {
          if (n.type === 'file' && n.content && /\.(ts|tsx|js|jsx|py)$/.test(n.path)) {
            if (!options?.targetFiles || options.targetFiles.includes(n.path)) {
              collected.push({ path: n.path, content: n.content });
            }
          }
          if (n.children) walk(n.children);
        }
      };
      walk(tree);
      const topFiles = collected.slice(0, 6);
      analysisTarget = topFiles
        .map((f) => `--- FILE: ${f.path} ---\n${f.content.slice(0, 3500)}`)
        .join('\n\n');
      scannedScope = `${topFiles.length} workspace source files`;
    }

    if (!analysisTarget.trim()) {
      return { findings: [], scannedScope: 'empty workspace' };
    }

    // Attempt LLM-powered review if an API key is configured
    const hasKey =
      (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') ||
      process.env.OPENAI_API_KEY ||
      process.env.ANTHROPIC_API_KEY;

    if (hasKey) {
      try {
        const prompt = `You are BugBot, an automated security, correctness, and performance code reviewer.
Inspect the following code/diff carefully and return ONLY a valid JSON array (no markdown fences) of real issues found.
Each item must match:
{
  "type": "security" | "bug" | "performance" | "style",
  "file": "<relative file path>",
  "line": <integer line number>,
  "message": "<concise specific issue>",
  "recommendation": "<concrete fix>"
}
Return [] if there are no genuine issues. Do not invent non-existent files or lines.

[CODE / DIFF TO INSPECT]
${analysisTarget}`;

        const res = await this.modelRouter.generateContent({
          model: options?.model || 'gemini-3.5-flash',
          messages: [{ role: 'user', parts: [{ text: prompt }] }],
        });

        const cleaned = (res.text || '[]')
          .trim()
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/\s*```$/i, '');

        const parsed = JSON.parse(cleaned);
        if (Array.isArray(parsed)) {
          const findings: BugBotFinding[] = parsed.slice(0, 15).map((item: any, idx: number) => ({
            id: `ai-${Date.now()}-${idx}`,
            type: ['security', 'bug', 'performance', 'style'].includes(item.type) ? item.type : 'bug',
            file: String(item.file || 'unknown'),
            line: Number(item.line) || 1,
            message: String(item.message || 'Issue detected'),
            recommendation: String(item.recommendation || 'Review and refactor.'),
            source: 'ai',
          }));
          return { findings, scannedScope };
        }
      } catch (err) {
        console.warn('BugBot LLM parse/request fallback to static scan:', err);
      }
    }

    // Real deterministic static analyzer fallback on the inspected files/diff
    return {
      findings: this.runStaticPatternScan(analysisTarget),
      scannedScope: `${scannedScope} (Static Scanner)`,
    };
  }

  private runStaticPatternScan(content: string): BugBotFinding[] {
    const findings: BugBotFinding[] = [];
    const lines = content.split('\n');
    let currentFile = 'workspace';

    const rules: Array<{
      regex: RegExp;
      type: BugBotFinding['type'];
      message: string;
      recommendation: string;
    }> = [
      {
        regex: /dangerouslySetInnerHTML|innerHTML\s*=/,
        type: 'security',
        message: 'Potential XSS sink via raw HTML injection.',
        recommendation: 'Sanitize HTML via DOMPurify or use declarative JSX bindings.',
      },
      {
        regex: /\beval\s*\(|new\s+Function\s*\(/,
        type: 'security',
        message: 'Dynamic code execution via eval/Function.',
        recommendation: 'Replace dynamic evaluation with structured parsing or explicit dispatch tables.',
      },
      {
        regex: /TODO:|FIXME:/,
        type: 'style',
        message: 'Unresolved TODO/FIXME marker left in source.',
        recommendation: 'Complete the pending implementation or track in an issue.',
      },
      {
        regex: /catch\s*\([^)]*\)\s*\{\s*\}/,
        type: 'bug',
        message: 'Empty catch block silently swallows errors.',
        recommendation: 'Log the error or propagate failure state cleanly.',
      },
    ];

    let fileLine = 0;
    for (const raw of lines) {
      if (raw.startsWith('--- FILE: ') || raw.startsWith('+++ b/')) {
        currentFile = raw.replace(/^--- FILE:\s*/, '').replace(/\s*---$/, '').replace(/^\+\+\+ b\//, '').trim();
        fileLine = 0;
        continue;
      }
      fileLine++;
      for (const rule of rules) {
        if (rule.regex.test(raw)) {
          findings.push({
            id: `static-${findings.length + 1}`,
            type: rule.type,
            file: currentFile,
            line: fileLine,
            message: rule.message,
            recommendation: rule.recommendation,
            source: 'static',
          });
          if (findings.length >= 12) return findings;
        }
      }
    }

    return findings;
  }
}

export const bugBotService = new BugBotService();
