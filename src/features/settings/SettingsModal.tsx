import React, { useState, useEffect } from 'react';
import { useIDEStore } from '../../store';
import { useAuthStore } from '../../store/authStore';
import {
  X,
  Sliders,
  FileCode,
  Key,
  User,
  Check,
  Save,
  RotateCcw,
  Sparkles,
  Zap,
} from 'lucide-react';
import { cn, flattenFileTree } from '../../lib/utils';
import { getProjectRules } from '../../lib/cursorRules';
import { v4 as uuidv4 } from 'uuid';

type SettingsTab = 'editor' | 'rules' | 'api-keys' | 'account';

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const { settings, updateSettings, files, addFile, updateFileContent } = useIDEStore();
  const { user, logout } = useAuthStore();
  const [activeTab, setActiveTab] = useState<SettingsTab>('editor');

  // Cursor Rules State
  const [rulesText, setRulesText] = useState('');
  const [rulesSaved, setRulesSaved] = useState(false);

  // BYOK API Keys State
  const [keys, setKeys] = useState({
    gemini: '',
    openai: '',
    anthropic: '',
    xai: '',
    deepseek: '',
    github: '',
    ollamaUrl: '',
  });
  const [keysSaved, setKeysSaved] = useState(false);

  useEffect(() => {
    // Load rules
    const currentRules = getProjectRules(files);
    setRulesText(
      currentRules ||
        `# .cursorrules - Project AI Rules & Best Practices
# These instructions are automatically injected into Cursor Tab, Cmd+K, and Composer.

- Language: TypeScript with strict mode enabled.
- Styling: Tailwind CSS.
- Code style: Functional components, clean naming conventions, modular architecture.
- Security: Never expose secret keys in client-side code.`
    );

    // Load API Keys from localStorage
    setKeys({
      gemini: localStorage.getItem('float_byok_gemini') || '',
      openai: localStorage.getItem('float_byok_openai') || '',
      anthropic: localStorage.getItem('float_byok_anthropic') || '',
      xai: localStorage.getItem('float_byok_xai') || '',
      deepseek: localStorage.getItem('float_byok_deepseek') || '',
      github: localStorage.getItem('float_byok_github') || '',
      ollamaUrl: localStorage.getItem('float_byok_ollama_url') || 'http://localhost:11434',
    });
  }, [files]);

  const handleSaveRules = () => {
    const flat = flattenFileTree(files);
    const existing = flat.find((f) => f.path === '.cursorrules' || f.path.endsWith('/.cursorrules'));

    if (existing) {
      updateFileContent(existing.id, rulesText);
    } else {
      addFile(null, {
        id: uuidv4(),
        name: '.cursorrules',
        type: 'file',
        content: rulesText,
      });
    }

    setRulesSaved(true);
    setTimeout(() => setRulesSaved(false), 2000);
  };

  const handleSaveKeys = () => {
    localStorage.setItem('float_byok_gemini', keys.gemini.trim());
    localStorage.setItem('float_byok_openai', keys.openai.trim());
    localStorage.setItem('float_byok_anthropic', keys.anthropic.trim());
    localStorage.setItem('float_byok_xai', keys.xai.trim());
    localStorage.setItem('float_byok_deepseek', keys.deepseek.trim());
    localStorage.setItem('float_byok_github', keys.github.trim());
    localStorage.setItem('float_byok_ollama_url', keys.ollamaUrl.trim());

    setKeysSaved(true);
    setTimeout(() => setKeysSaved(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-[100] flex justify-center items-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-3xl bg-[#0D1117] text-[#C9D1D9] rounded-2xl shadow-2xl border border-[#30363D] flex flex-col max-h-[85vh] overflow-hidden font-sans">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#30363D] shrink-0 bg-[#010409]">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-purple-500/20 text-purple-400 flex items-center justify-center">
              <Zap size={14} />
            </div>
            <h2 className="text-base font-semibold text-white">Float Studio Settings</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-[#8B949E] hover:text-[#C9D1D9] hover:bg-gray-800 rounded transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-[#30363D] bg-[#010409]/60 px-6 shrink-0">
          <TabButton
            active={activeTab === 'editor'}
            onClick={() => setActiveTab('editor')}
            icon={Sliders}
            label="Editor & Tab"
          />
          <TabButton
            active={activeTab === 'rules'}
            onClick={() => setActiveTab('rules')}
            icon={FileCode}
            label=".cursorrules"
          />
          <TabButton
            active={activeTab === 'api-keys'}
            onClick={() => setActiveTab('api-keys')}
            icon={Key}
            label="API Keys (BYOK)"
          />
          <TabButton
            active={activeTab === 'account'}
            onClick={() => setActiveTab('account')}
            icon={User}
            label="Account"
          />
        </div>

        {/* Tab Contents */}
        <div className="flex-1 overflow-y-auto p-6 text-sm">
          {activeTab === 'editor' && (
            <div className="space-y-6 max-w-xl">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-purple-400 mb-3">
                  Cursor Tab (AI Autocomplete)
                </h3>
                <div className="flex items-center justify-between p-3 rounded-xl bg-[#161B22] border border-[#30363D]">
                  <div>
                    <div className="font-medium text-white text-sm">Enable Cursor Tab Ghost Text</div>
                    <div className="text-xs text-[#8B949E]">
                      Display predictive inline completions ahead of the cursor. Press Tab to accept.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.cursorTabEnabled !== false}
                    onChange={(e) => updateSettings({ cursorTabEnabled: e.target.checked })}
                    className="w-5 h-5 accent-purple-600 rounded cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between p-3 rounded-xl bg-[#161B22] border border-[#30363D] mt-3">
                  <div>
                    <div className="font-medium text-white text-sm">Agent Auto-Run Commands (YOLO Mode)</div>
                    <div className="text-xs text-[#8B949E]">
                      Automatically execute agent terminal commands without asking for confirmation first.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.autoRunTerminalCommands)}
                    onChange={(e) => updateSettings({ autoRunTerminalCommands: e.target.checked })}
                    className="w-5 h-5 accent-amber-500 rounded cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8B949E] mb-3">
                  Editor Appearance
                </h3>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span>Theme</span>
                    <select
                      className="bg-[#161B22] border border-[#30363D] rounded-md px-3 py-1.5 text-xs text-white outline-none"
                      value={settings.theme}
                      onChange={(e) => updateSettings({ theme: e.target.value as any })}
                    >
                      <option value="dark">Dark (Obsidian)</option>
                      <option value="light">Light</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between">
                    <span>Font Size</span>
                    <input
                      type="number"
                      className="bg-[#161B22] border border-[#30363D] rounded-md px-3 py-1 text-xs text-white outline-none w-20 text-right"
                      value={settings.fontSize}
                      onChange={(e) => updateSettings({ fontSize: parseInt(e.target.value) || 14 })}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span>Word Wrap</span>
                    <select
                      className="bg-[#161B22] border border-[#30363D] rounded-md px-3 py-1 text-xs text-white outline-none"
                      value={settings.wordWrap}
                      onChange={(e) => updateSettings({ wordWrap: e.target.value as any })}
                    >
                      <option value="on">On</option>
                      <option value="off">Off</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between">
                    <span>Minimap</span>
                    <input
                      type="checkbox"
                      checked={settings.minimap}
                      onChange={(e) => updateSettings({ minimap: e.target.checked })}
                      className="w-4 h-4 accent-purple-600 rounded cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'rules' && (
            <div className="flex flex-col gap-4 h-full">
              <div>
                <h3 className="text-sm font-semibold text-white">Project Rules (.cursorrules)</h3>
                <p className="text-xs text-[#8B949E] mt-1">
                  Define instructions for the AI to follow across all features (Tab, Cmd+K, Composer, Chat).
                  Stored as a <span className="text-purple-400 font-mono">.cursorrules</span> file in your project root.
                </p>
              </div>

              <textarea
                value={rulesText}
                onChange={(e) => setRulesText(e.target.value)}
                rows={10}
                className="w-full bg-[#010409] border border-[#30363D] rounded-xl p-3 font-mono text-xs text-[#C9D1D9] outline-none focus:border-purple-500 transition-colors"
                placeholder="# Enter project rules..."
              />

              <div className="flex items-center justify-between">
                <span className="text-xs text-[#8B949E]">
                  Saved directly to workspace root
                </span>
                <button
                  onClick={handleSaveRules}
                  className="flex items-center gap-1.5 px-4 py-1.5 bg-purple-600 hover:bg-purple-500 text-white font-medium text-xs rounded-lg transition-colors"
                >
                  {rulesSaved ? <Check size={14} /> : <Save size={14} />}
                  {rulesSaved ? 'Saved to .cursorrules!' : 'Save Rules'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'api-keys' && (
            <div className="space-y-4 max-w-xl">
              <div>
                <h3 className="text-sm font-semibold text-white">Bring Your Own Key (BYOK)</h3>
                <p className="text-xs text-[#8B949E] mt-1">
                  Configure your own API keys for direct access. Keys are saved securely in your browser's local storage and used for model requests.
                </p>
              </div>

              <div className="space-y-3 pt-2">
                <KeyField
                  label="Google Gemini API Key"
                  value={keys.gemini}
                  placeholder="AIzaSy..."
                  onChange={(v) => setKeys({ ...keys, gemini: v })}
                />
                <KeyField
                  label="OpenAI API Key"
                  value={keys.openai}
                  placeholder="sk-proj-..."
                  onChange={(v) => setKeys({ ...keys, openai: v })}
                />
                <KeyField
                  label="Anthropic Claude API Key"
                  value={keys.anthropic}
                  placeholder="sk-ant-..."
                  onChange={(v) => setKeys({ ...keys, anthropic: v })}
                />
                <KeyField
                  label="xAI Grok API Key"
                  value={keys.xai}
                  placeholder="xai-..."
                  onChange={(v) => setKeys({ ...keys, xai: v })}
                />
                <KeyField
                  label="DeepSeek API Key"
                  value={keys.deepseek}
                  placeholder="sk-..."
                  onChange={(v) => setKeys({ ...keys, deepseek: v })}
                />
                <KeyField
                  label="GitHub Personal Access Token (PR Reviews & Merge)"
                  value={keys.github}
                  placeholder="ghp_..."
                  onChange={(v) => setKeys({ ...keys, github: v })}
                />
                <KeyField
                  label="Local Ollama / OpenAI-Compatible Endpoint"
                  value={keys.ollamaUrl}
                  placeholder="http://localhost:11434"
                  onChange={(v) => setKeys({ ...keys, ollamaUrl: v })}
                />
              </div>

              <div className="flex justify-end pt-3">
                <button
                  onClick={handleSaveKeys}
                  className="flex items-center gap-1.5 px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white font-medium text-xs rounded-lg transition-colors"
                >
                  {keysSaved ? <Check size={14} /> : <Save size={14} />}
                  {keysSaved ? 'API Keys Saved!' : 'Save API Keys'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'account' && (
            <div className="space-y-4 max-w-md">
              <div className="p-4 rounded-xl bg-[#161B22] border border-[#30363D] flex items-center justify-between">
                <div>
                  <div className="font-medium text-white">{user?.email || 'Guest Developer'}</div>
                  <div className="text-xs text-[#8B949E]">{user ? 'Signed in with Firebase' : 'Local / Offline Mode'}</div>
                </div>
                {user && (
                  <button
                    onClick={() => logout()}
                    className="px-3 py-1 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded text-xs transition-colors"
                  >
                    Sign Out
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: any;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-2 py-3 px-4 text-xs font-medium border-b-2 transition-colors select-none',
        active
          ? 'border-purple-500 text-white'
          : 'border-transparent text-[#8B949E] hover:text-[#C9D1D9]'
      )}
    >
      <Icon size={14} />
      <span>{label}</span>
    </button>
  );
}

function KeyField({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-[#8B949E] mb-1">{label}</label>
      <input
        type="password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-[#010409] border border-[#30363D] rounded-lg px-3 py-2 text-xs text-white font-mono outline-none focus:border-purple-500 transition-colors"
      />
    </div>
  );
}
