import { useIDEStore } from '../../store';

/**
 * Pure-TypeScript Cursor Tab Inline Completion Client (Zero Monaco dependency).
 */
export async function requestCursorTabCompletion(params: {
  prefix: string;
  suffix: string;
  language: string;
  filePath?: string;
  signal?: AbortSignal;
}): Promise<string> {
  const store = useIDEStore.getState();
  if (store.settings.cursorTabEnabled === false) return '';
  if (!params.prefix || params.prefix.trim().length === 0) return '';

  try {
    const response = await fetch('/api/ai/completion', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': localStorage.getItem('float_byok_gemini') || '',
      },
      body: JSON.stringify({
        prefix: params.prefix,
        suffix: params.suffix,
        language: params.language,
        filePath: params.filePath,
        model: store.aiModel || 'gemini-3.5-flash',
      }),
      signal: params.signal,
    });

    if (!response.ok) return '';
    const data = await response.json();
    return typeof data.text === 'string' ? data.text : '';
  } catch (err: any) {
    if (err?.name !== 'AbortError') {
      console.debug('Cursor Tab completion skipped:', err);
    }
    return '';
  }
}
