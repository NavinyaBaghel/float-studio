import { create } from 'zustand';

export interface ExtensionItem {
  id: string;
  name: string;
  displayName: string;
  publisher: string;
  description: string;
  version: string;
  category: string;
  icon: string;
  isInstalled: boolean;
  isEnabled: boolean;
  rating: number;
  downloads: string;
  keyBenefit: string;
  verifiedPublisher?: boolean;
}

export const RECOMMENDED_EXTENSIONS: ExtensionItem[] = [
  {
    id: 'eamodio.gitlens',
    name: 'gitlens',
    displayName: 'GitLens — Git supercharged',
    publisher: 'GitKraken',
    version: '15.4.1',
    category: 'Source Control',
    icon: 'GitBranch',
    description: 'Supercharge Git inside Cursor. Visualize code authorship with inline Git blame annotations, seamlessly navigate commit history, and compare branches.',
    keyBenefit: 'Inline Git blame annotations, commit history inspection, and branch comparisons alongside AI generated edits.',
    downloads: '38.2M',
    rating: 4.8,
    isInstalled: true,
    isEnabled: true,
    verifiedPublisher: true,
  },
  {
    id: 'github.vscode-pull-request-github',
    name: 'vscode-pull-request-github',
    displayName: 'GitHub Pull Requests and Issues',
    publisher: 'GitHub',
    version: '0.96.0',
    category: 'Collaboration',
    icon: 'GitPullRequest',
    description: 'Review and manage GitHub Pull Requests and Issues directly within Cursor with full code review integration and comments.',
    keyBenefit: 'Review, comment on, and merge GitHub PRs directly inside the editor without context switching.',
    downloads: '14.5M',
    rating: 4.6,
    isInstalled: true,
    isEnabled: true,
    verifiedPublisher: true,
  },
  {
    id: 'bradlc.vscode-tailwindcss',
    name: 'vscode-tailwindcss',
    displayName: 'Tailwind CSS IntelliSense',
    publisher: 'Tailwind Labs',
    version: '0.14.3',
    category: 'Frontend / CSS',
    icon: 'Palette',
    description: 'Intelligent Tailwind CSS tooling for Cursor, offering autocomplete, syntax highlighting, hover previews, and linting.',
    keyBenefit: 'Utility class autocomplete, hover CSS previews, and linting for Tailwind-based UI projects.',
    downloads: '19.8M',
    rating: 4.9,
    isInstalled: true,
    isEnabled: true,
    verifiedPublisher: true,
  },
  {
    id: 'christian-kohler.path-intellisense',
    name: 'path-intellisense',
    displayName: 'Path IntelliSense',
    publisher: 'Christian Kohler',
    version: '2.9.0',
    category: 'Productivity',
    icon: 'FolderTree',
    description: 'Cursor extension that autocompletes filenames and relative paths in import statements and references.',
    keyBenefit: 'Instant filename and relative path autocompletion across imports and asset references.',
    downloads: '12.1M',
    rating: 4.7,
    isInstalled: true,
    isEnabled: true,
    verifiedPublisher: true,
  },
  {
    id: 'christian-kohler.npm-intellisense',
    name: 'npm-intellisense',
    displayName: 'npm IntelliSense',
    publisher: 'Christian Kohler',
    version: '1.4.5',
    category: 'JavaScript / Node',
    icon: 'Package',
    description: 'Autocompletes installed npm modules in import and require statements with zero configuration.',
    keyBenefit: 'Autocompletes installed npm module names in import and require statements.',
    downloads: '8.4M',
    rating: 4.6,
    isInstalled: true,
    isEnabled: true,
    verifiedPublisher: true,
  },
  {
    id: 'naumovs.color-highlight',
    name: 'color-highlight',
    displayName: 'Color Highlight & Color Info',
    publisher: 'Sergii Naumov',
    version: '2.8.0',
    category: 'UI / Styling',
    icon: 'Pipette',
    description: 'Styles and highlights web colors found in your document, providing instant inline color swatches and RGB/Hex/HSL conversions.',
    keyBenefit: 'Renders visual color swatches and format conversions inline for hex, RGB, and HSL values.',
    downloads: '6.7M',
    rating: 4.7,
    isInstalled: true,
    isEnabled: true,
    verifiedPublisher: true,
  },
  {
    id: 'aaron-bond.better-comments',
    name: 'better-comments',
    displayName: 'Better Comments',
    publisher: 'Aaron Bond',
    version: '3.0.2',
    category: 'Readability',
    icon: 'MessageSquareText',
    description: 'Create human-friendly comments in your code: categorize annotations into Alerts (!), Queries (?), TODOs, and Highlights (*).',
    keyBenefit: 'Categorizes code annotations into color-coded alerts, TODOs, queries, and highlights.',
    downloads: '9.3M',
    rating: 4.8,
    isInstalled: true,
    isEnabled: true,
    verifiedPublisher: true,
  },
  {
    id: 'alefragnani.bookmarks',
    name: 'bookmarks',
    displayName: 'Bookmarks',
    publisher: 'Alessandro Fragnani',
    version: '13.5.0',
    category: 'Navigation',
    icon: 'Bookmark',
    description: 'Mark lines and jump between bookmarks seamlessly across large multi-file codebases with keyboard shortcuts.',
    keyBenefit: 'Marks and jumps between key lines across large codebases quickly.',
    downloads: '5.6M',
    rating: 4.7,
    isInstalled: true,
    isEnabled: true,
    verifiedPublisher: true,
  },
  {
    id: 'yzhang.markdown-all-in-one',
    name: 'markdown-all-in-one',
    displayName: 'Markdown All in One',
    publisher: 'Yu Zhang',
    version: '3.6.2',
    category: 'Documentation',
    icon: 'FileText',
    description: 'All you need for Markdown (keyboard shortcuts, table of contents, auto-preview, AGENTS.md formatting, and math).',
    keyBenefit: 'Keyboard shortcuts, live preview, and table-of-contents generation for READMEs and AGENTS.md files.',
    downloads: '10.9M',
    rating: 4.8,
    isInstalled: true,
    isEnabled: true,
    verifiedPublisher: true,
  },
  {
    id: 'mechatroner.rainbow-csv',
    name: 'rainbow-csv',
    displayName: 'Rainbow CSV',
    publisher: 'mechatroner',
    version: '3.15.0',
    category: 'Data',
    icon: 'Table',
    description: 'Highlight CSV and TSV files in different colors, run SQL-like queries, and inspect tabular data structures.',
    keyBenefit: 'Color-codes columns and provides SQL-like querying for CSV and TSV datasets.',
    downloads: '7.1M',
    rating: 4.9,
    isInstalled: true,
    isEnabled: true,
    verifiedPublisher: true,
  },
  {
    id: 'tldraw-org.tldraw-vscode',
    name: 'tldraw-vscode',
    displayName: 'tldraw Diagramming & Whiteboard',
    publisher: 'tldraw',
    version: '2.0.4',
    category: 'Diagramming',
    icon: 'PenTool',
    description: 'Embeds an interactive infinite canvas whiteboard inside Cursor for architecture sketches, system diagrams, and UI wireframes.',
    keyBenefit: 'Embeds an interactive infinite whiteboard inside Cursor for architecture sketches and wireframes.',
    downloads: '3.4M',
    rating: 4.9,
    isInstalled: true,
    isEnabled: true,
    verifiedPublisher: true,
  },
];

