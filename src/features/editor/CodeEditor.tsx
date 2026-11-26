import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { useIDEStore } from '../../store';
import { useExtensionsStore } from '../../store/extensionsStore';
import { useDebugStore } from '../../store/debugStore';
import { requestCursorTabCompletion } from '../cursor/cursorTabService';
import { InlineEditWidget, InlineEditSelection } from '../cursor/InlineEditWidget';
import { PieceTreeBuffer } from './PieceTreeBuffer';
import {
  CompletionCandidate,
  GitBlameLine,
  computeLightweightDiagnostics,
  extractColorLiterals,
  getBetterCommentClass,
  getIntelliSenseSuggestions,
  isExtEnabled,
} from './floatEditorExtensions';
import { cn } from '../../lib/utils';

interface CodeEditorProps {
  fileId: string;
  fileName: string;
  filePath?: string;
  content: string;
}

export function CodeEditor({ fileId, fileName, filePath, content }: CodeEditorProps) {
  const {
    updateFileContent,
    markTabModified,
    saveFileToDisk,
    updateDiagnosticsForFile,
    diagnostics,
    targetJump,
    jumpToLocation,
    clearTargetJump,
    settings,
    workspaceMode,
  } = useIDEStore();
  const { bookmarks, addBookmark, removeBookmark } = useExtensionsStore();
  const { breakpoints, toggleBreakpoint, status: debugStatus, callFrames } = useDebugStore();

  const resolvedPath = filePath || fileId || fileName;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const tabAbortRef = useRef<AbortController | null>(null);
  const lspAbortRef = useRef<AbortController | null>(null);

  const pieceTreeRef = useRef<PieceTreeBuffer>(new PieceTreeBuffer(content));
  const [cursorOffset, setCursorOffset] = useState(0);
  const [inlineEdit, setInlineEdit] = useState<InlineEditSelection | null>(null);
  const [ghostText, setGhostText] = useState('');
  const [completions, setCompletions] = useState<CompletionCandidate[]>([]);
  const [completionIdx, setCompletionIdx] = useState(0);
  const [blameLines, setBlameLines] = useState<GitBlameLine[]>([]);
  const [hoverInfo, setHoverInfo] = useState<{ line: number; display: string; documentation?: string } | null>(null);

  // Sync external content updates into PieceTreeBuffer & run lightweight/TS LSP diagnostics
  useEffect(() => {
    if (pieceTreeRef.current.getText() !== content) {
      pieceTreeRef.current = new PieceTreeBuffer(content);
    }
    const localDiags = computeLightweightDiagnostics(resolvedPath, content);
    updateDiagnosticsForFile(resolvedPath, localDiags);

    const isTsLike = /\.(ts|tsx|js|jsx|mts|cts)$/i.test(resolvedPath);
    if (workspaceMode !== 'local' || !isTsLike) return;

    const timer = setTimeout(async () => {
      if (lspAbortRef.current) lspAbortRef.current.abort();
      const ctrl = new AbortController();
      lspAbortRef.current = ctrl;
      try {
        const res = await fetch('/api/lsp/diagnostics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: resolvedPath, content }),
          signal: ctrl.signal,
        });
        if (!res.ok || ctrl.signal.aborted) return;
        const data = await res.json();
        if (Array.isArray(data.diagnostics)) {
          updateDiagnosticsForFile(resolvedPath, [...localDiags, ...data.diagnostics]);
        }
      } catch {
        // Keep lightweight diagnostics if aborted or offline
      }
    }, 320);

    return () => {
      clearTimeout(timer);
    };
  }, [fileId, content, resolvedPath, workspaceMode, updateDiagnosticsForFile]);

  // Handle cross-file go-to-definition / line jump requests
  useEffect(() => {
    if (!targetJump) return;
    if (targetJump.fileId !== fileId && targetJump.fileId !== resolvedPath) return;
    const offset = pieceTreeRef.current.getOffsetAt(targetJump.line, targetJump.column || 1);
    setCursorOffset(offset);
    setTimeout(() => {
      const ta = textareaRef.current;
      if (ta) {
        ta.focus();
        ta.selectionStart = offset;
        ta.selectionEnd = offset;
        const lh = Math.round((settings.fontSize || 14) * 1.55);
        ta.scrollTop = Math.max(0, (targetJump.line - 4) * lh);
        if (gutterRef.current) gutterRef.current.scrollTop = ta.scrollTop;
        if (overlayRef.current) overlayRef.current.scrollTop = ta.scrollTop;
      }
      clearTargetJump();
    }, 30);
  }, [targetJump, fileId, resolvedPath, settings.fontSize, clearTargetJump]);

  // Fetch GitLens blame in local mode
  useEffect(() => {
    if (workspaceMode !== 'local' || !isExtEnabled('eamodio.gitlens')) {
      setBlameLines([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/git/blame?path=${encodeURIComponent(resolvedPath)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d && Array.isArray(d.blame)) {
          setBlameLines(d.blame);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [resolvedPath, workspaceMode]);

  const lines = useMemo(() => content.split('\n'), [content]);

  const cursorPos = useMemo(() => {
    const before = content.slice(0, cursorOffset);
    const parts = before.split('\n');
    return {
      lineNumber: parts.length,
      column: (parts[parts.length - 1]?.length || 0) + 1,
    };
  }, [content, cursorOffset]);

  const getLanguage = (name: string) => {
    if (name.endsWith('.ts') || name.endsWith('.tsx')) return 'typescript';
    if (name.endsWith('.js') || name.endsWith('.jsx')) return 'javascript';
    if (name.endsWith('.json')) return 'json';
    if (name.endsWith('.css')) return 'css';
    if (name.endsWith('.html')) return 'html';
    if (name.endsWith('.md') || name.endsWith('.mdc')) return 'markdown';
    if (name.endsWith('.py')) return 'python';
    return 'plaintext';
  };

  // Debounced Cursor Tab ghost-text completion
  useEffect(() => {
    if (settings.cursorTabEnabled === false || cursorOffset === 0) {
      setGhostText('');
      return;
    }

    const prefix = content.slice(0, cursorOffset);
    const suffix = content.slice(cursorOffset);
    if (prefix.trim().length === 0) {
      setGhostText('');
      return;
    }

    const timer = setTimeout(async () => {
      if (tabAbortRef.current) tabAbortRef.current.abort();
      const ctrl = new AbortController();
      tabAbortRef.current = ctrl;

      const text = await requestCursorTabCompletion({
        prefix,
        suffix,
        language: getLanguage(fileName),
        filePath: resolvedPath,
        signal: ctrl.signal,
      });

      if (!ctrl.signal.aborted) {
        setGhostText(text);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
    };
  }, [content, cursorOffset, settings.cursorTabEnabled, fileName, resolvedPath]);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (gutterRef.current) gutterRef.current.scrollTop = ta.scrollTop;
    if (overlayRef.current) {
      overlayRef.current.scrollTop = ta.scrollTop;
      overlayRef.current.scrollLeft = ta.scrollLeft;
    }
  };

  const applyNewContent = useCallback(
    (nextText: string, nextCursor?: number) => {
      pieceTreeRef.current.replaceAll(nextText, true);
      updateFileContent(fileId, nextText);
      markTabModified(fileId, true);
      setGhostText('');
      if (nextCursor !== undefined) {
        setTimeout(() => {
          if (textareaRef.current) {
            textareaRef.current.selectionStart = nextCursor;
            textareaRef.current.selectionEnd = nextCursor;
            setCursorOffset(nextCursor);
          }
        }, 0);
      }
    },
    [fileId, updateFileContent, markTabModified]
  );

  const acceptCompletion = (item: CompletionCandidate) => {
    const start = cursorOffset - item.replaceLen;
    const next = content.slice(0, start) + item.insertText + content.slice(cursorOffset);
    setCompletions([]);
    applyNewContent(next, start + item.insertText.length);
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const pos = e.target.selectionStart || 0;
    pieceTreeRef.current.replaceAll(val, true);
    updateFileContent(fileId, val);
    markTabModified(fileId, true);
    setCursorOffset(pos);
    setGhostText('');

    const lineBefore = val.slice(0, pos).split('\n').pop() || '';
    const sug = getIntelliSenseSuggestions(lineBefore);
    setCompletions(sug);
    setCompletionIdx(0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = textareaRef.current;
    if (!ta) return;

    // Save (Cmd/Ctrl + S)
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      markTabModified(fileId, false);
      saveFileToDisk(fileId);
      return;
    }

    // Inline Edit (Cmd/Ctrl + K)
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      const selStart = ta.selectionStart || 0;
      const selEnd = ta.selectionEnd || 0;
      const startPos = pieceTreeRef.current.getPositionAt(selStart);
      const endPos = pieceTreeRef.current.getPositionAt(selEnd);
      const selected = content.slice(selStart, selEnd);

      if (selected.trim().length > 0) {
        setInlineEdit({
          startLine: startPos.lineNumber,
          startColumn: startPos.column,
          endLine: endPos.lineNumber,
          endColumn: endPos.column,
          text: selected,
        });
      } else {
        const lnText = pieceTreeRef.current.getLineContent(startPos.lineNumber);
        setInlineEdit({
          startLine: startPos.lineNumber,
          startColumn: 1,
          endLine: startPos.lineNumber,
          endColumn: lnText.length + 1,
          text: lnText,
        });
      }
      return;
    }

    // Toggle Bookmark (Ctrl+Alt+K)
    if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      const ln = cursorPos.lineNumber;
      const exists = bookmarks.some(
        (b) => (b.fileId === fileId || b.filePath === resolvedPath) && b.line === ln
      );
      if (exists) {
        removeBookmark(fileId, ln);
      } else {
        addBookmark(fileId, resolvedPath, ln, (lines[ln - 1] || '').trim().slice(0, 32) || `Line ${ln}`);
      }
      return;
    }

    // Toggle Breakpoint (F9)
    if (e.key === 'F9') {
      e.preventDefault();
      toggleBreakpoint(resolvedPath, cursorPos.lineNumber);
      return;
    }

    // LSP Go to Definition (F12)
    if (e.key === 'F12' && workspaceMode === 'local') {
      e.preventDefault();
      fetch('/api/lsp/definition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: resolvedPath,
          line: cursorPos.lineNumber,
          column: cursorPos.column,
          content,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.definition?.filePath) {
            jumpToLocation(d.definition.filePath, d.definition.line || 1, d.definition.column || 1);
          }
        })
        .catch(() => {});
      return;
    }

    // LSP Quick Info / Type Hover (F1)
    if (e.key === 'F1' && workspaceMode === 'local') {
      e.preventDefault();
      fetch('/api/lsp/hover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: resolvedPath,
          line: cursorPos.lineNumber,
          column: cursorPos.column,
          content,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.info?.display) {
            setHoverInfo({
              line: cursorPos.lineNumber,
              display: d.info.display,
              documentation: d.info.documentation,
            });
          } else {
            setHoverInfo(null);
          }
        })
        .catch(() => {});
      return;
    }

    // PieceTree Undo / Redo
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      const restored = e.shiftKey ? pieceTreeRef.current.redo() : pieceTreeRef.current.undo();
      if (restored !== null) {
        updateFileContent(fileId, restored);
        markTabModified(fileId, true);
      }
      return;
    }

    // Autocomplete Popup Navigation
    if (completions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCompletionIdx((i) => (i + 1) % completions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCompletionIdx((i) => (i - 1 + completions.length) % completions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        acceptCompletion(completions[completionIdx]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setCompletions([]);
        return;
      }
    }

    // Accept Cursor Tab Ghost Text
    if (e.key === 'Tab' && ghostText) {
      e.preventDefault();
      const pos = ta.selectionStart || 0;
      const next = content.slice(0, pos) + ghostText + content.slice(pos);
      applyNewContent(next, pos + ghostText.length);
      return;
    }

    // Normal Tab indentation
    if (e.key === 'Tab') {
      e.preventDefault();
      const indent = ' '.repeat(settings.tabSize || 2);
      const pos = ta.selectionStart || 0;
      const end = ta.selectionEnd || 0;
      const next = content.slice(0, pos) + indent + content.slice(end);
      applyNewContent(next, pos + indent.length);
      return;
    }

    if (e.key === 'Escape' && ghostText) {
      setGhostText('');
    }
  };

  const handleAcceptInlineEdit = (replacement: string) => {
    if (!inlineEdit) return;
    const startOffset = pieceTreeRef.current.getOffsetAt(inlineEdit.startLine, inlineEdit.startColumn);
    const endOffset = pieceTreeRef.current.getOffsetAt(inlineEdit.endLine, inlineEdit.endColumn);
    const next = pieceTreeRef.current.applyEdit(startOffset, endOffset - startOffset, replacement);
    updateFileContent(fileId, next);
    markTabModified(fileId, true);
    setInlineEdit(null);
  };

  const fileBookmarks = useMemo(
    () => bookmarks.filter((b) => b.fileId === fileId || b.filePath === resolvedPath),
    [bookmarks, fileId, resolvedPath]
  );

  const fileBreakpoints = useMemo(
    () => breakpoints[resolvedPath.replace(/\\/g, '/')] || [],
    [breakpoints, resolvedPath]
  );

  const pausedLine = useMemo(() => {
    if (debugStatus !== 'paused' || callFrames.length === 0) return null;
    const top = callFrames[0];
    if (top.filePath === resolvedPath || resolvedPath.endsWith('/' + top.filePath) || top.filePath.endsWith('/' + resolvedPath)) {
      return top.line;
    }
    return null;
  }, [debugStatus, callFrames, resolvedPath]);

  const activeBlame = useMemo(
    () => blameLines.find((b) => b.line === cursorPos.lineNumber),
    [blameLines, cursorPos.lineNumber]
  );

  const fontSize = settings.fontSize || 14;
  const lineHeight = Math.round(fontSize * 1.55);

  return (
    <div className="relative w-full h-full bg-[#0D1117] flex flex-col overflow-hidden">
      {inlineEdit && (
        <InlineEditWidget
          fileName={fileName}
          selection={inlineEdit}
          fullContent={content}
          onAccept={handleAcceptInlineEdit}
          onReject={() => setInlineEdit(null)}
        />
      )}

      {/* Piece-Tree Editor Main Area */}
      <div className="flex-1 flex min-h-0 relative font-mono">
        {/* Line Numbers + Breakpoint + Bookmark Gutter */}
        <div
          ref={gutterRef}
          className="w-16 bg-[#0D1117] border-r border-[#30363D]/60 py-4 overflow-hidden select-none shrink-0 text-right pr-2 text-[#6E7681]"
          style={{ fontSize: `${Math.max(11, fontSize - 2)}px`, lineHeight: `${lineHeight}px` }}
        >
          {lines.map((_, idx) => {
            const ln = idx + 1;
            const hasBookmark = fileBookmarks.some((b) => b.line === ln);
            const hasBreakpoint = fileBreakpoints.includes(ln);
            const isPaused = pausedLine === ln;
            const isCurrent = ln === cursorPos.lineNumber;
            return (
              <div
                key={ln}
                className={cn(
                  'flex items-center justify-end gap-1',
                  isPaused ? 'bg-amber-500/20 text-amber-300 font-bold' : isCurrent && 'text-[#C9D1D9] font-semibold'
                )}
                style={{ height: `${lineHeight}px` }}
              >
                <button
                  type="button"
                  onClick={() => toggleBreakpoint(resolvedPath, ln)}
                  title="Toggle Breakpoint (F9)"
                  className="w-3.5 h-3.5 flex items-center justify-center rounded-full hover:bg-red-500/20"
                >
                  <span
                    className={cn(
                      'w-2 h-2 rounded-full',
                      hasBreakpoint ? 'bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.8)]' : 'bg-transparent'
                    )}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (hasBookmark) removeBookmark(fileId, ln);
                    else addBookmark(fileId, resolvedPath, ln, (lines[idx] || '').trim().slice(0, 32) || `Line ${ln}`);
                  }}
                  title="Toggle Bookmark (Ctrl+Alt+K)"
                  className="flex items-center gap-1 cursor-pointer hover:text-white"
                >
                  <span
                    className={cn(
                      'w-1.5 h-2 rounded-[1px] shrink-0',
                      hasBookmark ? 'bg-blue-500 shadow-[0_0_6px_rgba(59,130,246,0.8)]' : 'bg-transparent'
                    )}
                  />
                  <span>{ln}</span>
                </button>
              </div>
            );
          })}
        </div>

        {/* Synchronized Overlay + Interactive Input Surface */}
        <div className="flex-1 relative min-w-0 overflow-hidden">
          {/* Visual Overlay: Better Comments, Color Swatches, GitLens Blame, Ghost Tab Completion */}
          <div
            ref={overlayRef}
            aria-hidden="true"
            className="absolute inset-0 py-4 px-4 overflow-hidden pointer-events-none whitespace-pre"
            style={{
              fontSize: `${fontSize}px`,
              lineHeight: `${lineHeight}px`,
              fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
            }}
          >
            {lines.map((lnText, idx) => {
              const ln = idx + 1;
              const isCurrent = ln === cursorPos.lineNumber;
              const isPaused = pausedLine === ln;
              const commentCls = getBetterCommentClass(lnText);
              const swatches = extractColorLiterals(lnText);
              const lineDiag = diagnostics.find((d) => d.filePath === resolvedPath && d.line === ln);
              const startIdx = lineDiag ? Math.max(0, Math.min(lineDiag.column - 1, lnText.length)) : 0;
              const endIdx = lineDiag
                ? Math.max(startIdx + 1, Math.min((lineDiag.endColumn || startIdx + 2) - 1, lnText.length))
                : 0;

              return (
                <div
                  key={ln}
                  className={cn(
                    'relative flex items-center',
                    isPaused ? 'bg-amber-500/15 -mx-4 px-4' : isCurrent && 'bg-white/[0.03] -mx-4 px-4'
                  )}
                  style={{ height: `${lineHeight}px` }}
                >
                  <span className={cn(commentCls || 'text-[#C9D1D9]')}>
                    {lineDiag && lnText.length > 0 ? (
                      <>
                        {lnText.slice(0, startIdx)}
                        <span
                          className={cn(
                            'underline decoration-wavy underline-offset-4',
                            lineDiag.severity === 'error' ? 'decoration-red-500' : 'decoration-amber-400'
                          )}
                        >
                          {lnText.slice(startIdx, endIdx) || ' '}
                        </span>
                        {lnText.slice(endIdx)}
                      </>
                    ) : (
                      lnText
                    )}
                    {isCurrent && ghostText && (
                      <span className="text-[#6E7681] italic opacity-75">{ghostText.split('\n')[0]}</span>
                    )}
                  </span>

                  {swatches.length > 0 && (
                    <span className="inline-flex items-center gap-1 ml-2">
                      {swatches.map((clr) => (
                        <span
                          key={clr}
                          className="inline-block w-2.5 h-2.5 rounded-[2px] border border-white/40"
                          style={{ backgroundColor: clr }}
                        />
                      ))}
                    </span>
                  )}

                  {isCurrent && activeBlame && isExtEnabled('eamodio.gitlens') && (
                    <span className="ml-6 text-[11px] text-[#6E7681] italic opacity-80">
                      {activeBlame.author}, {activeBlame.relativeTime} · {activeBlame.summary}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Transparent Editable Textarea bound to PieceTreeBuffer */}
          <textarea
            ref={textareaRef}
            value={content}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onScroll={syncScroll}
            onClick={(e) => {
              const offset = (e.target as HTMLTextAreaElement).selectionStart || 0;
              setCursorOffset(offset);
              setHoverInfo(null);
              if ((e.ctrlKey || e.metaKey) && workspaceMode === 'local') {
                const pos = pieceTreeRef.current.getPositionAt(offset);
                fetch('/api/lsp/definition', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ path: resolvedPath, line: pos.lineNumber, column: pos.column, content }),
                })
                  .then((r) => (r.ok ? r.json() : null))
                  .then((d) => {
                    if (d?.definition?.filePath) {
                      jumpToLocation(d.definition.filePath, d.definition.line || 1, d.definition.column || 1);
                    }
                  })
                  .catch(() => {});
              }
            }}
            onKeyUp={(e) => setCursorOffset((e.target as HTMLTextAreaElement).selectionStart || 0)}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            wrap={settings.wordWrap === 'on' ? 'soft' : 'off'}
            className="absolute inset-0 w-full h-full py-4 px-4 bg-transparent text-transparent caret-purple-400 resize-none outline-none overflow-auto whitespace-pre selection:bg-purple-500/30"
            style={{
              fontSize: `${fontSize}px`,
              lineHeight: `${lineHeight}px`,
              fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
            }}
          />

          {/* TypeScript LSP Quick Info Tooltip (F1) */}
          {hoverInfo && (
            <div className="absolute left-6 top-6 z-30 max-w-lg bg-[#090D11] border border-purple-500/40 rounded-lg shadow-2xl p-3 text-xs font-mono">
              <div className="flex items-center justify-between gap-4 text-[10px] text-[#8B949E] mb-1">
                <span>TypeScript Quick Info (Line {hoverInfo.line})</span>
                <button
                  type="button"
                  onClick={() => setHoverInfo(null)}
                  className="text-[#8B949E] hover:text-white"
                >
                  ESC
                </button>
              </div>
              <pre className="text-purple-200 whitespace-pre-wrap">{hoverInfo.display}</pre>
              {hoverInfo.documentation && (
                <p className="text-[#8B949E] font-sans mt-1.5 leading-snug">{hoverInfo.documentation}</p>
              )}
            </div>
          )}

          {/* IntelliSense Popup (Path / npm / Tailwind) */}
          {completions.length > 0 && (
            <div className="absolute left-6 bottom-6 z-30 w-80 max-h-56 overflow-y-auto bg-[#090D11] border border-[#30363D] rounded-xl shadow-2xl p-1 text-xs">
              <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-[#8B949E] border-b border-[#30363D]/60 mb-1">
                IntelliSense Suggestions (Tab/Enter)
              </div>
              {completions.map((item, i) => (
                <div
                  key={`${item.kind}-${item.label}`}
                  onMouseDown={(ev) => {
                    ev.preventDefault();
                    acceptCompletion(item);
                  }}
                  className={cn(
                    'px-2.5 py-1.5 rounded-md cursor-pointer flex items-center justify-between gap-2',
                    i === completionIdx ? 'bg-purple-600 text-white' : 'text-[#C9D1D9] hover:bg-white/5'
                  )}
                >
                  <span className="font-mono truncate">{item.label}</span>
                  <span className={cn('text-[10px] truncate', i === completionIdx ? 'text-white/80' : 'text-[#8B949E]')}>
                    {item.detail}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Piece-Tree Status Strip */}
      <div className="h-5 px-3 bg-[#010409] border-t border-[#30363D]/60 flex items-center justify-between text-[10px] font-mono text-[#8B949E] select-none shrink-0 gap-3">
        <div className="flex items-center gap-3 shrink-0">
          <span>Float PieceTree Engine (Code-OSS Buffer)</span>
          <span>Ln {cursorPos.lineNumber}, Col {cursorPos.column}</span>
        </div>
        <div className="flex items-center gap-3 truncate">
          {diagnostics.find((d) => d.filePath === resolvedPath && d.line === cursorPos.lineNumber) && (
            <span className="text-red-400 truncate max-w-md">
              {diagnostics.find((d) => d.filePath === resolvedPath && d.line === cursorPos.lineNumber)?.message}
            </span>
          )}
          {ghostText && <span className="text-purple-400 shrink-0">Tab to accept completion</span>}
          <span className="shrink-0">Ctrl+K Edit · F1 Type · F12 Def · F9 Breakpoint</span>
        </div>
      </div>
    </div>
  );
}
