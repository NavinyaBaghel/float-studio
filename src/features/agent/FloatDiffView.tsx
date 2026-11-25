import React, { useMemo } from 'react';
import { cn } from '../../lib/utils';

interface DiffLine {
  type: 'context' | 'add' | 'remove';
  oldLine?: number;
  newLine?: number;
  text: string;
}

function computeLineDiff(original: string, modified: string): DiffLine[] {
  const a = original ? original.split('\n') : [];
  const b = modified ? modified.split('\n') : [];

  // Guard huge files cleanly
  if (a.length * b.length > 250000) {
    const out: DiffLine[] = [];
    a.forEach((line, idx) => out.push({ type: 'remove', oldLine: idx + 1, text: line }));
    b.forEach((line, idx) => out.push({ type: 'add', newLine: idx + 1, text: line }));
    return out;
  }

  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));

  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = 1 + dp[i + 1][j + 1];
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      result.push({ type: 'context', oldLine: i + 1, newLine: j + 1, text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'remove', oldLine: i + 1, text: a[i] });
      i++;
    } else {
      result.push({ type: 'add', newLine: j + 1, text: b[j] });
      j++;
    }
  }
  while (i < n) {
    result.push({ type: 'remove', oldLine: i + 1, text: a[i] });
    i++;
  }
  while (j < m) {
    result.push({ type: 'add', newLine: j + 1, text: b[j] });
    j++;
  }
  return result;
}

export function FloatDiffView({
  original,
  modified,
}: {
  original: string;
  modified: string;
}) {
  const lines = useMemo(() => computeLineDiff(original, modified), [original, modified]);

  return (
    <div className="h-full w-full overflow-auto bg-[#0D1117] font-mono text-xs leading-5">
      {lines.length === 0 ? (
        <div className="p-6 text-[#8B949E] italic">No content changes.</div>
      ) : (
        <div className="min-w-max">
          {lines.map((line, idx) => (
            <div
              key={idx}
              className={cn(
                'flex items-stretch px-2',
                line.type === 'add'
                  ? 'bg-emerald-500/15 text-emerald-200'
                  : line.type === 'remove'
                  ? 'bg-red-500/15 text-red-200'
                  : 'text-[#C9D1D9] hover:bg-white/[0.02]'
              )}
            >
              <span className="w-10 text-right pr-2 select-none text-[#6E7681] shrink-0">
                {line.oldLine ?? ''}
              </span>
              <span className="w-10 text-right pr-2 select-none text-[#6E7681] shrink-0 border-r border-[#30363D]/60">
                {line.newLine ?? ''}
              </span>
              <span className="w-5 text-center select-none shrink-0 font-bold">
                {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
              </span>
              <span className="whitespace-pre pr-4">{line.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
