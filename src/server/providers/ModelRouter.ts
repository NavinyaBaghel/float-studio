import { AIProviderAdapter, AIModel, ModelRequest, ModelResponse } from '../../types/ai';
import { GoogleGeminiAdapter } from './GoogleGeminiAdapter';
import { AnthropicAdapter } from './AnthropicAdapter';
import { OpenAIAdapter } from './OpenAIAdapter';

export class ModelRouter {
  private adapters: Map<string, AIProviderAdapter> = new Map();
  private models: Map<string, AIModel> = new Map();

  constructor() {
    this.adapters.set('google', new GoogleGeminiAdapter());
    this.adapters.set('anthropic', new AnthropicAdapter());
    this.adapters.set('openai', new OpenAIAdapter());
  }

  public registerModel(model: AIModel) {
    this.models.set(model.id, model);
  }

  public async route(request: ModelRequest): Promise<ModelResponse> {
    const model = this.models.get(request.modelId);
    if (!model) {
      throw new Error(`Model ${request.modelId} not found`);
    }

    const adapter = this.adapters.get(model.providerId);
    if (!adapter) {
      throw new Error(`Provider adapter for ${model.providerId} not found`);
    }

    // Availability is checked differently or we can just try to generate
    // Since the UI handles availability, we'll assume it's configured here or it will throw.
    return adapter.generate(request);
  }
}
