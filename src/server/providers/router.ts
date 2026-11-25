import { AIProviderAdapter } from './base';
import { GoogleGeminiAdapter } from './gemini';
import { OpenAIAdapter } from './openai';
import { AnthropicAdapter } from './anthropic';
import { XAIAdapter } from './xai';

export class ModelRouter {
  private adapters: Map<string, AIProviderAdapter> = new Map();
  // Simplified model to provider mapping for routing
  private providerMapping: Record<string, string> = {
    'gemini-3.5-flash': 'google',
    'gemini-3.5-pro': 'google',
    'gemini-3.1-pro-preview': 'google',
    'gpt-6-astra': 'openai',
    'gpt-4o': 'openai',
    'claude-3.7-opus': 'anthropic',
    'claude-3.5-sonnet': 'anthropic',
    'claude-sonnet': 'anthropic',
    'claude-opus': 'anthropic',
    'grok-3-latest': 'xai',
    'grok-2': 'xai',
    'grok': 'xai',
    'composer': 'google',
  };

  constructor() {
    this.registerAdapter(new GoogleGeminiAdapter());
    this.registerAdapter(new OpenAIAdapter());
    this.registerAdapter(new AnthropicAdapter());
    this.registerAdapter(new XAIAdapter());
  }

  registerAdapter(adapter: AIProviderAdapter) {
    this.adapters.set(adapter.id, adapter);
  }

  getAdapterForModel(modelId: string): AIProviderAdapter {
    let resolvedModelId = modelId;
    if (modelId === 'auto') {
      // Basic deterministic policy for 'auto'
      resolvedModelId = 'gemini-3.5-flash'; 
    }
    
    // Attempt basic mapping
    const providerId = this.providerMapping[resolvedModelId] || 'google'; // fallback to google
    const adapter = this.adapters.get(providerId);
    
    if (!adapter) {
      throw new Error(`Provider adapter for model ${modelId} (${providerId}) not found.`);
    }
    return adapter;
  }

  async generateContent(request: { model: string, messages: any[], systemInstruction?: string }): Promise<{ text: string }> {
    const adapter = this.getAdapterForModel(request.model);
    return adapter.generateContent(request);
  }

  async runAgentLoop(
    req: any,
    res: any,
    model: string,
    prompt: string,
    virtualFiles: any[],
    options?: { autoRunCommands?: boolean }
  ): Promise<void> {
    const adapter = this.getAdapterForModel(model);
    if (!adapter.runAgentLoop) {
      throw new Error(`Agent loop not supported by provider ${adapter.name}`);
    }
    return adapter.runAgentLoop(req, res, model, prompt, virtualFiles, options);
  }
}
