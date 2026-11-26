#!/usr/bin/env node
import { parseArgs } from 'node:util';
import path from 'path';
import readline from 'readline/promises';
import { spawn } from 'child_process';
import 'dotenv/config';
import { workspaceFs } from '../server/fs/workspaceFs';
import { runHeadlessAgentLoop, resolveCommandApproval } from '../server/agent/unifiedAgentLoop';
import { bugBotService } from '../server/git/bugBotService';
import { mcpManager } from '../server/mcp/mcpManager';

const HELP_TEXT = `
Float CLI — AI Coding Agent & Development Environment

Usage:
  float [dir]                     Open local workspace in Float IDE server
  float agent "<prompt>" [opts]   Run autonomous multi-file coding agent in terminal
  float bugbot                    Scan working tree / git diff for bugs & security
  float review                    Alias for float bugbot
  float mcp                       List .cursor/mcp.json servers and live MCP tools
  float --help                    Show this help message

Options (float agent):
  --model <id>      Model ID (default: gemini-3.5-flash)
  --apply           Automatically write proposed changes to disk
  --auto-run        Allow terminal commands without interactive confirmation
`;

async function main() {
  const rawArgs = process.argv.slice(2);
  if (rawArgs.includes('--help') || rawArgs.includes('-h')) {
    console.log(HELP_TEXT.trim());
    process.exit(0);
  }

  const cmd = rawArgs[0];

  if (cmd === 'bugbot' || cmd === 'review') {
    console.log(`\n[Float BugBot] Scanning ${workspaceFs.getRoot()}...\n`);
    const { findings, scannedScope } = await bugBotService.scanWorkspace();
    console.log(`Scope: ${scannedScope}`);
    if (findings.length === 0) {
      console.log('✓ 0 issues found.');
      process.exit(0);
    }
    for (const f of findings) {
      console.log(`\n[${f.type.toUpperCase()}] ${f.file}:${f.line}`);
      console.log(`  Issue: ${f.message}`);
      console.log(`  Fix:   ${f.recommendation}`);
    }
    const hasCritical = findings.some((f) => f.type === 'security' || f.type === 'bug');
    process.exit(hasCritical ? 1 : 0);
  }

  if (cmd === 'mcp') {
    const servers = await mcpManager.listServers();
    console.log(`\n[Float MCP] .cursor/mcp.json (${servers.length} configured):\n`);
    for (const s of servers) {
      console.log(`- ${s.name} (${s.id}) [${s.transport}] status=${s.status} tools=${s.tools.length}`);
      if (s.tools.length > 0) {
        console.log(`  Tools: ${s.tools.map((t) => t.name).join(', ')}`);
      }
    }
    process.exit(0);
  }

  if (cmd === 'agent' || cmd === '-p') {
    const { values, positionals } = parseArgs({
      args: rawArgs.slice(1),
      options: {
        model: { type: 'string', default: 'gemini-3.5-flash' },
        apply: { type: 'boolean', default: false },
        'auto-run': { type: 'boolean', default: false },
      },
      allowPositionals: true,
    });

    const prompt = positionals.join(' ').trim();
    if (!prompt) {
      console.error('Error: missing prompt. Example: float agent "Add unit tests for utils.ts"');
      process.exit(1);
    }

    const model = String(values.model || 'gemini-3.5-flash');
    const provider: 'google' | 'openai' | 'anthropic' | 'xai' = model.includes('claude')
      ? 'anthropic'
      : model.includes('gpt')
      ? 'openai'
      : model.includes('grok')
      ? 'xai'
      : 'google';

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

    console.log(`\n[Float Agent] Workspace: ${workspaceFs.getRoot()} (${provider}: ${model})\n`);

    const result = await runHeadlessAgentLoop({
      provider,
      model,
      prompt,
      cwd: workspaceFs.getRoot(),
      autoRunCommands: Boolean(values['auto-run']),
      onEvent: (ev) => {
        console.log(`  • [${ev.type}] ${ev.message || ''}`);
      },
      onApprovalRequired: async ({ approvalId, command }) => {
        const ans = await rl.question(`\n⚠ Run command "$ ${command}"? [y/N] `);
        resolveCommandApproval(approvalId, /^y(es)?$/i.test(ans.trim()));
      },
    });

    console.log(`\n${result.text}\n`);

    if (result.changeSet?.changes?.length) {
      console.log(`Proposed Changes (${result.changeSet.changes.length} files):`);
      for (const ch of result.changeSet.changes) {
        console.log(`  - [${ch.operation}] ${ch.path}`);
      }

      let shouldApply = Boolean(values.apply);
      if (!shouldApply) {
        const ans = await rl.question('\nApply proposed changes to disk? [y/N] ');
        shouldApply = /^y(es)?$/i.test(ans.trim());
      }

      if (shouldApply) {
        for (const ch of result.changeSet.changes) {
          if (ch.operation === 'delete') {
            await workspaceFs.deleteEntry(ch.path);
          } else {
            await workspaceFs.writeFile(ch.path, ch.proposedContent || '');
          }
          console.log(`  ✓ Applied ${ch.path}`);
        }
      }
    }

    rl.close();
    process.exit(0);
  }

  // Default: `float [dir]` or `float open [dir]` -> launch Float Server
  const targetDir = cmd === 'open' ? rawArgs[1] : cmd;
  const resolvedRoot = path.resolve(targetDir || process.cwd());
  console.log(`Starting Float Studio for workspace: ${resolvedRoot}`);
  const baseDir = typeof __dirname !== 'undefined' ? __dirname : path.join(process.cwd(), 'dist');
  const serverPath = path.join(baseDir, 'server.cjs');
  const child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, NODE_ENV: 'production', FLOAT_WORKSPACE_ROOT: resolvedRoot },
    stdio: 'inherit',
  });
  child.on('exit', (code) => process.exit(code ?? 0));
}

main().catch((err) => {
  console.error('Float CLI error:', err?.message || err);
  process.exit(1);
});
