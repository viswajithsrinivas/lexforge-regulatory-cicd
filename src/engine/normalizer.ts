import type { CorpusSection, CorpusSourceType } from '../types/lexforge';

export interface NormalizedMapResult {
  normalized: string;
  origStartMap: number[];
  origEndMap: number[];
}

function normalizeChar(ch: string): string {
  switch (ch) {
    case '\u2018':
    case '\u2019':
    case '\u201A':
    case '\u201B':
      return "'";
    case '\u201C':
    case '\u201D':
    case '\u201E':
    case '\u201F':
      return '"';
    case '\u2012':
    case '\u2013':
    case '\u2014':
    case '\u2015':
    case '\u2212':
      return '-';
    case '\u00A0':
      return ' ';
    default:
      return ch;
  }
}

function isWhitespace(ch: string): boolean {
  return /\s/.test(ch) || ch === '\u00A0';
}

/**
 * Normalizes legal text (lowercase, collapsed whitespace, curly quotes and dashes normalized)
 * while preserving a character-level index mapping back to the original unmodified string.
 */
export function normalizeWithOffsetMap(original: string): NormalizedMapResult {
  const normChars: string[] = [];
  const origStartMap: number[] = [];
  const origEndMap: number[] = [];

  let pendingSpace = false;

  for (let i = 0; i < original.length; i++) {
    const raw = original[i];
    if (isWhitespace(raw)) {
      if (normChars.length > 0) {
        pendingSpace = true;
      }
      continue;
    }

    if (pendingSpace) {
      normChars.push(' ');
      origStartMap.push(i);
      origEndMap.push(i);
      pendingSpace = false;
    }

    const mapped = normalizeChar(raw).toLowerCase();
    for (let k = 0; k < mapped.length; k++) {
      normChars.push(mapped[k]);
      origStartMap.push(i);
      origEndMap.push(i + 1);
    }
  }

  return {
    normalized: normChars.join(''),
    origStartMap,
    origEndMap,
  };
}

export function normalizeText(text: string): string {
  return normalizeWithOffsetMap(text).normalized;
}

export interface ParsedDeadline {
  raw: string;
  value: number;
  unit: 'minutes' | 'hours' | 'days';
  hoursEquivalent: number;
}

export function convertDeadlineToHours(
  value: number | null,
  unit: 'minutes' | 'hours' | 'days' | null
): number | null {
  if (value === null || unit === null || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  if (unit === 'minutes') return value / 60;
  if (unit === 'hours') return value;
  if (unit === 'days') return value * 24;
  return null;
}

function parseDeadlineMatch(rawValue: string, rawUnit: string): ParsedDeadline | null {
  const value = Number(rawValue);
  if (!Number.isFinite(value) || value <= 0) return null;

  const unit: ParsedDeadline['unit'] = rawUnit.startsWith('minute')
    ? 'minutes'
    : rawUnit.startsWith('hour')
      ? 'hours'
      : 'days';

  const hoursEquivalent = convertDeadlineToHours(value, unit);
  if (hoursEquivalent === null) return null;

  return {
    raw: `${value} ${unit}`,
    value,
    unit,
    hoursEquivalent,
  };
}

/**
 * Extracts a numeric statutory deadline ONLY if the quote itself explicitly contains one.
 * Returns null if no concrete numeric timeframe appears in the quote.
 */
export function extractDeadlineFromQuote(quote: string): ParsedDeadline | null {
  if (!quote || !quote.trim()) return null;
  const normalized = normalizeText(quote);

  const match = normalized.match(
    /\b(\d+(?:\.\d+)?)\s+(minute|minutes|hour|hours|day|days)\b/
  );
  return match ? parseDeadlineMatch(match[1], match[2]) : null;
}

/**
 * Extracts all numeric statutory deadlines appearing in arbitrary statute text.
 */
export function extractAllDeadlinesFromText(text: string): ParsedDeadline[] {
  if (!text || !text.trim()) return [];
  const normalized = normalizeText(text);
  const regex = /\b(\d+(?:\.\d+)?)\s+(minute|minutes|hour|hours|day|days)\b/g;
  const results: ParsedDeadline[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(normalized)) !== null) {
    const parsed = parseDeadlineMatch(match[1], match[2]);
    if (parsed) results.push(parsed);
  }
  return results;
}

export interface CorpusSplitMetadata {
  framework: string;
  jurisdiction: string;
  instrument: string;
  officialSourceUrl: string;
  publicationDate: string;
  commencementStatus: string;
  effectiveDate: string;
  sourceType: CorpusSourceType;
}

const HEADING_REGEX =
  /^(?:(Article|Art\.?|Section|Sec\.?)\s+([0-9]+[A-Za-z0-9.\-()]*(?:\([0-9A-Za-z]+\))?|[IVXLCDM]+))(?:\s*[:.\-–—]\s*(.*))?$/i;

/**
 * Splits a raw uploaded or pasted regulatory corpus into individual section records
 * using headings like "Article X" or "Section X", preserving exact original text untouched.
 */
export function splitCorpusByHeadings(
  rawText: string,
  meta: CorpusSplitMetadata
): CorpusSection[] {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const sections: Array<{
    sectionRef: string;
    title: string;
    lines: string[];
  }> = [];

  let current: { sectionRef: string; title: string; lines: string[] } | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    const match = trimmed.match(HEADING_REGEX);
    if (match) {
      if (current && current.lines.join('\n').trim().length > 0) {
        sections.push(current);
      }
      const kind = match[1].toLowerCase().startsWith('art') ? 'Article' : 'Section';
      const num = match[2].trim();
      const title = (match[3] || '').trim();
      current = {
        sectionRef: `${kind} ${num}`,
        title: title || `${kind} ${num}`,
        lines: [line],
      };
    } else {
      if (!current) {
        current = {
          sectionRef: 'Preamble / Section 1',
          title: 'Uploaded Statutory Text',
          lines: [],
        };
      }
      current.lines.push(line);
    }
  }

  if (current && current.lines.join('\n').trim().length > 0) {
    sections.push(current);
  }

  const slugBase = meta.framework
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'user-corpus';

  return sections.map((sec, idx) => {
    const originalText = sec.lines.join('\n').trim();
    const normalizedText = normalizeText(originalText);
    const refSlug = sec.sectionRef
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return {
      id: `${meta.sourceType}-${slugBase}-${refSlug}-${idx + 1}`,
      framework: meta.framework.trim() || 'User Framework',
      jurisdiction: meta.jurisdiction.trim() || 'Unspecified',
      instrument: meta.instrument.trim() || 'Uploaded Legal Instrument',
      sectionRef: sec.sectionRef,
      title: sec.title,
      originalText,
      normalizedText,
      officialSourceUrl: meta.officialSourceUrl.trim() || 'Not entered',
      publicationDate: meta.publicationDate.trim() || 'Not entered',
      commencementStatus: meta.commencementStatus.trim() || 'Not entered',
      effectiveDate: meta.effectiveDate.trim() || 'Not entered',
      sourceType: meta.sourceType,
      status: originalText.length > 0 ? 'READY' : 'NEEDS OFFICIAL TEXT',
    };
  });
}
