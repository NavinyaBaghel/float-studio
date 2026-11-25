import { AIProviderAdapter } from './base';
import { GoogleGeminiAdapter } from './gemini';
import { runUnifiedAgentLoop } from '../agent/unifiedAgentLoop';

export class OpenAIAdapter implements AIProviderAdapter {
  id = 'openai';
  name = 'OpenAI';

  isConfigured(): boolean {
    return !!process.env.OPENAI_API_KEY;
  }

  async generateContent(request: {
    model: string;
    messages: any[];
    systemInstruction?: string;
  }): Promise<{ text: string }> {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      // Fallback to Gemini if configured
      if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') {
        const gemini = new GoogleGeminiAdapter();
        return gemini.generateContent({ ...request, model: 'gemini-3.5-flash' });
      }
      throw new Error('OPENAI_API_KEY is not configured. Please add your key in Settings -> API Keys (BYOK).');
    }

    const modelName = request.model === 'gpt-6-astra' ? 'gpt-4o' : request.model;
    const formattedMessages = [];
    if (request.systemInstruction) {
      formattedMessages.push({ role: 'system', content: request.systemInstruction });
    }

    for (const msg of request.messages) {
      const text = typeof msg.content === 'string' ? msg.content : (msg.parts?.[0]?.text || '');
      formattedMessages.push({ role: msg.role === 'model' ? 'assistant' : 'user', content: text });
    }

    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: modelName,
        messages: formattedMessages,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`OpenAI API error: ${err}`);
    }

    const data: any = await res.json();
    return { text: data.choices?.[0]?.message?.content || '' };
  }

  async runAgentLoop(
    req: any,
    res: any,
    model: string,
    prompt: string,
    virtualFiles: any[],
    options?: { autoRunCommands?: boolean }
  ): Promise<void> {
    if (this.isConfigured()) {
      return runUnifiedAgentLoop({
        req,
        res,
        provider: 'openai',
        model,
        prompt,
        virtualFiles,
        autoRunCommands: options?.autoRunCommands,
      });
    }
    const gemini = new GoogleGeminiAdapter();
    return gemini.runAgentLoop(req, res, 'gemini-3.5-flash', prompt, virtualFiles, options);
  }
}
