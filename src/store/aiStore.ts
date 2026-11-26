import { create } from 'zustand';
import { AIModel, Agent, ProviderId } from '../types/ai';
import { FLOAT_MODEL_ID, INITIAL_AGENTS, INITIAL_MODELS } from '../features/ai/registry';

interface AIStoreState {
  selectedModel: string;
  selectedAgent: string;
  models: AIModel[];
  agents: Agent[];
  providers: Record<ProviderId, { enabled: boolean; configured: boolean }>;
  preferences: {
    fastModel: string;
    smartModel: string;
    autoRouting: boolean;
  };

  setSelectedModel: (modelId: string) => void;
  setSelectedAgent: (agentId: string) => void;
  setModels: (models: AIModel[]) => void;
  setAgents: (agents: Agent[]) => void;
  addAgent: (agent: Agent) => void;
  updateAgent: (id: string, agent: Partial<Agent>) => void;
  deleteAgent: (id: string) => void;
  updatePreferences: (prefs: Partial<AIStoreState['preferences']>) => void;
  setProviderStatus: (provider: ProviderId, configured: boolean) => void;
}

export const useAIStore = create<AIStoreState>((set) => ({
  selectedModel: FLOAT_MODEL_ID,
  selectedAgent: 'architect',
  models: INITIAL_MODELS,
  agents: INITIAL_AGENTS,
  providers: {
    google: { enabled: true, configured: true },
  },
  preferences: {
    fastModel: FLOAT_MODEL_ID,
    smartModel: FLOAT_MODEL_ID,
    autoRouting: false,
  },

  setSelectedModel: () => set({ selectedModel: FLOAT_MODEL_ID }),
  setSelectedAgent: (selectedAgent) => set({ selectedAgent }),
  setModels: () => set({ models: INITIAL_MODELS }),
  setAgents: (agents) =>
    set({
      agents: agents.map((a) => ({
        ...a,
        defaultModel: FLOAT_MODEL_ID,
        allowedModels: [FLOAT_MODEL_ID],
      })),
    }),

  addAgent: (agent) =>
    set((state) => ({
      agents: [
        ...state.agents,
        { ...agent, defaultModel: FLOAT_MODEL_ID, allowedModels: [FLOAT_MODEL_ID] },
      ],
    })),

  updateAgent: (id, updated) =>
    set((state) => ({
      agents: state.agents.map((a) =>
        a.id === id
          ? { ...a, ...updated, defaultModel: FLOAT_MODEL_ID, allowedModels: [FLOAT_MODEL_ID] }
          : a
      ),
    })),

  deleteAgent: (id) =>
    set((state) => ({
      agents: state.agents.filter((a) => a.id !== id),
      selectedAgent: state.selectedAgent === id ? 'architect' : state.selectedAgent,
    })),

  updatePreferences: (prefs) =>
    set((state) => ({
      preferences: {
        ...state.preferences,
        ...prefs,
        fastModel: FLOAT_MODEL_ID,
        smartModel: FLOAT_MODEL_ID,
        autoRouting: false,
      },
    })),

  setProviderStatus: (provider, configured) =>
    set((state) => ({
      providers: {
        ...state.providers,
        [provider]: { ...(state.providers[provider] || { enabled: true }), configured },
      },
    })),
}));
