import { GoogleGenAI } from '@google/genai';
import { FLOAT_MODEL_ID } from './providers/base';
import { resolveGeminiApiKey } from './providers/gemini';

export interface CompletionRequest {
  prefix: string;
  suffix: string;
  language: string;
  filePath?: string;
  model?: string;
  apiKey?: string;
}

export class CompletionEngine {
  async complete(req: CompletionRequest): Promise<{ text: string }> {
    const apiKey = resolveGeminiApiKey(req.apiKey);
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not configured. Add your key in Settings -> API Keys.');
    }

    const { prefix, suffix, language, filePath } = req;
    const ai = new GoogleGenAI({ apiKey });
    const prompt = `You are Float Tab, an inline code completion engine powered by Gemini 4 Hydrogen.
Given the code before the cursor (Prefix) and after the cursor (Suffix) in "${filePath || 'untitled'}" (${language}), output ONLY the exact code completion that should immediately follow the prefix.

Rules:
- DO NOT wrap your response in markdown code blocks (\`\`\`).
- Output RAW CODE ONLY.
- Do not repeat any part of the prefix or suffix.
- Keep the completion concise and directly relevant (1 to 4 lines maximum).
- If no natural completion is needed, return an empty string.

[PREFIX]
${prefix.slice(-2000)}
[END PREFIX]

[SUFFIX]
${suffix.slice(0, 1000)}
[END SUFFIX]

COMPLETION:`;

    const response = await ai.models.generateContent({
      model: FLOAT_MODEL_ID,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        temperature: 0.2,
        maxOutputTokens: 120,
      },
    });

    let text = response.text || '';
    text = text.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '');
    return { text };
  }
}

export const completionEngine = new CompletionEngine();
