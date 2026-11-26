import { GoogleGenAI } from '@google/genai';
import { FLOAT_MODEL_ID } from './providers/base';
import { resolveGeminiApiKey } from './providers/gemini';

export interface InlineEditRequest {
  fullContent: string;
  selectedText: string;
  instruction: string;
  filePath?: string;
  language: string;
  model?: string;
  apiKey?: string;
  startLine?: number;
  endLine?: number;
}

export class InlineEditEngine {
  async edit(req: InlineEditRequest): Promise<{ replacement: string }> {
    const apiKey = resolveGeminiApiKey(req.apiKey);
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not configured. Add your key in Settings -> API Keys.');
    }

    const { selectedText, instruction, filePath, language, fullContent } = req;
    const ai = new GoogleGenAI({ apiKey });
    const prompt = `You are Float Inline Edit (Cmd+K), powered by Gemini 4 Hydrogen.
Your task is to rewrite the SELECTED CODE according to the user's INSTRUCTION.

Context File: ${filePath || 'untitled'} (${language})
Instruction: ${instruction}

[SELECTED CODE TO REPLACE]
${selectedText}
[END SELECTED CODE]

[SURROUNDING FILE CONTEXT (for reference)]
${fullContent.slice(0, 3000)}
[END SURROUNDING FILE CONTEXT]

CRITICAL RULES:
1. Output ONLY the replacement code that will directly replace [SELECTED CODE TO REPLACE].
2. Do NOT wrap in markdown code blocks (\`\`\`).
3. Maintain existing indentation and code conventions.
4. Do not include surrounding unchanged lines unless they were part of the selection.`;

    const response = await ai.models.generateContent({
      model: FLOAT_MODEL_ID,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        temperature: 0.2,
      },
    });

    let text = (response.text || '').replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '');
    if (!text.trim()) {
      throw new Error('Gemini 4 Hydrogen returned an empty edit replacement.');
    }
    return { replacement: text };
  }
}

export const inlineEditEngine = new InlineEditEngine();
