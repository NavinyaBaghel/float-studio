import { GoogleGenAI } from '@google/genai';
import { AIProviderAdapter } from './base';
import { runUnifiedAgentLoop } from '../agent/unifiedAgentLoop';

export class GoogleGeminiAdapter implements AIProviderAdapter {
  id = 'google';
  name = 'Google Gemini';

  isConfigured(): boolean {
    return !!process.env.GEMINI_API_KEY;
  }

  async generateContent(request: {
    model: string;
    messages: any[];
    systemInstruction?: string;
  }): Promise<{ text: string }> {
    if (!this.isConfigured()) {
      throw new Error('GEMINI_API_KEY is not configured');
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

    const response = await ai.models.generateContent({
      model: request.model,
      contents: request.messages,
      config: {
        systemInstruction: request.systemInstruction,
      },
    });

    return { text: response.text || '' };
  }

  async runAgentLoop(
    req: any,
    res: any,
    model: string,
    prompt: string,
    virtualFiles: any[],
    options?: { autoRunCommands?: boolean }
  ): Promise<void> {
    return runUnifiedAgentLoop({
      req,
      res,
      provider: 'google',
      model,
      prompt,
      virtualFiles,
      autoRunCommands: options?.autoRunCommands,
    });
  }
}
