import { GoogleGenAI } from '@google/genai';
import { AIProviderAdapter, FLOAT_MODEL_ID } from './base';
import { runUnifiedAgentLoop } from '../agent/unifiedAgentLoop';

export function resolveGeminiApiKey(overrideKey?: string): string | undefined {
  const candidate = (overrideKey || process.env.GEMINI_API_KEY || '').trim();
  if (!candidate || candidate === 'MY_GEMINI_API_KEY') return undefined;
  return candidate;
}

export class GoogleGeminiAdapter implements AIProviderAdapter {
  id = 'google';
  name = 'Google Gemini 4 Hydrogen';

  isConfigured(apiKey?: string): boolean {
    return Boolean(resolveGeminiApiKey(apiKey));
  }

  async generateContent(request: {
    model?: string;
    messages: any[];
    systemInstruction?: string;
    apiKey?: string;
  }): Promise<{ text: string }> {
    const key = resolveGeminiApiKey(request.apiKey);
    if (!key) {
      throw new Error('GEMINI_API_KEY is not configured. Configure it in .env or Settings -> API Keys.');
    }

    const ai = new GoogleGenAI({ apiKey: key });
    const response = await ai.models.generateContent({
      model: FLOAT_MODEL_ID,
      contents: request.messages,
      config: {
        systemInstruction: request.systemInstruction,
      },
    });

    const text = response.text?.trim() || '';
    if (!text) {
      throw new Error('Gemini 4 Hydrogen returned an empty response.');
    }
    return { text };
  }

  async runAgentLoop(
    req: any,
    res: any,
    _model: string,
    prompt: string,
    virtualFiles: any[],
    options?: { autoRunCommands?: boolean; apiKey?: string }
  ): Promise<void> {
    return runUnifiedAgentLoop({
      req,
      res,
      provider: 'google',
      model: FLOAT_MODEL_ID,
      prompt,
      virtualFiles,
      apiKey: options?.apiKey,
      autoRunCommands: options?.autoRunCommands,
    });
  }
}