interface ExtensionsState {
  extensions: ExtensionItem[];
  searchQuery: string;
  selectedCategory: string;
  selectedExtension: ExtensionItem | null;
  activeView: 'recommended' | 'installed' | 'code-oss';
  
  // Custom interactive tools state
  activeWhiteboardOpen: boolean;
  activeMarkdownPreviewOpen: boolean;
  activeCsvViewerOpen: boolean;
  bookmarks: Array<{ fileId: string; filePath: string; line: number; label: string }>;

  setSearchQuery: (query: string) => void;
  setSelectedCategory: (category: string) => void;
  setSelectedExtension: (ext: ExtensionItem | null) => void;
  setActiveView: (view: 'recommended' | 'installed' | 'code-oss') => void;
  installExtension: (id: string) => void;
  uninstallExtension: (id: string) => void;
  toggleEnableExtension: (id: string) => void;
  
  // Interactive tools actions
  toggleWhiteboard: () => void;
  toggleMarkdownPreview: () => void;
  toggleCsvViewer: () => void;
  addBookmark: (fileId: string, filePath: string, line: number, label: string) => void;
  removeBookmark: (fileId: string, line: number) => void;
}

export const useExtensionsStore = create<ExtensionsState>((set, get) => ({
  extensions: RECOMMENDED_EXTENSIONS,
  searchQuery: '',
  selectedCategory: 'All',
  selectedExtension: null,
  activeView: 'installed',

  activeWhiteboardOpen: false,
  activeMarkdownPreviewOpen: false,
  activeCsvViewerOpen: false,
  bookmarks: [
    { fileId: 'app-tsx', filePath: 'src/App.tsx', line: 1, label: 'Component Root' },
    { fileId: 'app-tsx', filePath: 'src/App.tsx', line: 12, label: 'State Handler' },
  ],

  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSelectedCategory: (selectedCategory) => set({ selectedCategory }),
  setSelectedExtension: (selectedExtension) => set({ selectedExtension }),
  setActiveView: (activeView) => set({ activeView }),

  installExtension: (id) =>
    set((state) => ({
      extensions: state.extensions.map((e) =>
        e.id === id ? { ...e, isInstalled: true, isEnabled: true } : e
      ),
    })),

  uninstallExtension: (id) =>
    set((state) => ({
      extensions: state.extensions.map((e) =>
        e.id === id ? { ...e, isInstalled: false, isEnabled: false } : e
      ),
    })),

  toggleEnableExtension: (id) =>
    set((state) => ({
      extensions: state.extensions.map((e) =>
        e.id === id ? { ...e, isEnabled: !e.isEnabled } : e
      ),
    })),

  toggleWhiteboard: () =>
    set((state) => ({ activeWhiteboardOpen: !state.activeWhiteboardOpen })),

  toggleMarkdownPreview: () =>
    set((state) => ({ activeMarkdownPreviewOpen: !state.activeMarkdownPreviewOpen })),

  toggleCsvViewer: () =>
    set((state) => ({ activeCsvViewerOpen: !state.activeCsvViewerOpen })),

  addBookmark: (fileId, filePath, line, label) =>
    set((state) => ({
      bookmarks: [...state.bookmarks.filter((b) => !(b.fileId === fileId && b.line === line)), { fileId, filePath, line, label }],
    })),

  removeBookmark: (fileId, line) =>
    set((state) => ({
      bookmarks: state.bookmarks.filter((b) => !(b.fileId === fileId && b.line === line)),
    })),
}));
