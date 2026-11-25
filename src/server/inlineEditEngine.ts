import { GoogleGenAI } from '@google/genai';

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
    const apiKey = req.apiKey || process.env.GEMINI_API_KEY;
    const { selectedText, instruction, filePath, language, fullContent } = req;

    if (apiKey && apiKey !== 'MY_GEMINI_API_KEY') {
      try {
        const ai = new GoogleGenAI({ apiKey });
        const prompt = `You are Cursor Inline Edit (Cmd+K), an expert code refactoring and transformation engine.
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
          model: req.model || 'gemini-2.5-flash',
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          config: {
            temperature: 0.2,
          }
        });

        let text = response.text || '';
        text = text.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '');
        return { replacement: text };
      } catch (err: any) {
        console.error('Inline edit error:', err);
      }
    }

    // Smart fallback if offline/no key
    const commented = selectedText
      .split('\n')
      .map(line => `  // AI: ${req.instruction}\n${line}`)
      .join('\n');
    return { replacement: commented };
  }
}

export const inlineEditEngine = new InlineEditEngine();
