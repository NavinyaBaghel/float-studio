import React from 'react';
import { useIDEStore } from '../../store';
import { AuthModal } from '../auth/AuthModal';
import { useState } from 'react';
import { ArrowRight, Download, ChevronRight, X } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { FloatCubeLogo, FloatLogoMark } from '../../components/FloatLogo';

export function LandingPage() {
  const { setProject } = useIDEStore();
  const [showAuthModal, setShowAuthModal] = useState(false);

  const handleStart = async () => {
    const store = useIDEStore.getState();
    if (!store.projectName) {
      try {
        await store.loadLocalWorkspace();
        const updatedFiles = useIDEStore.getState().files;
        const hasGuide = updatedFiles.some((f) => f.id === 'docs' && f.children?.some((c) => c.id === 'docs/CURSOR_GUIDE.md'));
        if (hasGuide) {
          useIDEStore.getState().openFile('docs/CURSOR_GUIDE.md');
        } else {
          const firstApp = updatedFiles.find((f) => f.id === 'src')?.children?.find((c) => c.id === 'src/App.tsx');
          if (firstApp) useIDEStore.getState().openFile(firstApp.id);
        }
        return;
      } catch {
        // Fallback to virtual workspace if backend FS endpoint is unavailable
      }
      store.setProject('Float Studio', [
        {
          id: 'src-folder',
          name: 'src',
          type: 'folder',
          children: [
            {
              id: 'app-tsx',
              name: 'App.tsx',
              type: 'file',
              content: `import React, { useState } from 'react';\n\nexport default function App() {\n  const [count, setCount] = useState(0);\n\n  return (\n    <div className="min-h-screen bg-[#0B0D0E] text-white flex flex-col items-center justify-center p-8">\n      <h1 className="text-3xl font-bold text-purple-400 mb-4">Welcome to Float Studio</h1>\n      <p className="text-gray-400 mb-6">Experience next-gen AI coding with Cursor Tab, Cmd+K, and Composer.</p>\n      <button\n        onClick={() => setCount((c) => c + 1)}\n        className="px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg font-medium transition-colors"\n      >\n        Clicked {count} times\n      </button>\n    </div>\n  );\n}\n`,
            },
            {
              id: 'main-ts',
              name: 'main.ts',
              type: 'file',
              content: `console.log("Float Studio initialized with full Cursor capabilities.");\n`,
            },
            {
              id: 'cursorrules',
              name: '.cursorrules',
              type: 'file',
              content: `# Float Studio Project Guidelines\n- Framework: React 19 + TypeScript\n- Style: Tailwind CSS v4\n`,
            },
          ],
        },
        {
          id: 'docs-folder',
          name: 'docs',
          type: 'folder',
          children: [
            {
              id: 'cursor-guide-md',
              name: 'CURSOR_GUIDE.md',
              type: 'file',
              content: `# Cursor AI Code Editor: Features & Extensions Guide\n\nAn overview of Cursor's AI-native editing capabilities, codebase context tools, cloud workflows, and extension ecosystem.\n\nCursor is an AI-native code editor forked from Visual Studio Code. It preserves familiar VS Code shortcuts, settings, and extension compatibility while integrating autonomous AI agents, multi-file editing, and deep semantic codebase understanding directly into the development workflow.\n\n## 1. Core AI & Editor Features\n- Agent & Multi-File Editing: Run autonomous agents capable of creating and editing multiple files simultaneously, executing terminal commands, searching the web via @web, and structuring complex tasks using Plan mode.\n- Tab Autocomplete & Inline Edit: Receive multi-line predictive completions as you type with Tab, targeted refactors with Ctrl+K / Cmd+K, and Composer (Cmd+I).\n- Codebase Context & Rules: Automatic codebase indexing, @-mentions (@browser Computer Use), persistent rules via .cursor/rules/ or AGENTS.md.\n- Cloud & Workflow Integrations: Background cloud agents, BugBot automated PR reviews, and MCP servers (Notion, Slack, Google Workspace, GitHub).\n\n## 2. Recommended Extensions\n- GitLens: Inline Git blame & commit history.\n- GitHub Pull Requests: In-editor PR reviews.\n- Tailwind CSS IntelliSense: Utility autocompletion & hover CSS preview.\n- Path IntelliSense & npm IntelliSense: Instant path & package imports.\n- Color Highlight: Inline color swatches for hex, rgb, and hsl.\n- Better Comments: Color-coded annotations.\n- Bookmarks: Jump between key lines.\n- Markdown All in One: Live preview & TOC generation.\n- Rainbow CSV: Color-coded tabular inspection.\n- tldraw Diagramming: Embedded infinite whiteboard canvas.\n`,
            },
          ],
        },
        {
          id: 'agents-md',
          name: 'AGENTS.md',
          type: 'file',
          content: `# AGENTS.md — Float Autonomous Agent Guidelines\n\nFloat Studio provides full autonomous agent capabilities mirroring Cursor:\n- Plan Mode: Structure architectural refactors and file breakdowns before execution.\n- Multi-File Editing: Edit multiple project files simultaneously.\n- Context Mentions: Use @web for real-time web search and @browser for Computer Use UI testing.\n- Extension Tools: tldraw whiteboard, Rainbow CSV inspector, Markdown All in One live preview.\n- BugBot: Automated pull request reviews and 1-click Composer fixes.\n`,
        },
        {
          id: 'data-folder',
          name: 'data',
          type: 'folder',
          children: [
            {
              id: 'samples-csv',
              name: 'samples.csv',
              type: 'file',
              content: `id,name,role,department,salary,status\n101,Alice Johnson,Lead AI Architect,Engineering,185000,Active\n102,Bob Smith,Senior Frontend Developer,Engineering,142000,Active\n103,Catherine Davis,Product Manager,Product,155000,Active\n104,Daniel Wilson,Security Researcher,Security,168000,Active\n105,Elena Rostova,DevOps Lead,Infrastructure,160000,Active\n106,Franklin Moore,Data Scientist,Analytics,149000,Active\n107,Grace Hopper,Systems Architect,Core Platform,195000,Active\n108,Henry Ford,QA Automation Engineer,QA,125000,Active\n`,
            },
          ],
        },
      ]);
      store.openFile('cursor-guide-md');
    }
    store.startSession();
  };

  return (
    <div className="min-h-screen bg-[#0F0F0B] text-[#EDEDED] font-sans overflow-x-hidden selection:bg-[#EDEDED] selection:text-[#0F0F0B]">
      {/* Navbar */}
      <nav className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-6 py-4 bg-[#0F0F0B]/80 backdrop-blur-md">
        <div className="flex items-center gap-8">
          <div className="flex items-center gap-2 cursor-pointer" onClick={handleStart}>
            <FloatLogoMark size={22} />
            <span className="font-bold text-lg tracking-tight uppercase">Float Studio</span>
          </div>
          <div className="hidden md:flex items-center gap-6 text-sm font-medium text-[#A1A1AA]">
            <a href="#" className="hover:text-white transition-colors">Models</a>
            <a href="#" className="hover:text-white transition-colors">Product</a>
            <a href="#" className="hover:text-white transition-colors">Composer</a>
            <a href="#" className="hover:text-white transition-colors">Cursor Tab</a>
            <a href="#" className="hover:text-white transition-colors">Settings</a>
          </div>
        </div>
        <div className="flex items-center gap-4 text-sm font-medium">
          <button onClick={() => setShowAuthModal(true)} className="text-[#A1A1AA] hover:text-white transition-colors hidden sm:block">Sign in</button>
          <button 
            onClick={handleStart}
            className="px-4 py-1.5 bg-purple-600 text-white rounded-full hover:bg-purple-500 transition-colors font-semibold shadow-sm"
          >
            Launch Studio
          </button>
        </div>
      </nav>

      {/* Hero Section */}
      <main className="pt-32 pb-20 px-6 max-w-6xl mx-auto flex flex-col items-start text-left">
        <div className="w-full flex flex-col-reverse md:flex-row md:items-center md:justify-between gap-8 mb-8">
          <h1 className="text-4xl md:text-5xl font-medium tracking-tight leading-[1.1] max-w-2xl text-white">
            Float Studio is your next-gen AI editor<br className="hidden md:block" />
            with all Cursor capabilities built-in.
          </h1>
          <div className="shrink-0 flex items-center justify-center md:pr-6">
            <FloatCubeLogo size={76} interactive />
          </div>
        </div>
        <div className="flex items-center gap-4 mb-24">
          <button 
            onClick={handleStart}
            className="group px-6 py-3 bg-purple-600 text-white rounded-full hover:bg-purple-500 transition-colors font-medium flex items-center gap-2 shadow-lg"
          >
            Open Studio Workspace <ArrowRight size={16} />
          </button>
          <button 
            onClick={handleStart}
            className="group px-6 py-3 bg-transparent border border-white/20 text-white rounded-full hover:bg-white/5 transition-colors font-medium flex items-center gap-2"
          >
            Try in Browser
          </button>
        </div>

        {/* Mockup */}
        <div className="w-full relative">
          <div className="w-full aspect-[16/9] bg-[#161410] border border-white/10 rounded-xl overflow-hidden shadow-2xl relative z-10">
            {/* Header */}
            <div className="h-10 bg-[#1A1814] border-b border-white/5 flex items-center justify-center px-4 relative shrink-0">
              <div className="absolute left-4 flex gap-1.5">
                <div className="w-3 h-3 rounded-full bg-[#FF5F56]" />
                <div className="w-3 h-3 rounded-full bg-[#FFBD2E]" />
                <div className="w-3 h-3 rounded-full bg-[#27C93F]" />
              </div>
              <div className="text-xs text-[#8B949E]">Float Desktop</div>
            </div>
            {/* Split Pane */}
            <div className="flex h-[calc(100%-40px)]">
              {/* Sidebar */}
              <div className="w-64 border-r border-white/5 bg-[#12100C] p-4 flex flex-col gap-4">
                 <div className="text-[10px] text-[#A1A1AA] font-bold uppercase tracking-wider">IN PROGRESS 1</div>
                 <div className="flex items-start gap-2">
                   <div className="text-[#A1A1AA] mt-0.5 animate-spin">⚙️</div>
                   <div>
                     <div className="text-sm font-medium text-white">Plan Mission Control</div>
                     <div className="text-xs text-[#A1A1AA]">Generating plan</div>
                   </div>
                 </div>
                 <div className="text-[10px] text-[#A1A1AA] font-bold uppercase tracking-wider mt-4">READY FOR REVIEW 4</div>
                 <div className="flex items-start gap-2 opacity-60">
                   <div className="text-green-500 mt-0.5">✓</div>
                   <div className="flex-1">
                     <div className="flex justify-between items-center text-sm font-medium text-white">
                        <span>Build Landing Page</span>
                        <span className="text-xs font-normal">now</span>
                     </div>
                     <div className="text-xs text-[#A1A1AA]">Done. Fonts preload in the head...</div>
                   </div>
                 </div>
              </div>
              {/* Chat / Editor */}
              <div className="flex-1 flex bg-[#161410]">
                 <div className="w-1/2 p-6 flex flex-col gap-4 border-r border-white/5 relative overflow-hidden">
                    <div className="text-sm font-medium text-white">Build Landing Page</div>
                    <div className="p-3 bg-[#1E1C18] border border-white/10 rounded-lg text-sm text-[#A1A1AA]">
                      make a landing page based on attached docs explaining what we do
                    </div>
                    <div className="text-xs text-[#A1A1AA] flex flex-col gap-1">
                      <div><span className="text-white">Read</span> about-acme.md</div>
                      <div><span className="text-white">Read</span> brand-guidelines.pdf</div>
                      <div>Thought 6s</div>
                    </div>
                    <div className="text-sm text-white">
                      I'll create a minimal, serif-based landing page that matches your brand voice.
                    </div>
                    <div className="flex flex-col gap-2 mt-2">
                      <div className="px-3 py-2 bg-[#1E1C18] border border-white/10 rounded-lg text-sm flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-[#A1A1AA]">📄</span> app/page.tsx
                        </div>
                        <span className="text-green-500 text-xs">+52 -0</span>
                      </div>
                      <div className="px-3 py-2 bg-[#1E1C18] border border-white/10 rounded-lg text-sm flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-[#A1A1AA]">📄</span> app/globals.css
                        </div>
                        <span className="text-green-500 text-xs">+18 -0</span>
                      </div>
                    </div>
                 </div>
                 {/* Code View */}
                 <div className="w-1/2 bg-[#161410] p-6 text-sm font-serif text-[#D4D4D4]">
                    <div className="flex items-center gap-4 text-[#A1A1AA] mb-6 text-xs font-sans">
                      <span>←</span><span>→</span><span>↻</span>
                      <span className="flex-1 text-center font-mono bg-[#1E1C18] py-1 rounded">http://localhost:3000</span>
                      <span>◫</span>
                    </div>
                    <h2 className="text-2xl text-white mb-4 italic">Acme Labs</h2>
                    <p className="mb-4 text-[#A1A1AA] text-base leading-relaxed">
                      Software creation is changing. We are a group of researchers, engineers, and technologists inventing at the edge of what's useful and possible.
                    </p>
                    <p className="text-[#A1A1AA] text-base mb-6">
                      We have much to learn, try, and build.
                    </p>
                    <button className="px-4 py-2 bg-white/10 text-white rounded">See projects</button>
                 </div>
              </div>
            </div>
          </div>
          {/* Faded Background Element */}
          <div className="absolute -bottom-20 -left-10 -right-10 h-64 bg-gradient-to-b from-transparent to-[#0F0F0B] z-20 pointer-events-none" />
        </div>
      </main>

      {/* Trusted By */}
      <section className="py-20 flex flex-col items-center">
        <p className="text-[#A1A1AA] mb-10 text-sm font-medium">Trusted every day by teams that build world-class software</p>
        <div className="flex flex-wrap justify-center gap-4 px-6 max-w-6xl mx-auto">
          {['stripe', 'OpenAI', 'Linear', 'DATADOG', 'NVIDIA', 'Figma', 'ramp', 'Adobe'].map((company) => (
            <div key={company} className="w-32 h-16 bg-[#161410] border border-white/5 rounded-lg flex items-center justify-center opacity-80 hover:opacity-100 transition-opacity grayscale">
              <span className="font-bold text-lg">{company}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Feature: Agents turn ideas into code */}
      <section className="py-32 max-w-6xl mx-auto px-6 grid md:grid-cols-2 gap-16 items-center">
        <div>
          <h2 className="text-3xl font-medium tracking-tight mb-4">Agents turn ideas into code</h2>
          <p className="text-[#A1A1AA] text-lg mb-8">
            Accelerate development by handing off tasks to Float, while you focus on making decisions.
          </p>
          <a href="#" className="text-[#FF5F56] hover:text-[#FF5F56]/80 font-medium flex items-center gap-2">
            Learn about agentic development <ArrowRight size={16} />
          </a>
        </div>
        <div className="bg-[#161410] rounded-xl border border-white/5 p-4 aspect-[4/3] flex items-center justify-center relative overflow-hidden">
           {/* Abstract Mockup */}
           <div className="absolute inset-4 bg-[#1E1C18] border border-white/10 rounded-lg p-4 flex flex-col gap-4">
             <div className="text-sm font-medium">Plan Mission Control</div>
             <div className="text-sm text-[#A1A1AA]">let's build a mission control interface, similar to the expose-style window manager on macOS</div>
             <div className="mt-4 p-4 bg-[#161410] rounded border border-white/5 flex flex-col gap-3">
               <div className="text-xs font-medium text-[#A1A1AA]">Questions</div>
               <div className="text-sm">How should Mission Control be triggered?</div>
               <div className="flex flex-col gap-2">
                 <div className="flex items-center gap-2 text-sm text-[#A1A1AA]"><span className="w-5 h-5 bg-white/10 rounded flex items-center justify-center text-xs text-white">1</span> Gesture (swipe up with 3 fingers)</div>
                 <div className="flex items-center gap-2 text-sm text-white"><span className="w-5 h-5 bg-[#FF5F56] rounded flex items-center justify-center text-xs">2</span> Keyboard shortcut (e.g. CMD+F3)</div>
                 <div className="flex items-center gap-2 text-sm text-[#A1A1AA]"><span className="w-5 h-5 bg-white/10 rounded flex items-center justify-center text-xs text-white">3</span> Both keyboard and button</div>
               </div>
             </div>
           </div>
        </div>
      </section>

      {/* Feature: Full development lifecycle */}
      <section className="py-24 max-w-6xl mx-auto px-6 border-t border-white/5">
        <h2 className="text-3xl font-medium tracking-tight mb-2">Spans the full development lifecycle</h2>
        <p className="text-[#A1A1AA] text-xl mb-16">Float supports every phase from planning to writing to reviewing code.</p>
        
        <div className="grid md:grid-cols-3 gap-6">
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Plan</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">For complex tasks, Float asks clarifying questions, builds a plan, then executes in the background.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Learn more <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-xl flex-1 p-6 relative overflow-hidden h-64">
               {/* Mini mockup */}
               <div className="absolute inset-x-4 bottom-4 top-4 bg-[#1E1C18] border border-white/10 rounded-lg p-4">
                 <div className="text-xs font-medium text-white mb-2">How should Mission Control be opened?</div>
                 <div className="flex flex-col gap-2">
                   <div className="text-[10px] text-[#A1A1AA] flex items-center gap-1"><span className="bg-white/10 px-1 rounded text-white">1</span> Gesture (swipe up with 3 fingers)</div>
                   <div className="text-[10px] text-[#FF5F56] flex items-center gap-1"><span className="bg-[#FF5F56]/20 px-1 rounded">2</span> Keyboard shortcut (e.g. CMD+F3)</div>
                   <div className="text-[10px] text-[#A1A1AA] flex items-center gap-1"><span className="bg-white/10 px-1 rounded text-white">3</span> Both keyboard and button</div>
                 </div>
               </div>
            </div>
          </div>
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Design</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Visually edit any page by selecting an element to instantly rewrite, resize, or move it.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Learn more <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-xl flex-1 p-6 relative overflow-hidden h-64 font-serif text-[#D4D4D4]">
               <h4 className="text-lg text-white italic mb-2">Acme Labs</h4>
               <p className="text-xs text-[#A1A1AA] mb-2 leading-relaxed">Software creation is changing. We are a group of researchers, engineers, and technologists inventing at the edge of what's useful and possible.</p>
               <div className="text-xs text-[#A1A1AA] mb-4">
                 <span className="bg-blue-500/20 text-blue-400 px-1 text-[10px] uppercase mr-1">JoinTeamLink &lt;a&gt;</span><br/>
                 <span className="border border-blue-500/50 p-0.5">Join our team →</span>
               </div>
               <div className="absolute bottom-4 left-4 right-4 bg-[#1E1C18] border border-white/10 p-2 rounded flex items-center justify-between font-sans">
                 <span className="text-[10px] text-white">Make <span className="bg-white/10 px-1 rounded">JoinTeamLink</span> a button</span>
                 <span className="text-[10px] text-[#A1A1AA]">↑</span>
               </div>
            </div>
          </div>
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Debug</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Float instruments your code and uses real execution data to pinpoint the fix.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Learn more <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-xl flex-1 p-6 relative overflow-hidden h-64">
               <div className="bg-[#1E1C18] border border-white/10 p-3 rounded-lg mb-4 text-xs text-white">
                 Chart tooltips freeze when hovering over data points.
               </div>
               <div className="flex flex-col gap-1 text-[10px] text-[#A1A1AA] mb-4">
                 <div><span className="text-white">Checked</span> server output</div>
                 <div><span className="text-white">Added</span> console logs</div>
                 <div><span className="text-white">Took</span> screenshot</div>
                 <div><span className="text-white">Read</span> ChartRenderer.tsx</div>
                 <div className="text-white mt-1">Found it: stale closure in the hover handler.</div>
               </div>
               <div className="bg-[#1E1C18] border border-white/10 p-2 rounded text-xs flex justify-between items-center text-[#A1A1AA]">
                 <span>📄 Tooltip.tsx</span>
                 <span className="text-green-500">+3 -1</span>
               </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature: Real engineering */}
      <section className="py-24 max-w-6xl mx-auto px-6 border-t border-white/5">
        <h2 className="text-3xl font-medium tracking-tight mb-2">Equipped to do real engineering</h2>
        <p className="text-[#A1A1AA] text-xl mb-16">Float edits files, runs terminal commands, searches the web, and more.</p>
        
        <div className="grid md:grid-cols-3 gap-6">
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Terminal</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Run shell commands directly from Float, from builds to tests to installs. Sandboxed by default.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Learn more <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-xl flex-1 p-6 h-64 font-mono text-[10px]">
               <div className="bg-[#1E1C18] border border-white/10 p-2 rounded mb-2 text-white">build this project</div>
               <div className="text-[#A1A1AA] mb-2 flex flex-col gap-1">
                 <div>Read package.json</div>
                 <div>Ran terminal command</div>
               </div>
               <div className="bg-[#0A0A0A] border border-white/5 p-2 rounded text-[#A1A1AA]">
                 <div className="text-white mb-1">$ npm run build</div>
                 <div>compiling (1047 modules)</div>
                 <div>Collecting page data...</div>
                 <div>Generating static pages (48/48)</div>
                 <div>Finalizing page optimization...</div>
                 <div className="text-green-500">✓ Compiled successfully in 3.8s</div>
               </div>
            </div>
          </div>
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Add context</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Point Float at exactly what matters with @-mentions and image uploads for reference.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Learn more <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-xl flex-1 p-6 h-64 flex items-end">
               <div className="w-full bg-[#1E1C18] border border-white/10 p-3 rounded-lg text-sm text-white flex justify-between items-center shadow-lg">
                 <div>Make <span className="bg-blue-500/20 text-blue-400 px-1 rounded">drawer.tsx</span> use <span className="bg-white/10 px-1 rounded">vaul.emilkowal.ski</span> and match our <span className="bg-purple-500/20 text-purple-400 px-1 rounded">brand</span></div>
                 <div className="w-6 h-6 bg-white text-black rounded-full flex items-center justify-center text-xs font-bold">↑</div>
               </div>
            </div>
          </div>
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Git & checkpoints</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">See how your code has evolved, and roll back to a previous snapshot anytime.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Learn more <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-xl flex-1 p-6 h-64 text-[11px] flex flex-col gap-3">
               <div className="flex justify-between text-[#A1A1AA]"><span>Set up Next.js project</span><span>Jan 8 —</span></div>
               <div className="flex justify-between text-[#A1A1AA]"><span>Add Google OAuth</span><span>Jan 12 —</span></div>
               <div className="flex justify-between text-[#A1A1AA]"><span>Build canvas editor</span><span>Jan 18 —</span></div>
               <div className="flex justify-between text-white bg-white/5 px-2 py-1 rounded -mx-2 items-center">
                 <span className="flex items-center gap-2">Add multiplayer ↶</span>
                 <span>Yesterday —</span>
               </div>
               <div className="flex justify-between text-[#A1A1AA]"><span>Improve performance</span><span>3h ago —</span></div>
               <div className="flex justify-between text-[#A1A1AA]"><span>Add keyboard shortcuts</span><span>1h ago —</span></div>
               <div className="flex justify-between text-[#A1A1AA]"><span>Ship to production</span><span>Now —</span></div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature: Extend */}
      <section className="py-24 max-w-6xl mx-auto px-6 border-t border-white/5">
        <h2 className="text-3xl font-medium tracking-tight mb-2">Extend with tools and knowledge</h2>
        <p className="text-[#A1A1AA] text-xl mb-16">Give Float your existing context, and add custom capabilities.</p>
        
        <div className="grid md:grid-cols-3 gap-6">
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Plugins</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Browse and install community-built plugins to extend Float with new capabilities.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Learn more <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-xl flex-1 p-6 h-64 flex items-center justify-center">
               <div className="w-full bg-[#1E1C18] border border-white/10 rounded-lg p-2 shadow-lg">
                 <div className="text-[#FFBD2E] text-sm mb-2 px-2">/add-plugin|</div>
                 <div className="text-[10px] text-[#A1A1AA] px-2 mb-2 uppercase">Add plugin</div>
                 <div className="flex flex-col">
                   <div className="flex items-center gap-2 px-2 py-1.5 hover:bg-white/5 rounded text-xs text-white"><span className="text-[#E01E5A]">#</span> Slack Messaging Kit</div>
                   <div className="flex items-center gap-2 px-2 py-1.5 hover:bg-white/5 rounded text-xs text-white"><span className="text-[#F24E1E]">❖</span> Figma Visual Editor</div>
                   <div className="flex items-center gap-2 px-2 py-1.5 hover:bg-white/5 rounded text-xs text-white"><span className="text-white">N</span> Notion Workspace Integration</div>
                 </div>
               </div>
            </div>
          </div>
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Skills</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Add domain knowledge to let Float discover and run specialized prompts and code.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Learn more <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#3A3930] border border-white/5 rounded-xl flex-1 p-6 h-64 flex items-center justify-center">
               <div className="w-full bg-[#1E1C18] border border-white/10 rounded-lg p-2 shadow-lg relative">
                 <div className="text-white text-xs mb-3 px-2">let's <span className="bg-[#FFBD2E]/20 text-[#FFBD2E] px-1 rounded">/apply-notion-styleguide</span> and /|</div>
                 <div className="absolute top-10 left-0 right-0 bg-[#2A2824] border border-white/10 rounded-lg p-2 shadow-2xl z-10">
                   <div className="text-[10px] text-[#A1A1AA] px-2 mb-2 uppercase">Skills</div>
                   <div className="flex flex-col gap-2">
                     <div className="px-2 py-1 hover:bg-white/5 rounded">
                       <div className="text-xs text-white">/fix-merge-conflicts</div>
                       <div className="text-[10px] text-[#A1A1AA]">Resolve git conflicts automatically</div>
                     </div>
                     <div className="px-2 py-1 hover:bg-white/5 rounded">
                       <div className="text-xs text-white">/code-review</div>
                       <div className="text-[10px] text-[#A1A1AA]">Analyze code for issues and improvements</div>
                     </div>
                     <div className="px-2 py-1 bg-white/5 rounded">
                       <div className="text-xs text-white">/apply-notion-styleguide</div>
                       <div className="text-[10px] text-[#A1A1AA]">Format code to match team standards</div>
                     </div>
                   </div>
                 </div>
               </div>
            </div>
          </div>
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">MCP</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Connect external tools and data sources like GitHub and Figma directly to Float.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Learn more <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-xl flex-1 p-6 h-64 flex items-center justify-center relative overflow-hidden">
               <div className="w-16 h-16 bg-white rounded flex items-center justify-center relative z-10 shadow-[0_0_50px_rgba(255,255,255,0.1)]">
                 <div className="w-8 h-8 bg-[#161410] transform rotate-45" />
               </div>
               {/* Orbital icons */}
               <div className="absolute inset-0 opacity-20">
                  <div className="absolute top-8 left-1/2 -translate-x-1/2">❖</div>
                  <div className="absolute bottom-8 left-1/2 -translate-x-1/2">▲</div>
                  <div className="absolute left-8 top-1/2 -translate-y-1/2">N</div>
                  <div className="absolute right-8 top-1/2 -translate-y-1/2">🌐</div>
                  <div className="absolute top-1/4 left-1/4">#</div>
                  <div className="absolute bottom-1/4 right-1/4">⚡</div>
               </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature: Everywhere you work */}
      <section className="py-24 max-w-6xl mx-auto px-6 border-t border-white/5">
        <h2 className="text-3xl font-medium tracking-tight mb-2">Everywhere you work</h2>
        <p className="text-[#A1A1AA] text-xl mb-16">One agent across every surface.</p>
        
        <div className="grid md:grid-cols-4 gap-6">
          {/* Desktop */}
          <div className="flex flex-col gap-4">
            <div>
              <h3 className="font-medium text-lg mb-2">Desktop</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Manual to agentic coding, in one familiar editor.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Download <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-t-xl flex-1 pt-6 px-4 h-64 overflow-hidden border-b-0">
               <div className="w-full h-full bg-[#1E1C18] rounded-t-lg border border-white/10 p-4 border-b-0 text-xs text-white">
                 <div className="mb-4 text-[#A1A1AA]">let's add a spotlight-style search</div>
                 <div className="flex flex-col gap-1 text-[#A1A1AA]">
                   <div><span className="text-white">Read</span> App.tsx, Menu.tsx</div>
                   <div><span className="text-white">Searched</span> ⌘K shortcut handlers</div>
                   <div><span className="text-white">Edited</span> Search.tsx</div>
                 </div>
                 <div className="mt-4">Done. Press ⌘K to search files, actions, and...</div>
               </div>
            </div>
          </div>
          {/* CLI */}
          <div className="flex flex-col gap-4">
            <div>
              <h3 className="font-medium text-lg mb-2">CLI</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Run agents in any terminal, script, or editor.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Install <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-t-xl flex-1 pt-6 px-4 h-64 overflow-hidden border-b-0">
               <div className="w-full h-full bg-[#0A0A0A] rounded-t-lg border border-white/10 p-4 border-b-0 font-mono text-[10px] text-[#A1A1AA]">
                 <div className="text-white font-bold mb-2">Float Agent</div>
                 <div className="mb-4">~/float/float-web</div>
                 <div className="text-white font-bold mb-4">Bioinformatics Tools</div>
                 <div className="mb-4 text-white">Add affine gap alignment. We only have linear alignment but I need Gotoh's algorithm for proper handling of indels. Also fix the...</div>
                 <div className="flex items-center gap-2 mb-2"><div className="w-2 h-2 rounded-full bg-white/20" /> Thought 5s</div>
                 <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-white/20" /> Read bio/sequence_alignment.py</div>
               </div>
            </div>
          </div>
          {/* Other Surfaces */}
          <div className="flex flex-col gap-4">
            <div>
              <h3 className="font-medium text-lg mb-2">Other Surfaces</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Start agents from GitHub, Slack, Linear, JetBrains IDEs, and more.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Add to Slack <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-t-xl flex-1 pt-6 px-4 h-64 overflow-hidden border-b-0">
               <div className="w-full h-full bg-[#1E1C18] rounded-t-lg border border-white/10 p-4 border-b-0 flex flex-col gap-4 text-[10px]">
                 <div className="flex gap-2">
                   <div className="w-6 h-6 rounded-full bg-white/20 shrink-0" />
                   <div>
                     <div className="flex gap-2"><span className="text-white font-bold">leerob</span><span className="text-[#A1A1AA]">5m ago</span></div>
                     <div className="text-white">@float can you review this PR?</div>
                   </div>
                 </div>
                 <div className="flex gap-2">
                   <div className="w-6 h-6 rounded bg-white shrink-0 flex items-center justify-center text-[#0A0A0A] font-bold text-[8px]">PY</div>
                   <div className="w-full">
                     <div className="flex gap-2"><span className="text-white font-bold">Float <span className="bg-white/10 px-1 rounded font-normal text-[8px]">bot</span></span><span className="text-[#A1A1AA]">reviewed 3m ago</span></div>
                     <div className="mt-2 bg-[#0A0A0A] p-2 rounded border border-white/5 font-mono text-[8px] text-[#A1A1AA] overflow-hidden whitespace-nowrap">
                       <div className="text-white">src/vs/workbench/composer/...</div>
                       <div className="text-red-400">3292 - {'{selectedMode().k...'}</div>
                       <div className="text-green-400">3293 + {'{composerOpenMode...'}</div>
                     </div>
                   </div>
                 </div>
               </div>
            </div>
          </div>
          {/* Web & Mobile */}
          <div className="flex flex-col gap-4">
            <div>
              <h3 className="font-medium text-lg mb-2">Web & Mobile</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Run cloud agents from your browser or phone.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Open in browser <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-t-xl flex-1 pt-6 px-4 h-64 overflow-hidden border-b-0 flex justify-center">
               <div className="w-[80%] h-full bg-[#1E1C18] rounded-t-3xl border-4 border-black p-4 border-b-0 text-[10px] flex flex-col gap-4">
                 <div className="flex items-center justify-between px-2">
                   <div className="w-4 h-4 bg-white rounded-sm transform rotate-45" />
                   <div className="flex gap-4 font-bold text-white"><span className="border-b-2 border-white pb-1">Agent</span><span className="text-[#A1A1AA]">Dashboard</span></div>
                 </div>
                 <div className="font-bold text-[#A1A1AA] mt-2">Today</div>
                 <div className="flex flex-col gap-3">
                   <div className="flex items-start gap-2">
                     <div className="mt-1 animate-spin text-[#A1A1AA]">⚙️</div>
                     <div>
                       <div className="text-white font-bold">Vercel streaming SDK functionality</div>
                       <div className="text-[#A1A1AA] truncate">Analyzing codebase · dashboard-ui</div>
                     </div>
                   </div>
                   <div className="flex items-start gap-2">
                     <div className="mt-1 animate-spin text-[#A1A1AA]">⚙️</div>
                     <div>
                       <div className="text-white font-bold">Model selector dropdown</div>
                       <div className="text-[#A1A1AA] truncate">Planning next moves · stripe-landing</div>
                     </div>
                   </div>
                 </div>
               </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature: Codebase understanding */}
      <section className="py-24 max-w-6xl mx-auto px-6 border-t border-white/5">
        <h2 className="text-3xl font-medium tracking-tight mb-2">Understands your codebase, no matter the size</h2>
        <p className="text-[#A1A1AA] text-xl mb-16">Float deeply learns your codebase before writing a single line.</p>
        
        <div className="grid md:grid-cols-3 gap-6">
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Multiple models</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Subagents run in parallel to explore your codebase, with each one using the best model for the task.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Learn more <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-xl flex-1 p-4 h-64 overflow-hidden">
               <div className="text-xs text-[#A1A1AA] mb-4 flex items-center justify-between">Started 4 subagents <span>∨</span></div>
               <div className="flex flex-col gap-2">
                 <div className="bg-[#1E1C18] border border-white/10 p-3 rounded-lg flex items-center gap-3">
                   <div className="animate-spin text-[#A1A1AA]">⚙️</div>
                   <div>
                     <div className="text-sm font-medium text-white">Set up model architecture</div>
                     <div className="text-[10px] text-[#A1A1AA]">Editing files • Opus-5</div>
                   </div>
                 </div>
                 <div className="bg-[#1E1C18] border border-white/10 p-3 rounded-lg flex items-center gap-3">
                   <div className="animate-spin text-[#A1A1AA]">⚙️</div>
                   <div>
                     <div className="text-sm font-medium text-white">Mission Control Interface</div>
                     <div className="text-[10px] text-[#A1A1AA]">Building dashboard • Grok 4.6</div>
                   </div>
                 </div>
                 <div className="bg-[#161410] border border-white/5 p-3 rounded-lg flex items-center gap-3 opacity-50">
                   <div className="text-[#A1A1AA]">⚙️</div>
                   <div>
                     <div className="text-sm font-medium text-white">Add evaluation metrics</div>
                   </div>
                 </div>
               </div>
            </div>
          </div>
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Team rules</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Teach Float your preferences, from team conventions to specific architectural decisions.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Learn more <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#3A3930] border border-white/5 rounded-xl flex-1 p-6 h-64 flex justify-center items-end overflow-hidden">
               <div className="w-full h-[90%] bg-[#1E1C18] rounded-t-lg border border-white/10 p-4 border-b-0 font-mono text-[10px] text-[#A1A1AA] flex flex-col gap-2">
                 <div>---</div>
                 <div><span className="text-[#7EE787]">description:</span> Notion-inspired block architecture</div>
                 <div><span className="text-[#7EE787]">globs:</span> components/blocks/**/*.tsx</div>
                 <div>---</div>
                 <div className="mt-2 text-white font-bold"># Notion Block System</div>
                 <div className="mt-2 text-white font-bold">## Patterns</div>
                 <div>- Use `Block` components for all content types</div>
               </div>
            </div>
          </div>
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Fast codebase search</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Designed for large codebases, Float uses Instant Grep to search millions of files in milliseconds.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Learn more <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-xl flex-1 p-6 h-64 flex flex-col justify-center">
               <div className="bg-[#1E1C18] border border-white/10 p-3 rounded-lg text-xs text-white shadow-lg mb-4">
                 How does the payment flow handle failed transactions?
               </div>
               <div className="flex flex-col gap-2 text-[10px] text-[#A1A1AA] px-2">
                 <div><span className="text-white">Searched</span> payment retry logic</div>
                 <div><span className="text-white">Read</span> checkout/PaymentService.ts</div>
                 <div><span className="text-white">Read</span> lib/stripe/webhooks.ts</div>
               </div>
            </div>
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="py-24 max-w-6xl mx-auto px-6 border-t border-white/5">
        <h2 className="text-3xl font-medium tracking-tight mb-12 text-center">The new way to build software.</h2>
        <div className="grid md:grid-cols-3 gap-4">
          {[
            {
              quote: "It was night and day from one batch to another, adoption went from single digits to over 80%. It just spread like wildfire, all the best builders were using Float.",
              name: "Diana Hu",
              role: "General Partner, Y Combinator",
              color: "bg-orange-500"
            },
            {
              quote: "My favorite enterprise AI service is Float. Every one of our engineers, some 40,000, are now assisted by AI and our productivity has gone up incredibly.",
              name: "Jensen Huang",
              role: "President & CEO, NVIDIA",
              color: "bg-green-600"
            },
            {
              quote: "The best LLM applications have an autonomy slider: you control how much independence to give the AI. In Float, you can do Cmd+K for targeted edits, or let it rip with the full autonomy agentic version.",
              name: "Andrej Karpathy",
              role: "CEO, Eureka Labs",
              color: "bg-blue-500"
            },
            {
              quote: "Float quickly grew from hundreds to thousands of extremely enthusiastic Stripe employees. We spend more on R&D and software creation than any other undertaking, and there's significant economic outcomes when making that process more efficient.",
              name: "Patrick Collison",
              role: "Co-Founder & CEO, Stripe",
              color: "bg-purple-500"
            },
            {
              quote: "The most useful AI tool that I currently pay for, hands down, is Float. It's fast, autocompletes when and where you need it to, handles brackets properly, sensible keyboard shortcuts, bring-your-own-model... everything is well put together.",
              name: "shadcn",
              role: "Creator of shadcn/ui",
              color: "bg-zinc-800"
            },
            {
              quote: "It's definitely becoming more fun to be a programmer. We are at the 1% of what's possible, and it's in interactive experiences like Float where models like GPT-5 shine brightest.",
              name: "Greg Brockman",
              role: "President, OpenAI",
              color: "bg-teal-500"
            }
          ].map((t, i) => (
            <div key={i} className="bg-[#161410] border border-white/5 rounded-xl p-6 flex flex-col justify-between hover:bg-[#1E1C18] transition-colors">
              <p className="text-[#EDEDED] text-sm leading-relaxed mb-6">"{t.quote}"</p>
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-full ${t.color} flex items-center justify-center font-bold text-white text-xs`}>
                  {t.name.charAt(0)}
                </div>
                <div>
                  <div className="font-bold text-sm text-white">{t.name}</div>
                  <div className="text-xs text-[#A1A1AA]">{t.role}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Feature: Best Model / Agents / Enterprise */}
      <section className="py-24 max-w-6xl mx-auto px-6 border-t border-white/5">
        <div className="grid md:grid-cols-3 gap-6">
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Use the best model for every task</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Choose between every cutting-edge model from OpenAI, Anthropic, Gemini, SpaceXAI, and Float.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Explore models <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-xl flex-1 p-6 h-[400px] flex items-center justify-center">
               <div className="w-full bg-[#1E1C18] border border-white/10 rounded-lg shadow-2xl overflow-hidden text-sm relative pb-[200px]">
                 <div className="p-3 border-b border-white/10 flex items-center justify-between text-[#A1A1AA]">
                   <div>Ask Float to plan or build anything</div>
                 </div>
                 <div className="p-3 flex items-center justify-between">
                   <div className="flex items-center gap-2 bg-white/5 px-2 py-1 rounded text-white">
                     <span>∞ Agent ∨</span>
                     <span className="text-[#A1A1AA]">Auto ∨</span>
                   </div>
                   <div className="w-6 h-6 bg-white text-black rounded-full flex items-center justify-center font-bold">↑</div>
                 </div>
                 {/* Dropdown popup */}
                 <div className="absolute bottom-16 left-24 right-8 bg-[#2A2824] border border-white/10 rounded-lg shadow-2xl py-2 z-10 flex flex-col text-white">
                   <div className="px-4 py-2 hover:bg-white/5 flex justify-between"><span>Auto <span className="text-[#A1A1AA] text-xs">Suggested</span></span><span>✓</span></div>
                   <div className="px-4 py-2 hover:bg-white/5">Grok 4.6</div>
                   <div className="px-4 py-2 hover:bg-white/5">GPT-5.6 Sol</div>
                   <div className="px-4 py-2 hover:bg-white/5">Fable 5.1 <span className="text-[#FF5F56] text-xs">Max</span></div>
                   <div className="px-4 py-2 hover:bg-white/5">Opus 5</div>
                   <div className="px-4 py-2 hover:bg-white/5">Gemini 3.1 Pro</div>
                   <div className="px-4 py-2 hover:bg-white/5">Composer 2.5</div>
                 </div>
               </div>
            </div>
          </div>
          
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Build with autonomous agents</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Launch fleets of agents that work in parallel on ambitious tasks for hours or days.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Learn about cloud agents <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#3A3930] border border-white/5 rounded-xl flex-1 pt-8 px-8 h-[400px] flex justify-center overflow-hidden border-b-0">
               <div className="w-[85%] h-full bg-[#161410] rounded-t-[3rem] border-8 border-[#1E1C18] p-6 border-b-0 relative">
                  {/* Dynamic Island */}
                  <div className="absolute top-2 left-1/2 -translate-x-1/2 w-1/3 h-5 bg-[#1E1C18] rounded-full" />
                  <div className="mt-8">
                    <h4 className="text-xl font-bold text-white mb-6">All Repos</h4>
                    <div className="text-xs text-[#A1A1AA] font-bold mb-4">Recents</div>
                    <div className="flex flex-col gap-6">
                      <div className="flex gap-3">
                        <div className="text-[#A1A1AA] mt-0.5">❖</div>
                        <div>
                          <div className="text-white font-bold text-sm">Fix sign-in redirect on iOS</div>
                          <div className="text-xs text-[#A1A1AA]">Working • float/mobile</div>
                        </div>
                      </div>
                      <div className="flex gap-3">
                        <div className="text-[#A1A1AA] mt-0.5">❖</div>
                        <div>
                          <div className="text-white font-bold text-sm">Add rate limits to public routes</div>
                          <div className="text-xs text-[#A1A1AA]">Working • float/api</div>
                        </div>
                      </div>
                      <div className="flex gap-3">
                        <div className="text-[#A1A1AA] mt-0.5">❖</div>
                        <div>
                          <div className="text-white font-bold text-sm">Cache repository search results</div>
                          <div className="text-xs text-[#A1A1AA]">Working • float/web</div>
                        </div>
                      </div>
                    </div>
                  </div>
               </div>
            </div>
          </div>

          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium text-lg mb-2">Develop enduring software</h3>
              <p className="text-[#A1A1AA] text-sm mb-4">Trusted by over half of the Fortune 500 to accelerate development, securely and at scale.</p>
              <a href="#" className="text-[#FF5F56] text-sm font-medium flex items-center gap-1">Explore enterprise <ArrowRight size={14} /></a>
            </div>
            <div className="bg-[#161410] border border-white/5 rounded-xl flex-1 p-0 h-[400px] overflow-hidden relative">
               <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1555099962-4199c345e5dd?q=80&w=2070')] bg-cover bg-center opacity-40 mix-blend-luminosity" />
               <div className="absolute inset-0 bg-gradient-to-t from-[#161410] to-transparent" />
            </div>
          </div>
        </div>
      </section>

      {/* Highlights & Changelog */}
      <section className="py-24 max-w-6xl mx-auto px-6 border-t border-white/5">
        <div className="grid md:grid-cols-[1fr_3fr] gap-12 mb-20">
          <div>
            <h3 className="text-xl font-medium text-white">Recent highlights</h3>
          </div>
          <div className="flex flex-col gap-4">
            {[
              { title: "Introducing Grok 4.5", desc: "Our most intelligent model and the first we've built for more than software engineering.", date: "Research · Jul 8, 2026" },
              { title: "Build from anywhere with Float for iOS", desc: "Float is available as a native iOS app on your phone, now in public beta.", date: "Product · Jun 29, 2026" },
              { title: "Direct agents with visual prompts in Design Mode", desc: "Point, draw, or narrate UI changes in the browser while agents edit the code underneath.", date: "Product · Jun 5, 2026" }
            ].map((post, i) => (
              <div key={i} className="bg-[#161410] border border-white/5 rounded-xl p-6 hover:bg-[#1E1C18] transition-colors cursor-pointer">
                <h4 className="text-white font-medium text-lg mb-2">{post.title}</h4>
                <p className="text-[#A1A1AA] text-sm mb-4">{post.desc}</p>
                <div className="text-xs text-[#A1A1AA]">{post.date}</div>
              </div>
            ))}
            <a href="#" className="text-[#FF5F56] font-medium flex items-center gap-1 mt-2">View more posts <ArrowRight size={14} /></a>
          </div>
        </div>

        <div className="flex flex-col">
          <h3 className="text-xl font-medium text-white mb-6">Changelog</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            {[
              { date: "Sep 2, 2026", title: "Self-hosted machines" },
              { date: "Aug 27, 2026", title: "Start from scratch, without a repo" },
              { date: "Aug 19, 2026", title: "Cloud Agents and Float Harness Improvements" },
              { date: "Aug 17, 2026", title: "Origin Code Hosting" }
            ].map((log, i) => (
              <div key={i} className="bg-[#161410] border border-white/5 rounded-xl p-6 hover:bg-[#1E1C18] transition-colors cursor-pointer">
                <div className="text-xs text-[#A1A1AA] mb-2">{log.date}</div>
                <div className="text-white font-medium text-sm">{log.title}</div>
              </div>
            ))}
          </div>
          <a href="#" className="text-[#FF5F56] font-medium flex items-center gap-1">See what's new in Float <ArrowRight size={14} /></a>
        </div>
      </section>

      {/* CTA */}
      <section className="py-40 flex flex-col items-center text-center border-t border-white/5">
        <h2 className="text-5xl md:text-7xl font-medium tracking-tight mb-12 text-white">Try Float now.</h2>
        <button 
          onClick={handleStart}
          className="px-8 py-4 bg-white text-black rounded-full hover:bg-white/90 transition-colors font-medium flex items-center gap-2 text-lg shadow-[0_0_40px_rgba(255,255,255,0.2)]"
        >
          Download for Windows <Download size={20} />
        </button>
      </section>

      {/* Footer */}
      <footer className="py-16 border-t border-white/5 px-6 bg-[#0A0A08]">
        <div className="max-w-6xl mx-auto grid grid-cols-2 md:grid-cols-6 gap-8 text-sm mb-16">
          <div className="flex flex-col gap-4">
            <h4 className="text-white mb-2">Product</h4>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Agents</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Teams</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Enterprise</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Pricing</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Code Review</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">CLI</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Cloud Agents</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Composer</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Marketplace</a>
          </div>
          <div className="flex flex-col gap-4">
            <h4 className="text-white mb-2">Resources</h4>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Download</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Changelog</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Docs</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Learn</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Value Calculator</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Forum</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Help</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Workshops</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Status</a>
          </div>
          <div className="flex flex-col gap-4">
            <h4 className="text-white mb-2">Company</h4>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Careers</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Blog</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Community</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Students</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Brand</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Future</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Anysphere</a>
          </div>
          <div className="flex flex-col gap-4">
            <h4 className="text-white mb-2">Legal</h4>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Terms of Service</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Acceptable Use Policy</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Grok Bot Terms</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Privacy Policy</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Data Use</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">Security</a>
          </div>
          <div className="flex flex-col gap-4">
            <h4 className="text-white mb-2">Connect</h4>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">X</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">LinkedIn</a>
            <a href="#" className="text-[#A1A1AA] hover:text-white transition-colors">YouTube</a>
          </div>
        </div>
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row justify-between items-center text-xs text-[#A1A1AA] gap-4">
          <div>© 2026 Anysphere, Inc. <span className="mx-2">✓</span> SOC 2 | ISO27001 | ISO42001 | AIUC-1 Certified</div>
          <div className="flex items-center gap-6">
             <div className="flex gap-4">
               <button className="hover:text-white transition-colors">💻</button>
               <button className="hover:text-white transition-colors">☀️</button>
               <button className="hover:text-white transition-colors">🌙</button>
             </div>
             <button className="flex items-center gap-1 bg-white/5 px-3 py-1.5 rounded-full hover:bg-white/10 transition-colors">
               🌐 English ∨
             </button>
          </div>
        </div>
      </footer>
      {showAuthModal && <AuthModal onClose={() => setShowAuthModal(false)} />}
    </div>
  );
}
