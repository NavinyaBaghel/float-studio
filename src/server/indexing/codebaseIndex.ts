import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';

export interface CodeChunk {
  filePath: string;
  startLine: number;
  endLine: number;
  content: string;
  score?: number;
  hash?: string;
}

export interface VirtualFile {
  path: string;
  type: 'file' | 'folder';
  content?: string;
}

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export class CodebaseIndexer {
  private embeddingCache = new Map<string, number[]>();

  indexCodebase(files: VirtualFile[]): CodeChunk[] {
    const chunks: CodeChunk[] = [];

    for (const file of files) {
      if (file.type !== 'file' || !file.content) continue;

      const lines = file.content.split('\n');
      const chunkSize = 40;
      const step = 25; // overlapping context window

      for (let i = 0; i < lines.length; i += step) {
        const slice = lines.slice(i, i + chunkSize);
        if (slice.length === 0) break;

        const chunkContent = slice.join('\n');
        chunks.push({
          filePath: file.path,
          startLine: i + 1,
          endLine: Math.min(i + chunkSize, lines.length),
          content: chunkContent,
          hash: sha256(`${file.path}:${i}:${chunkContent}`),
        });

        if (i + chunkSize >= lines.length) break;
      }
    }

    return chunks;
  }

  /**
   * Synchronous lexical + path-boost scoring (BM25-style fallback).
   */
  search(files: VirtualFile[], query: string, topK = 5): CodeChunk[] {
    const chunks = this.indexCodebase(files);
    const queryTokens = query
      .toLowerCase()
      .split(/[^a-zA-Z0-9_]+/)
      .filter((t) => t.length > 2);

    if (queryTokens.length === 0) {
      return chunks.slice(0, topK);
    }

    const scoredChunks = chunks.map((chunk) => {
      const text = (chunk.filePath + ' ' + chunk.content).toLowerCase();
      let score = 0;

      for (const token of queryTokens) {
        if (chunk.filePath.toLowerCase().includes(token)) {
          score += 5;
        }
        const matches = text.split(token).length - 1;
        score += Math.min(matches, 10);
      }

      return { ...chunk, score };
    });

    return scoredChunks
      .filter((c) => (c.score || 0) > 0)
      .sort((a, b) => (b.score || 0) - (a.score || 0))
      .slice(0, topK);
  }

  private async embedTexts(texts: string[]): Promise<number[][] | null> {
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey && geminiKey !== 'MY_GEMINI_API_KEY') {
      try {
        const ai = new GoogleGenAI({ apiKey: geminiKey });
        const vectors: number[][] = [];
        for (const text of texts) {
          const resp = await ai.models.embedContent({
            model: 'text-embedding-004',
            contents: text.slice(0, 4000),
          });
          const vec = resp.embeddings?.[0]?.values;
          if (!vec) return null;
          vectors.push(vec);
        }
        return vectors;
      } catch {
        // Fallback below
      }
    }

    const openaiKey = process.env.OPENAI_API_KEY;
    if (openaiKey) {
      try {
        const res = await fetch('https://api.openai.com/v1/embeddings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openaiKey}`,
          },
          body: JSON.stringify({
            model: 'text-embedding-3-small',
            input: texts.map((t) => t.slice(0, 4000)),
          }),
        });
        if (res.ok) {
          const data: any = await res.json();
          return (data.data || []).map((d: any) => d.embedding);
        }
      } catch {
        // Fallback to lexical
      }
    }

    return null;
  }

  /**
   * Hybrid Semantic Search: computes & caches vector embeddings for top lexical candidates
   * and fuses cosine similarity with lexical relevance.
   */
  async searchSemantic(files: VirtualFile[], query: string, topK = 6): Promise<{
    results: CodeChunk[];
    mode: 'hybrid-vector' | 'lexical';
  }> {
    const allChunks = this.indexCodebase(files);
    if (allChunks.length === 0) {
      return { results: [], mode: 'lexical' };
    }

    // Pre-filter top 24 lexical candidates (or first 24 chunks if query has abstract tokens)
    const lexicalTop = this.search(files, query, 24);
    const candidates = lexicalTop.length > 0 ? lexicalTop : allChunks.slice(0, 24);

    // Check which candidates need embedding
    const missing = candidates.filter((c) => c.hash && !this.embeddingCache.has(c.hash));
    const queryVecArr = await this.embedTexts([query]);

    if (!queryVecArr || queryVecArr.length === 0) {
      return {
        results: lexicalTop.slice(0, topK),
        mode: 'lexical',
      };
    }

    const queryVec = queryVecArr[0];

    if (missing.length > 0) {
      const batch = missing.slice(0, 20);
      const vecs = await this.embedTexts(batch.map((c) => `File: ${c.filePath}\n${c.content}`));
      if (vecs) {
        batch.forEach((c, idx) => {
          if (c.hash && vecs[idx]) {
            this.embeddingCache.set(c.hash, vecs[idx]);
          }
        });
      }
    }

    const scored = candidates.map((c) => {
      const vec = c.hash ? this.embeddingCache.get(c.hash) : undefined;
      const semScore = vec ? cosineSimilarity(queryVec, vec) : 0;
      const lexNorm = Math.min((c.score || 0) / 15, 1);
      const combined = semScore * 0.75 + lexNorm * 0.25;
      return {
        ...c,
        score: Number(combined.toFixed(4)),
      };
    });

    return {
      results: scored.sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, topK),
      mode: 'hybrid-vector',
    };
  }
}

export const codebaseIndexer = new CodebaseIndexer();
