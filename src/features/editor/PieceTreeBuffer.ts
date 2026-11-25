/**
 * PieceTreeBuffer — Custom pure-TypeScript Piece-Tree Text Buffer Engine
 * Modeled after Code - OSS (src/vs/editor/common/model/pieceTreeTextBuffer)
 * Zero Monaco dependency.
 */

export interface TextPiece {
  source: 'original' | 'added';
  start: number;
  length: number;
  lineBreaks: number;
}

export interface TextPosition {
  lineNumber: number;
  column: number;
}

function countLineBreaks(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) count++;
  }
  return count;
}

export class PieceTreeBuffer {
  private originalBuffer: string;
  private addedBuffer: string = '';
  private pieces: TextPiece[] = [];
  private cachedText: string | null = null;
  private cachedLines: string[] | null = null;
  private undoStack: string[] = [];
  private redoStack: string[] = [];

  constructor(initialText = '') {
    this.originalBuffer = initialText;
    if (initialText.length > 0) {
      this.pieces = [
        {
          source: 'original',
          start: 0,
          length: initialText.length,
          lineBreaks: countLineBreaks(initialText),
        },
      ];
    }
    this.cachedText = initialText;
  }

  private getPieceText(p: TextPiece): string {
    const buf = p.source === 'original' ? this.originalBuffer : this.addedBuffer;
    return buf.slice(p.start, p.start + p.length);
  }

  getText(): string {
    if (this.cachedText !== null) return this.cachedText;
    this.cachedText = this.pieces.map((p) => this.getPieceText(p)).join('');
    return this.cachedText;
  }

  getLines(): string[] {
    if (this.cachedLines !== null) return this.cachedLines;
    this.cachedLines = this.getText().split('\n');
    return this.cachedLines;
  }

  getLineCount(): number {
    return this.getLines().length;
  }

  getLineContent(lineNumber: number): string {
    const lines = this.getLines();
    if (lineNumber < 1 || lineNumber > lines.length) return '';
    return lines[lineNumber - 1];
  }

  getOffsetAt(lineNumber: number, column: number): number {
    const lines = this.getLines();
    let offset = 0;
    const clampedLine = Math.max(1, Math.min(lineNumber, lines.length));
    for (let i = 0; i < clampedLine - 1; i++) {
      offset += lines[i].length + 1; // +1 for '\n'
    }
    const lineLen = lines[clampedLine - 1]?.length || 0;
    return offset + Math.max(0, Math.min(column - 1, lineLen));
  }

  getPositionAt(offset: number): TextPosition {
    const text = this.getText();
    const clamped = Math.max(0, Math.min(offset, text.length));
    const slice = text.slice(0, clamped);
    const parts = slice.split('\n');
    return {
      lineNumber: parts.length,
      column: (parts[parts.length - 1]?.length || 0) + 1,
    };
  }

  replaceAll(newText: string, recordUndo = true): void {
    const prev = this.getText();
    if (prev === newText) return;
    if (recordUndo) {
      this.undoStack.push(prev);
      if (this.undoStack.length > 100) this.undoStack.shift();
      this.redoStack = [];
    }
    const start = this.addedBuffer.length;
    this.addedBuffer += newText;
    this.pieces =
      newText.length > 0
        ? [
            {
              source: 'added',
              start,
              length: newText.length,
              lineBreaks: countLineBreaks(newText),
            },
          ]
        : [];
    this.cachedText = newText;
    this.cachedLines = null;
  }

  applyEdit(offset: number, deleteCount: number, insertText: string): string {
    const current = this.getText();
    const clampedOffset = Math.max(0, Math.min(offset, current.length));
    const next =
      current.slice(0, clampedOffset) +
      insertText +
      current.slice(clampedOffset + Math.max(0, deleteCount));
    this.replaceAll(next, true);
    return next;
  }

  undo(): string | null {
    const prev = this.undoStack.pop();
    if (prev === undefined) return null;
    this.redoStack.push(this.getText());
    this.replaceAll(prev, false);
    return prev;
  }

  redo(): string | null {
    const next = this.redoStack.pop();
    if (next === undefined) return null;
    this.undoStack.push(this.getText());
    this.replaceAll(next, false);
    return next;
  }

  getStats(): { pieces: number; totalLength: number; lineCount: number } {
    return {
      pieces: this.pieces.length,
      totalLength: this.getText().length,
      lineCount: this.getLineCount(),
    };
  }
}
