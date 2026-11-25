import { GoogleGenAI } from '@google/genai';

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
    const apiKey = req.apiKey || process.env.GEMINI_API_KEY;
    const { prefix, suffix, language, filePath } = req;

    if (apiKey && apiKey !== 'MY_GEMINI_API_KEY') {
      try {
        const ai = new GoogleGenAI({ apiKey });
        const prompt = `You are Cursor Tab, an ultra-fast inline code completion engine.
Given the existing code before the cursor (Prefix) and after the cursor (Suffix) in file "${filePath || 'untitled'}" (${language}), output ONLY the exact code completion that should immediately follow the prefix.

Rules:
- DO NOT wrap your response in markdown code blocks (\`\`\`).
- Output RAW CODE ONLY.
- Do not repeat any part of the prefix.
- Do not repeat any part of the suffix.
- Keep the completion concise, idiomatic, and directly relevant (1 to 5 lines maximum).
- If no natural completion is needed, return empty string.

[PREFIX]
${prefix.slice(-2000)}
[END PREFIX]

[SUFFIX]
${suffix.slice(0, 1000)}
[END SUFFIX]

COMPLETION:`;

        const response = await ai.models.generateContent({
          model: req.model || 'gemini-2.5-flash',
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          config: {
            temperature: 0.2,
            maxOutputTokens: 120,
          }
        });

        let text = response.text || '';
        text = text.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '');
        return { text };
      } catch (err: any) {
        console.error('Completion error:', err);
      }
    }

    // Heuristic intelligent fallback when no API key is provided
    return { text: this.heuristicCompletion(prefix, language) };
  }

  private heuristicCompletion(prefix: string, language: string): string {
    const trimmed = prefix.trimEnd();
    const lastLine = trimmed.split('\n').pop() || '';

    if (lastLine.endsWith('function') || lastLine.endsWith('const ') || lastLine.endsWith('let ')) {
      return ' handler() {\n    // Implementation\n  }';
    }
    if (lastLine.includes('interface ') && lastLine.endsWith('{')) {
      return '\n  id: string;\n  name: string;\n}';
    }
    if (lastLine.includes('return ') && lastLine.endsWith('(')) {
      return '\n    <div className="p-4">\n      \n    </div>\n  );';
    }
    if (lastLine.includes('import ') && !lastLine.includes('from')) {
      return ` { useState, useEffect } from 'react';`;
    }
    if (lastLine.endsWith('{') || lastLine.endsWith('=> {')) {
      return '\n    // TODO: implement\n  }';
    }
    if (lastLine.includes('console.') && lastLine.endsWith('(')) {
      return `'Debug:', value);`;
    }
    return '';
  }
}

export const completionEngine = new CompletionEngine();
