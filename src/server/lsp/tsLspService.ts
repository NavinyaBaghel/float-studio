import ts from 'typescript';
import fs from 'fs';
import path from 'path';
import { workspaceFs } from '../fs/workspaceFs';
import { DiagnosticItem } from '../../types';

interface VirtualSnapshot {
  version: number;
  content: string;
}

export interface LspQuickInfoResult {
  display: string;
  documentation: string;
  kind: string;
}

export interface LspDefinitionResult {
  filePath: string;
  line: number;
  column: number;
}

const TS_EXT_RE = /\.(ts|tsx|js|jsx|mts|cts)$/i;

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

function normalizeTsPath(p: string): string {
  return toPosix(path.resolve(p));
}

export class TsLspService {
  private cachedRoot = '';
  private languageService: ts.LanguageService | null = null;
  private compilerOptions: ts.CompilerOptions = {};
  private rootFiles = new Set<string>();
  private virtualFiles = new Map<string, VirtualSnapshot>();
  private documentRegistry = ts.createDocumentRegistry();

  private ensureLanguageService(): ts.LanguageService {
    const root = normalizeTsPath(workspaceFs.getRoot());
    if (this.languageService && this.cachedRoot === root) {
      return this.languageService;
    }

    this.cachedRoot = root;
    this.virtualFiles.clear();
    this.rootFiles.clear();

    const tsconfigPath = ts.findConfigFile(root, ts.sys.fileExists, 'tsconfig.json');
    let parsedFiles: string[] = [];
    let parsedOptions: ts.CompilerOptions = {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      jsx: ts.JsxEmit.ReactJSX,
      allowJs: true,
      checkJs: false,
      skipLibCheck: true,
      noEmit: true,
      esModuleInterop: true,
      resolveJsonModule: true,
    };

    if (tsconfigPath) {
      const configFile = ts.readConfigFile(tsconfigPath, ts.sys.readFile);
      if (!configFile.error) {
        const parsed = ts.parseJsonConfigFileContent(
          configFile.config,
          ts.sys,
          path.dirname(tsconfigPath)
        );
        parsedOptions = {
          ...parsedOptions,
          ...parsed.options,
          noEmit: true,
          skipLibCheck: true,
        };
        parsedFiles = parsed.fileNames.map(normalizeTsPath);
      }
    }

    this.compilerOptions = parsedOptions;
    for (const f of parsedFiles) {
      if (!f.includes('/code-oss/') && !f.includes('/.float-worktrees/')) {
        this.rootFiles.add(f);
      }
    }

    const host: ts.LanguageServiceHost = {
      getScriptFileNames: () => {
        const all = new Set(this.rootFiles);
        for (const vf of this.virtualFiles.keys()) {
          all.add(vf);
        }
        return Array.from(all);
      },
      getScriptVersion: (fileName) => {
        const norm = normalizeTsPath(fileName);
        const virt = this.virtualFiles.get(norm);
        if (virt) return String(virt.version);
        try {
          const stat = fs.statSync(fileName);
          return String(Math.floor(stat.mtimeMs));
        } catch {
          return '0';
        }
      },
      getScriptSnapshot: (fileName) => {
        const norm = normalizeTsPath(fileName);
        const virt = this.virtualFiles.get(norm);
        if (virt) {
          return ts.ScriptSnapshot.fromString(virt.content);
        }
        if (!fs.existsSync(fileName)) return undefined;
        try {
          return ts.ScriptSnapshot.fromString(fs.readFileSync(fileName, 'utf-8'));
        } catch {
          return undefined;
        }
      },
      getCurrentDirectory: () => root,
      getCompilationSettings: () => this.compilerOptions,
      getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
      fileExists: (fileName) => {
        const norm = normalizeTsPath(fileName);
        return this.virtualFiles.has(norm) || ts.sys.fileExists(fileName);
      },
      readFile: (fileName) => {
        const norm = normalizeTsPath(fileName);
        const virt = this.virtualFiles.get(norm);
        if (virt) return virt.content;
        return ts.sys.readFile(fileName);
      },
      readDirectory: ts.sys.readDirectory,
      directoryExists: ts.sys.directoryExists,
      getDirectories: ts.sys.getDirectories,
    };

    this.languageService = ts.createLanguageService(host, this.documentRegistry);
    return this.languageService;
  }

  private async resolveTarget(
    relPath: string,
    content?: string
  ): Promise<{ ls: ts.LanguageService; absNorm: string; rel: string } | null> {
    if (!TS_EXT_RE.test(relPath)) return null;
    const ls = this.ensureLanguageService();
    const safe = await workspaceFs.resolveSafePath(relPath, { allowProtected: false });
    const absNorm = normalizeTsPath(safe.abs);
    this.rootFiles.add(absNorm);

    if (typeof content === 'string') {
      const prev = this.virtualFiles.get(absNorm);
      if (!prev || prev.content !== content) {
        this.virtualFiles.set(absNorm, {
          version: (prev?.version ?? 0) + 1,
          content,
        });
      }
    }

    return { ls, absNorm, rel: safe.rel };
  }

