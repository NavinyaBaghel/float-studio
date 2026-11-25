import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';

export interface CodeOssExtensionInfo {
  id: string;
  name: string;
  displayName: string;
  version: string;
  description: string;
  activationEvents: string[];
  hasMain: boolean;
}

export interface CodeOssSubsystemStatus {
  cloned: boolean;
  repoPath: string;
  version?: string;
  electronVersion?: string;
  subsystems: {
    electronWindowManagement: boolean;
    pieceTreeTextBuffer: boolean;
    accessibilityLayer: boolean;
    localizationNls: boolean;
    nodeExtensionHost: boolean;
    builtInExtensionsCount: number;
  };
  builtInExtensions: CodeOssExtensionInfo[];
}

export class CodeOssService {
  private getRepoRoot(): string {
    return path.join(process.cwd(), 'code-oss');
  }

  async getStatus(): Promise<CodeOssSubsystemStatus> {
    const repoPath = this.getRepoRoot();
    if (!fsSync.existsSync(repoPath)) {
      return {
        cloned: false,
        repoPath,
        subsystems: {
          electronWindowManagement: false,
          pieceTreeTextBuffer: false,
          accessibilityLayer: false,
          localizationNls: false,
          nodeExtensionHost: false,
          builtInExtensionsCount: 0,
        },
        builtInExtensions: [],
      };
    }

    let version: string | undefined;
    let electronVersion: string | undefined;
    try {
      const pkg = JSON.parse(await fs.readFile(path.join(repoPath, 'package.json'), 'utf-8'));
      version = pkg.version;
      electronVersion = pkg.devDependencies?.electron || pkg.dependencies?.electron;
    } catch {
      // Ignore if still cloning
    }

    const electronWindowManagement = fsSync.existsSync(
      path.join(repoPath, 'src', 'vs', 'platform', 'windows', 'electron-main')
    );
    const pieceTreeTextBuffer = fsSync.existsSync(
      path.join(repoPath, 'src', 'vs', 'editor', 'common', 'model', 'pieceTreeTextBuffer')
    );
    const accessibilityLayer = fsSync.existsSync(
      path.join(repoPath, 'src', 'vs', 'platform', 'accessibility')
    );
    const localizationNls = fsSync.existsSync(
      path.join(repoPath, 'src', 'vs', 'nls.ts')
    );
    const nodeExtensionHost = fsSync.existsSync(
      path.join(repoPath, 'src', 'vs', 'workbench', 'api', 'node', 'extensionHostProcess.ts')
    );

    const builtInExtensions = await this.listBuiltInExtensions();

    return {
      cloned: true,
      repoPath,
      version,
      electronVersion,
      subsystems: {
        electronWindowManagement,
        pieceTreeTextBuffer,
        accessibilityLayer,
        localizationNls,
        nodeExtensionHost,
        builtInExtensionsCount: builtInExtensions.length,
      },
      builtInExtensions,
    };
  }

  async listBuiltInExtensions(): Promise<CodeOssExtensionInfo[]> {
    const extDir = path.join(this.getRepoRoot(), 'extensions');
    if (!fsSync.existsSync(extDir)) return [];

    let dirents;
    try {
      dirents = await fs.readdir(extDir, { withFileTypes: true });
    } catch {
      return [];
    }

    const items: CodeOssExtensionInfo[] = [];
    for (const d of dirents) {
      if (!d.isDirectory()) continue;
      const pkgPath = path.join(extDir, d.name, 'package.json');
      if (!fsSync.existsSync(pkgPath)) continue;
      try {
        const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf-8'));
        items.push({
          id: `${pkg.publisher || 'vscode'}.${pkg.name || d.name}`,
          name: pkg.name || d.name,
          displayName: (pkg.displayName && !String(pkg.displayName).startsWith('%'))
            ? pkg.displayName
            : d.name,
          version: pkg.version || '1.0.0',
          description: (pkg.description && !String(pkg.description).startsWith('%'))
            ? pkg.description
            : `Code - OSS built-in extension (${d.name})`,
          activationEvents: Array.isArray(pkg.activationEvents) ? pkg.activationEvents : [],
          hasMain: Boolean(pkg.main || pkg.browser),
        });
      } catch {
        // Skip malformed extension manifest
      }
    }

    return items.sort((a, b) => a.name.localeCompare(b.name));
  }
}

export const codeOssService = new CodeOssService();
