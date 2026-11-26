import { AIProviderAdapter, FLOAT_MODEL_ID } from './base';
import { GoogleGeminiAdapter } from './gemini';

export { FLOAT_MODEL_ID, FLOAT_MODEL_NAME } from './base';

export class ModelRouter {
  private geminiAdapter: GoogleGeminiAdapter;

  constructor() {
    this.geminiAdapter = new GoogleGeminiAdapter();
  }

  getAdapterForModel(_modelId?: string): AIProviderAdapter {
    return this.geminiAdapter;
  }

  async generateContent(request: {
    model?: string;
    messages: any[];
    systemInstruction?: string;
    apiKey?: string;
  }): Promise<{ text: string }> {
    return this.geminiAdapter.generateContent({
      ...request,
      model: FLOAT_MODEL_ID,
    });
  }

  async runAgentLoop(
    req: any,
    res: any,
    _model: string,
    prompt: string,
    virtualFiles: any[],
    options?: { autoRunCommands?: boolean; apiKey?: string }
  ): Promise<void> {
    return this.geminiAdapter.runAgentLoop(
      req,
      res,
      FLOAT_MODEL_ID,
      prompt,
      virtualFiles,
      options
    );
  }
}
