import { FileNode } from '../types';
import { flattenFileTree } from './utils';

export function getProjectRules(files: FileNode[]): string | null {
  const flat = flattenFileTree(files);
  const ruleSnippets: string[] = [];

  // 1. .cursorrules or .floatrules
  const mainRules = flat.find(
    (f) =>
      f.path === '.cursorrules' ||
      f.path === '.floatrules' ||
      f.path.endsWith('/.cursorrules') ||
      f.path.endsWith('/.floatrules')
  );
  if (mainRules && mainRules.content && mainRules.content.trim()) {
    ruleSnippets.push(`[Rule File: .cursorrules]\n${mainRules.content.trim()}`);
  }

  // 2. AGENTS.md (Agent specification and rules)
  const agentsMd = flat.find(
    (f) => f.path === 'AGENTS.md' || f.path.endsWith('/AGENTS.md')
  );
  if (agentsMd && agentsMd.content && agentsMd.content.trim()) {
    ruleSnippets.push(`[Rule File: AGENTS.md]\n${agentsMd.content.trim()}`);
  }

  // 3. .cursor/rules/*.mdc
  const cursorRulesDir = flat.filter((f) => f.path.includes('.cursor/rules/'));
  for (const rule of cursorRulesDir) {
    if (rule.content && rule.content.trim()) {
      ruleSnippets.push(`[Rule File: ${rule.path}]\n${rule.content.trim()}`);
    }
  }

  if (ruleSnippets.length > 0) {
    return ruleSnippets.join('\n\n');
  }
  return null;
}

export function buildSystemInstructionWithRules(
  baseInstruction: string,
  files: FileNode[]
): string {
  const rules = getProjectRules(files);
  if (!rules) return baseInstruction;

  return `${baseInstruction}\n\n[PERSISTENT PROJECT INSTRUCTIONS (.cursor/rules/ & AGENTS.md)]\n${rules}\n[END PERSISTENT INSTRUCTIONS]`;
}
