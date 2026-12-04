import type {
  AgentClaim,
  BlockedClaim,
  CitationVerificationRecord,
  CorpusSection,
  VerifiedClaim,
} from '../types/lexforge';
import { normalizeText, normalizeWithOffsetMap } from './normalizer';

/**
 * Deterministic Citation Firewall.
 * Never calls AI. Normalizes quote identically to the corpus section, checks exact substring match,
 * and maps match indices back to original unmodified text character offsets.
 */
export function verifyQuoteAgainstSection(
  section: CorpusSection | undefined,
  exactQuote: string,
  timestamp: string = new Date().toISOString()
): CitationVerificationRecord {
  const sectionId = section?.id ?? 'unknown';

  if (!section) {
    return {
      verified: false,
      section_id: sectionId,
      exact_quote: exactQuote,
      charStart: null,
      charEnd: null,
      timestamp,
      reason: `Referenced section "${sectionId}" does not exist in the active corpus.`,
    };
  }

  if (!section.originalText || section.originalText.trim().length === 0) {
    return {
      verified: false,
      section_id: section.id,
      exact_quote: exactQuote,
      charStart: null,
      charEnd: null,
      timestamp,
      reason: `Section "${section.id}" (${section.sectionRef}) has status NEEDS OFFICIAL TEXT and cannot be cited.`,
    };
  }

  const normalizedQuote = normalizeText(exactQuote);
  if (!normalizedQuote || normalizedQuote.length < 3) {
    return {
      verified: false,
      section_id: section.id,
      exact_quote: exactQuote,
      charStart: null,
      charEnd: null,
      timestamp,
      reason: 'Quote is empty or too short (minimum 3 normalized characters required).',
    };
  }

  const { normalized, origStartMap, origEndMap } = normalizeWithOffsetMap(
    section.originalText
  );

  const matchIndex = normalized.indexOf(normalizedQuote);
  if (matchIndex === -1) {
    return {
      verified: false,
      section_id: section.id,
      exact_quote: exactQuote,
      charStart: null,
      charEnd: null,
      timestamp,
      reason: `Exact quote not found in normalized text of ${section.framework} ${section.sectionRef} (${section.id}).`,
    };
  }

  const normEndIdx = matchIndex + normalizedQuote.length - 1;
  const charStart = origStartMap[matchIndex] ?? 0;
  const charEnd = origEndMap[normEndIdx] ?? section.originalText.length;

  return {
    verified: true,
    section_id: section.id,
    exact_quote: exactQuote,
    charStart,
    charEnd,
    timestamp,
  };
}

export function verifyCitationById(
  sectionId: string,
  exactQuote: string,
  corpus: CorpusSection[],
  timestamp: string = new Date().toISOString()
): CitationVerificationRecord {
  const section = corpus.find((s) => s.id === sectionId);
  if (!section) {
    return {
      verified: false,
      section_id: sectionId,
      exact_quote: exactQuote,
      charStart: null,
      charEnd: null,
      timestamp,
      reason: `Section ID "${sectionId}" was not found in corpus.`,
    };
  }
  return verifyQuoteAgainstSection(section, exactQuote, timestamp);
}

export interface BatchAuditResult {
  verified: VerifiedClaim[];
  blocked: BlockedClaim[];
}

export function auditClaimsBatch(
  claims: AgentClaim[],
  corpus: CorpusSection[],
  retryAttempted: boolean,
  isSimulated: boolean = false
): BatchAuditResult {
  const verified: VerifiedClaim[] = [];
  const blocked: BlockedClaim[] = [];

  for (const item of claims) {
    const record = verifyCitationById(item.section_id, item.exact_quote, corpus);
    if (record.verified) {
      verified.push({
        ...item,
        verification: record,
        isSimulated,
      });
    } else {
      blocked.push({
        ...item,
        verification: record,
        retryAttempted,
        isSimulated,
      });
    }
  }

  return { verified, blocked };
}