  async getDiagnostics(relPath: string, content?: string): Promise<DiagnosticItem[]> {
    const target = await this.resolveTarget(relPath, content);
    if (!target) return [];

    const { ls, absNorm, rel } = target;
    const program = ls.getProgram();
    const sf = program?.getSourceFile(absNorm);
    const rawDiags = [
      ...ls.getSyntacticDiagnostics(absNorm),
      ...ls.getSemanticDiagnostics(absNorm),
    ].slice(0, 40);

    return rawDiags.map((d, idx) => {
      let line = 1;
      let column = 1;
      let endLine = 1;
      let endColumn = 1;

      if (sf && d.start !== undefined) {
        const startLc = sf.getLineAndCharacterOfPosition(d.start);
        line = startLc.line + 1;
        column = startLc.character + 1;
        const endPos = d.start + (d.length || 1);
        const endLc = sf.getLineAndCharacterOfPosition(Math.min(endPos, sf.text.length));
        endLine = endLc.line + 1;
        endColumn = Math.max(column + 1, endLc.character + 1);
      }

      const severity: DiagnosticItem['severity'] =
        d.category === ts.DiagnosticCategory.Error
          ? 'error'
          : d.category === ts.DiagnosticCategory.Warning
          ? 'warning'
          : 'info';

      return {
        id: `ts-${d.code}-${line}-${column}-${idx}`,
        filePath: rel,
        line,
        column,
        endLine,
        endColumn,
        severity,
        message: ts.flattenDiagnosticMessageText(d.messageText, ' '),
        source: `ts(${d.code})`,
      };
    });
  }

  async getQuickInfo(
    relPath: string,
    line: number,
    column: number,
    content?: string
  ): Promise<LspQuickInfoResult | null> {
    const target = await this.resolveTarget(relPath, content);
    if (!target) return null;

    const { ls, absNorm } = target;
    const sf = ls.getProgram()?.getSourceFile(absNorm);
    if (!sf) return null;

    const safeLine = Math.max(0, Math.min(line - 1, sf.getLineStarts().length - 1));
    const lineStart = sf.getLineStarts()[safeLine] ?? 0;
    const lineEnd = sf.getLineStarts()[safeLine + 1] ?? sf.text.length;
    const maxChar = Math.max(0, lineEnd - lineStart);
    const offset = Math.min(sf.text.length, lineStart + Math.max(0, Math.min(column - 1, maxChar)));

    const info = ls.getQuickInfoAtPosition(absNorm, offset);
    if (!info) return null;

    return {
      display: ts.displayPartsToString(info.displayParts),
      documentation: ts.displayPartsToString(info.documentation),
      kind: info.kind,
    };
  }

  async getDefinition(
    relPath: string,
    line: number,
    column: number,
    content?: string
  ): Promise<LspDefinitionResult | null> {
    const target = await this.resolveTarget(relPath, content);
    if (!target) return null;

    const { ls, absNorm } = target;
    const program = ls.getProgram();
    const sf = program?.getSourceFile(absNorm);
    if (!sf || !program) return null;

    const safeLine = Math.max(0, Math.min(line - 1, sf.getLineStarts().length - 1));
    const lineStart = sf.getLineStarts()[safeLine] ?? 0;
    const lineEnd = sf.getLineStarts()[safeLine + 1] ?? sf.text.length;
    const maxChar = Math.max(0, lineEnd - lineStart);
    const offset = Math.min(sf.text.length, lineStart + Math.max(0, Math.min(column - 1, maxChar)));

    const defs = ls.getDefinitionAtPosition(absNorm, offset);
    if (!defs || defs.length === 0) return null;

    const root = normalizeTsPath(workspaceFs.getRoot());
    const preferred =
      defs.find((d) => normalizeTsPath(d.fileName).startsWith(root) && !d.fileName.includes('node_modules')) ||
      defs[0];

    const defNorm = normalizeTsPath(preferred.fileName);
    if (!defNorm.startsWith(root)) return null;

    const targetSf = program.getSourceFile(preferred.fileName);
    let defLine = 1;
    let defCol = 1;
    if (targetSf) {
      const lc = targetSf.getLineAndCharacterOfPosition(preferred.textSpan.start);
      defLine = lc.line + 1;
      defCol = lc.character + 1;
    }

    const relTarget = toPosix(path.relative(root, defNorm));
    return {
      filePath: relTarget,
      line: defLine,
      column: defCol,
    };
  }
}

export const tsLspService = new TsLspService();
