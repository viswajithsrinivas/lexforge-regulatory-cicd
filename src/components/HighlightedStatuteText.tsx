import type { CitationVerificationRecord } from '../types/lexforge';

interface HighlightedStatuteTextProps {
  originalText: string;
  highlights: Array<{
    charStart: number | null;
    charEnd: number | null;
    label?: string;
  }>;
  emptyPlaceholder?: string;
}

export function HighlightedStatuteText({
  originalText,
  highlights,
  emptyPlaceholder = 'NEEDS OFFICIAL TEXT — No statute text pasted yet.',
}: HighlightedStatuteTextProps) {
  if (!originalText || originalText.trim().length === 0) {
    return (
      <div className="p-3 rounded border border-amber-500/30 bg-amber-500/5 text-xs text-amber-300 font-mono">
        {emptyPlaceholder}
      </div>
    );
  }

  const validSpans = highlights
    .filter(
      (h): h is { charStart: number; charEnd: number; label?: string } =>
        h.charStart !== null &&
        h.charEnd !== null &&
        h.charStart >= 0 &&
        h.charEnd > h.charStart &&
        h.charEnd <= originalText.length
    )
    .sort((a, b) => a.charStart - b.charStart);

  if (validSpans.length === 0) {
    return (
      <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-300 bg-[#070B14] border border-slate-800 rounded p-3">
        {originalText}
      </pre>
    );
  }

  // Merge overlapping spans so React renders clean non-overlapping <mark> blocks
  const merged: Array<{ start: number; end: number; labels: string[] }> = [];
  for (const span of validSpans) {
    const last = merged[merged.length - 1];
    if (last && span.charStart <= last.end) {
      last.end = Math.max(last.end, span.charEnd);
      if (span.label && !last.labels.includes(span.label)) {
        last.labels.push(span.label);
      }
    } else {
      merged.push({
        start: span.charStart,
        end: span.charEnd,
        labels: span.label ? [span.label] : [],
      });
    }
  }

  const nodes: Array<{ text: string; highlighted: boolean; label?: string }> = [];
  let cursor = 0;
  for (const seg of merged) {
    if (seg.start > cursor) {
      nodes.push({
        text: originalText.slice(cursor, seg.start),
        highlighted: false,
      });
    }
    nodes.push({
      text: originalText.slice(seg.start, seg.end),
      highlighted: true,
      label: seg.labels.join(', '),
    });
    cursor = seg.end;
  }
  if (cursor < originalText.length) {
    nodes.push({
      text: originalText.slice(cursor),
      highlighted: false,
    });
  }

  return (
    <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-300 bg-[#070B14] border border-slate-800 rounded p-3">
      {nodes.map((n, idx) =>
        n.highlighted ? (
          <mark
            key={idx}
            title={n.label ? `Verified citation (${n.label})` : 'Verified citation'}
            className="bg-emerald-500/25 text-emerald-200 border-b border-emerald-400 px-0.5 rounded-xs"
          >
            {n.text}
          </mark>
        ) : (
          <span key={idx}>{n.text}</span>
        )
      )}
    </pre>
  );
}

export function verificationSpanFromRecord(
  rec: CitationVerificationRecord,
  label?: string
) {
  return {
    charStart: rec.charStart,
    charEnd: rec.charEnd,
    label,
  };
}
