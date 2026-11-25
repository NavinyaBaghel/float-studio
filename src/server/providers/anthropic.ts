import { AIProviderAdapter } from './base';
import { GoogleGeminiAdapter } from './gemini';
import { runUnifiedAgentLoop } from '../agent/unifiedAgentLoop';

export class AnthropicAdapter implements AIProviderAdapter {
  id = 'anthropic';
  name = 'Anthropic';

  isConfigured(): boolean {
    return !!process.env.ANTHROPIC_API_KEY;
  }

  async generateContent(request: {
    model: string;
    messages: any[];
    systemInstruction?: string;
  }): Promise<{ text: string }> {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') {
        const gemini = new GoogleGeminiAdapter();
        return gemini.generateContent({ ...request, model: 'gemini-3.5-flash' });
      }
      throw new Error('ANTHROPIC_API_KEY is not configured. Please add your key in Settings -> API Keys (BYOK).');
    }

    const modelName = request.model.includes('3.7') ? 'claude-3-7-sonnet-20250219' : 'claude-3-5-sonnet-20241022';
    const formattedMessages = [];

    for (const msg of request.messages) {
      const text = typeof msg.content === 'string' ? msg.content : (msg.parts?.[0]?.text || '');
      formattedMessages.push({ role: msg.role === 'model' ? 'assistant' : 'user', content: text });
    }

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: modelName,
        max_tokens: 4096,
        system: request.systemInstruction || undefined,
        messages: formattedMessages,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Anthropic API error: ${err}`);
    }

    const data: any = await res.json();
    return { text: data.content?.[0]?.text || '' };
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
        provider: 'anthropic',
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
