import { v4 as uuidv4 } from 'uuid';
import React, { useState } from 'react';
import { Hexagon, Search, Plus, BookOpen, Bot, LayoutDashboard, Code, Sparkles, MessageSquare, LayoutTemplate, MoreHorizontal, ArrowUp } from 'lucide-react';
import { useIDEStore } from '../../store';
import { useAuthStore } from '../../store/authStore';
import { useEffect } from 'react';
import { collection, query, where, getDocs, orderBy } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { LogOut } from 'lucide-react';

export function Dashboard() {
  const [activeTab, setActiveTab] = useState('new-chat');
  const [prompt, setPrompt] = useState('');
  const { setProject, hasStarted } = useIDEStore();
  const { user, logout } = useAuthStore();
  const [projects, setProjects] = useState<any[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);

  useEffect(() => {
    const fetchProjects = async () => {
      if (!user) return;
      try {
        const q = query(collection(db, 'projects'), where('ownerId', '==', user.uid));
        const snapshot = await getDocs(q);
        const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        // Note: orderBy requires composite index, so we sort in memory for now
        data.sort((a: any, b: any) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));
        setProjects(data);
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingProjects(false);
      }
    };
    fetchProjects();
  }, [user]);

  const handleResumeProject = (project: any) => {
    setProject(project.name, JSON.parse(project.files), project.id);
  };

  const handleStart = () => {
    if (prompt.trim()) {
      // In a real app we'd pass the prompt to the AI. For now just start a project.
      setProject('Untitled Project', [
        {
          id: uuidv4(),
          name: 'src',
          type: 'folder' as const,
          children: [
            { id: uuidv4(), name: 'main.py', type: 'file' as const, content: '# Prompt: ' + prompt + '\n\nprint("Hello World")\n' }
          ]
        }
      ]);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleStart();
    }
  };

  return (
    <div className="flex h-screen w-screen bg-[#0A0A0A] text-white font-sans overflow-hidden">
      {/* Sidebar */}
      <div className="w-64 bg-[#111111] border-r border-white/5 flex flex-col">
        <div className="h-12 flex items-center px-4 justify-between border-b border-transparent">
          <Hexagon size={20} className="text-white fill-white/20" />
          <div className="flex gap-2">
            <button className="text-[#A1A1AA] hover:text-white p-1 rounded hover:bg-white/5"><LayoutTemplate size={16} /></button>
            <button className="text-[#A1A1AA] hover:text-white p-1 rounded hover:bg-white/5"><Search size={16} /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-4 flex flex-col gap-1 px-2">
          <SidebarItem 
            icon={MessageSquare} 
            label="New Chat" 
            isActive={activeTab === 'new-chat'} 
            onClick={() => setActiveTab('new-chat')} 
          />
          <SidebarItem 
            icon={Bot} 
            label="Automations" 
            isActive={activeTab === 'automations'} 
            onClick={() => setActiveTab('automations')} 
          />
          <SidebarItem 
            icon={Code} 
            label="Projects" 
            isActive={activeTab === 'projects'} 
            onClick={() => setActiveTab('projects')} 
          />

          <div className="mt-8 mb-2 px-2 flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Agents</span>
            <button><Search size={14} /></button>
          </div>
          <div className="text-center text-xs text-[#A1A1AA] py-4">
            No Agents Yet
          </div>
        </div>

        <div className="p-4 flex flex-col gap-3 border-t border-white/5">
          <button className="w-full py-2 bg-[#1E1E1E] hover:bg-[#2A2A2A] rounded-lg text-sm flex items-center justify-center gap-2 transition-colors border border-white/10">
            <Sparkles size={14} className="text-[#FFBD2E]" /> Upgrade to Start
          </button>
          
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 max-w-[150px]">
              <div className="w-6 h-6 rounded-full bg-[#2A2A2A] flex items-center justify-center text-xs font-medium shrink-0 uppercase text-white">
                {user?.email?.charAt(0) || 'U'}
              </div>
              <div className="flex flex-col overflow-hidden">
                <span className="text-xs truncate" title={user?.email || 'User'}>{user?.email || 'User'}</span>
                <span className="text-[10px] text-[#A1A1AA]">Free</span>
              </div>
            </div>
            <button onClick={logout} title="Sign Out" className="text-[#A1A1AA] hover:text-white p-1">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col items-center pt-24 px-6 relative">
        
        {activeTab === 'projects' ? (
          <div className="w-full max-w-4xl flex flex-col gap-4">
            <h2 className="text-2xl font-semibold mb-4">Your Projects</h2>
            {loadingProjects ? (
               <div className="text-[#A1A1AA]">Loading projects...</div>
            ) : projects.length === 0 ? (
               <div className="text-[#A1A1AA]">No projects found. Create one from the New Chat tab.</div>
            ) : (
               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                 {projects.map(p => (
                   <div key={p.id} onClick={() => handleResumeProject(p)} className="bg-[#111111] border border-white/10 rounded-xl p-5 hover:border-white/20 transition-colors cursor-pointer flex flex-col gap-2">
                     <h3 className="text-lg font-medium text-white">{p.name}</h3>
                     <p className="text-xs text-[#A1A1AA]">Last updated: {p.updatedAt?.toDate().toLocaleString() || 'Unknown'}</p>
                   </div>
                 ))}
               </div>
            )}
          </div>
        ) : (
          <div className="w-full max-w-3xl flex flex-col gap-4">
          <div className="bg-[#111111] border border-white/10 rounded-xl overflow-hidden shadow-2xl">
            <div className="flex items-center justify-center py-2 border-b border-white/5 text-xs text-[#A1A1AA] bg-white/[0.02]">
              Cloud Agents require a Start account <span className="ml-1">→</span>
            </div>
            <div className="p-4 relative flex flex-col">
              <textarea 
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={handleKeyDown}
                className="w-full bg-transparent text-white placeholder:text-[#555] focus:outline-none resize-none min-h-[60px]"
                placeholder="Ask Float to build, fix bugs, explore"
              />
              <div className="flex items-center justify-between mt-2">
                <button className="w-7 h-7 rounded-full bg-white/5 flex items-center justify-center text-[#A1A1AA] hover:text-white hover:bg-white/10 transition-colors">
                  <Plus size={16} />
                </button>
                <button 
                  onClick={handleStart}
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${prompt.trim() ? 'bg-white text-black hover:bg-gray-200' : 'bg-white/5 text-[#A1A1AA]'}`}
                >
                  <ArrowUp size={16} />
                </button>
              </div>
            </div>
          </div>

          <div className="bg-[#111111] border border-white/10 rounded-xl p-4 flex items-center justify-between hover:border-white/20 transition-colors cursor-pointer">
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center">
                <BookOpen size={20} className="text-[#A1A1AA]" />
              </div>
              <div className="flex flex-col">
                <span className="font-medium">Float Learn</span>
                <span className="text-sm text-[#A1A1AA]">Learn the foundations and practical patterns for building software with AI</span>
              </div>
            </div>
            <button className="px-4 py-2 bg-white text-black text-sm font-medium rounded-lg hover:bg-white/90 transition-colors">
              Start Learning
            </button>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}

function SidebarItem({ icon: Icon, label, badge, isActive, onClick }: { icon: any, label: string, badge?: string, isActive?: boolean, onClick: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-sm transition-colors ${isActive ? 'bg-white/10 text-white' : 'text-[#A1A1AA] hover:bg-white/5 hover:text-white'}`}
    >
      <div className="flex items-center gap-2">
        <Icon size={16} />
        <span>{label}</span>
      </div>
      {badge && (
        <span className="text-[10px] bg-white/10 px-1.5 py-0.5 rounded text-[#A1A1AA]">{badge}</span>
      )}
    </button>
  );
}
