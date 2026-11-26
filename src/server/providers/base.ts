export const FLOAT_MODEL_ID = 'gemini-4-hydrogen';
export const FLOAT_MODEL_NAME = 'Gemini 4 Hydrogen';

export interface AIProviderAdapter {
  id: string;
  name: string;
  isConfigured(apiKey?: string): boolean;
  generateContent(request: {
    model?: string;
    messages: any[];
    systemInstruction?: string;
    apiKey?: string;
  }): Promise<{ text: string }>;
  runAgentLoop?(
    req: any,
    res: any,
    model: string,
    prompt: string,
    virtualFiles: any[],
    options?: { autoRunCommands?: boolean; apiKey?: string }
  ): Promise<void>;
}
