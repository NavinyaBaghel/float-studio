import React, { useState } from 'react';
import { useEvalStore } from '../../store/evalStore';
import { Plus, Search, Filter } from 'lucide-react';
import { EvalTask, EvalCategory, Difficulty, ValidationType } from '../../types/evals';

export function EvalsTasks() {
  const { tasks } = useEvalStore();
  const [isCreating, setIsCreating] = useState(false);

  if (isCreating) return <CreateTaskForm onCancel={() => setIsCreating(false)} />;

  return (
    <div className="p-8 max-w-6xl mx-auto flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-white">Evaluation Tasks</h1>
        <button 
          onClick={() => setIsCreating(true)}
          className="flex items-center gap-2 px-3 py-1.5 bg-[#238636] hover:bg-[#2EA043] text-white rounded-md text-sm font-medium transition-colors border border-[rgba(240,246,252,0.1)]"
        >
          <Plus size={16} /> New Task
        </button>
      </div>

      <div className="flex gap-4 mb-2">
        <div className="flex-1 bg-[#010409] border border-[#30363D] rounded-md flex items-center px-3 py-1.5 text-sm">
          <Search size={14} className="text-[#8B949E] mr-2" />
          <input type="text" placeholder="Search tasks..." className="bg-transparent text-white outline-none w-full" />
        </div>
        <button className="flex items-center gap-2 px-3 py-1.5 bg-[#21262D] hover:bg-[#30363D] text-[#C9D1D9] border border-[#30363D] rounded-md text-sm transition-colors">
          <Filter size={14} /> Filter
        </button>
      </div>

      <div className="border border-[#30363D] rounded-md overflow-hidden bg-[#0D1117]">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#161B22] text-[#8B949E] border-b border-[#30363D]">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Difficulty</th>
              <th className="px-4 py-3 font-medium">Validation</th>
              <th className="px-4 py-3 font-medium">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#30363D]">
            {tasks.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-[#8B949E]">
                  No tasks found. Create one to get started.
                </td>
              </tr>
            ) : (
              tasks.map(task => (
                <tr key={task.id} className="hover:bg-[#161B22] transition-colors cursor-pointer">
                  <td className="px-4 py-3 text-[#C9D1D9] font-medium">{task.name}</td>
                  <td className="px-4 py-3 text-[#8B949E]">{task.category}</td>
                  <td className="px-4 py-3">
                    <DifficultyBadge difficulty={task.difficulty} />
                  </td>
                  <td className="px-4 py-3 text-[#8B949E]">{task.validationMethod}</td>
                  <td className="px-4 py-3 text-[#8B949E]">{new Date(task.createdAt).toLocaleDateString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  const colors = {
    Easy: 'text-green-400 bg-green-400/10 border-green-400/20',
    Medium: 'text-yellow-400 bg-yellow-400/10 border-yellow-400/20',
    Hard: 'text-orange-400 bg-orange-400/10 border-orange-400/20',
    Expert: 'text-red-400 bg-red-400/10 border-red-400/20'
  };
  return (
    <span className={`px-2 py-0.5 rounded text-xs border ${colors[difficulty]}`}>
      {difficulty}
    </span>
  );
}

function CreateTaskForm({ onCancel }: { onCancel: () => void }) {
  const { addTask } = useEvalStore();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<EvalCategory>('Coding');
  const [difficulty, setDifficulty] = useState<Difficulty>('Medium');
  const [prompt, setPrompt] = useState('');
  const [expectedBehavior, setExpectedBehavior] = useState('');
  const [validationMethod, setValidationMethod] = useState<ValidationType>('Tests');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    addTask({
      name, description, category, difficulty, prompt, expectedBehavior, validationMethod, projectId: 'current'
    });
    onCancel();
  };

  return (
    <div className="p-8 max-w-3xl mx-auto flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-white">Create Evaluation Task</h1>
        <button onClick={onCancel} className="text-[#8B949E] hover:text-white text-sm">Cancel</button>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-6 bg-[#0D1117] border border-[#30363D] p-6 rounded-lg">
        
        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-sm font-medium text-[#C9D1D9] mb-1">Task Name</label>
            <input required value={name} onChange={e => setName(e.target.value)} type="text" className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-1.5 text-sm text-white focus:outline-none focus:border-[#58A6FF]" placeholder="e.g. Fix authentication bypass" />
          </div>
          <div>
            <label className="block text-sm font-medium text-[#C9D1D9] mb-1">Description</label>
            <textarea required value={description} onChange={e => setDescription(e.target.value)} className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-1.5 text-sm text-white focus:outline-none focus:border-[#58A6FF] min-h-[60px]" placeholder="Briefly describe what this task evaluates..." />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-[#C9D1D9] mb-1">Category</label>
            <select value={category} onChange={e => setCategory(e.target.value as EvalCategory)} className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-1.5 text-sm text-white focus:outline-none focus:border-[#58A6FF]">
              {['Coding', 'Debugging', 'Refactoring', 'UI', 'Testing', 'Documentation', 'Security', 'Performance', 'Codebase Understanding', 'Agentic'].map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-[#C9D1D9] mb-1">Difficulty</label>
            <select value={difficulty} onChange={e => setDifficulty(e.target.value as Difficulty)} className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-1.5 text-sm text-white focus:outline-none focus:border-[#58A6FF]">
              {['Easy', 'Medium', 'Hard', 'Expert'].map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-[#C9D1D9] mb-1">Validation Method</label>
            <select value={validationMethod} onChange={e => setValidationMethod(e.target.value as ValidationType)} className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-1.5 text-sm text-white focus:outline-none focus:border-[#58A6FF]">
              {['Tests', 'TypeScript', 'Build', 'Exact output', 'Custom script', 'Manual review'].map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-[#C9D1D9] mb-1">Prompt</label>
          <div className="text-xs text-[#8B949E] mb-2">The exact prompt that will be sent to the AI agent.</div>
          <textarea required value={prompt} onChange={e => setPrompt(e.target.value)} className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#58A6FF] min-h-[120px] font-mono" placeholder="Fix the bug in auth.ts where..." />
        </div>

        <div>
          <label className="block text-sm font-medium text-[#C9D1D9] mb-1">Expected Behavior</label>
          <textarea required value={expectedBehavior} onChange={e => setExpectedBehavior(e.target.value)} className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#58A6FF] min-h-[80px]" placeholder="The agent should successfully modify..." />
        </div>

        <div className="flex justify-end gap-3 mt-4">
          <button type="button" onClick={onCancel} className="px-4 py-2 bg-[#21262D] hover:bg-[#30363D] text-white rounded-md text-sm font-medium transition-colors border border-[#30363D]">
            Cancel
          </button>
          <button type="submit" className="px-4 py-2 bg-[#238636] hover:bg-[#2EA043] text-white rounded-md text-sm font-medium transition-colors border border-[rgba(240,246,252,0.1)]">
            Save Task
          </button>
        </div>
      </form>
    </div>
  );
}
