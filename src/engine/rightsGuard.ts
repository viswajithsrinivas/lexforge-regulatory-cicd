import type {
  ArchitectureControl,
  CorpusSection,
  RightRegistryEntry,
  RightsGuardCheckResult,
  RightsGuardReport,
  VerifiedArchitectureControl,
} from '../types/lexforge';
import { verifyCitationById } from './citationFirewall';
import {
  convertDeadlineToHours,
  extractAllDeadlinesFromText,
  extractDeadlineFromQuote,
  normalizeText,
} from './normalizer';

/**
 * Re-verifies a single Rights Registry entry against the corpus using the deterministic Citation Firewall.
 * Automatically updates deadline ONLY if the verified quote itself contains a concrete timeframe; otherwise null.
 */
export function evaluateRightRegistryEntry(
  entry: RightRegistryEntry,
  corpus: CorpusSection[]
): RightRegistryEntry {
  const verification = verifyCitationById(
    entry.source_section_id,
    entry.verified_quote,
    corpus
  );

  const parsedDeadline = verification.verified
    ? extractDeadlineFromQuote(entry.verified_quote)
    : null;

  return {
    ...entry,
    deadline: parsedDeadline ? parsedDeadline.raw : null,
    verification,
  };
}

function splitSentencesForComparison(text: string): string[] {
  return text
    .split(/(?<!\bArt|\bSec|\bNo|\bReg)[.;]\s+|\n+/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
}

function getModifiedOrAddedSentences(
  baselineText: string,
  amendedText: string
): string[] {
  const baselineNormSet = new Set(
    splitSentencesForComparison(baselineText).map((s) => normalizeText(s))
  );
  return splitSentencesForComparison(amendedText).filter(
    (s) => !baselineNormSet.has(normalizeText(s))
  );
}

const WEAKENING_CLAUSE_REGEX =
  /\b(need\s+not|not\s+required\s+to|no\s+obligation\s+to|exempt(?:ed)?\s+from|waive[ds]?|waiver|repeal(?:ed)?|omit(?:ted)?|abolish(?:ed)?|suspend(?:ed)?|shall\s+not\s+(?:erase|notify|delete|comply)|may\s+refuse(?:\s+to\s+(?:erase|delete|notify))?|indefinitely|sole\s+discretion|at\s+(?:its|the\s+controller'?s)\s+discretion|may\s+delay|unilateral(?:ly)?\s+delay|business\s+convenience|commercially\s+(?:in)?convenient|optional|discretionary)\b/i;

export interface AmendmentRightWeakeningCheck {
  right_id: string;
  weakened: boolean;
  reasons: string[];
  effectiveRight: RightRegistryEntry;
}

/**
 * Deterministically checks whether an amended corpus section weakens a baseline verified right
 * or relaxes its statutory deadline (e.g., 72 hours -> 168 hours, or injecting delay/exemption clauses).
 * Also adapts `effectiveRight` if a deadline was tightened (e.g., 72 hours -> 24 hours).
 */
export function checkRightAgainstAmendedSection(
  baselineRight: RightRegistryEntry,
  baselineCorpus: CorpusSection[],
  amendedCorpus: CorpusSection[]
): AmendmentRightWeakeningCheck {
  const baselineVerified = evaluateRightRegistryEntry(baselineRight, baselineCorpus);
  if (!baselineVerified.verification.verified) {
    return {
      right_id: baselineRight.right_id,
      weakened: false,
      reasons: [],
      effectiveRight: evaluateRightRegistryEntry(baselineRight, amendedCorpus),
    };
  }

  const origSec = baselineCorpus.find((s) => s.id === baselineRight.source_section_id);
  const amendedSec = amendedCorpus.find((s) => s.id === baselineRight.source_section_id);

  if (!origSec || !amendedSec || !amendedSec.isSimulatedAmendment) {
    return {
      right_id: baselineRight.right_id,
      weakened: false,
      reasons: [],
      effectiveRight: evaluateRightRegistryEntry(baselineVerified, amendedCorpus),
    };
  }

  const baselineText = origSec.originalText;
  const amendedText = amendedSec.originalText;
  const reasons: string[] = [];

  const modifiedSentences = getModifiedOrAddedSentences(baselineText, amendedText);
  const baselineDeadline = baselineVerified.deadline
    ? extractDeadlineFromQuote(baselineVerified.deadline)
    : null;

  const origAllDeadlines = extractAllDeadlinesFromText(baselineText);
  const amendedAllDeadlines = extractAllDeadlinesFromText(amendedText);
  const modifiedDeadlines = modifiedSentences.flatMap((s) =>
    extractAllDeadlinesFromText(s)
  );

  // 1. Check deadline relaxation (e.g. 72 hours -> 168 hours)
  if (baselineDeadline) {
    const weakerModified = modifiedDeadlines.find(
      (d) => d.hoursEquivalent > baselineDeadline.hoursEquivalent
    );
    const maxOrigHours = origAllDeadlines.reduce(
      (max, d) => Math.max(max, d.hoursEquivalent),
      baselineDeadline.hoursEquivalent
    );
    const weakerOverall = amendedAllDeadlines.find(
      (d) =>
        d.hoursEquivalent > baselineDeadline.hoursEquivalent &&
        d.hoursEquivalent > maxOrigHours
    );
    const weakenedDl = weakerModified || weakerOverall;

    if (weakenedDl) {
      reasons.push(
        `Right "${baselineRight.right_id}" (${baselineRight.label}) weakened: amended ${amendedSec.framework} ${amendedSec.sectionRef} extends mandatory deadline from ${baselineDeadline.raw} (${baselineDeadline.hoursEquivalent}h) to ${weakenedDl.raw} (${weakenedDl.hoursEquivalent}h).`
      );
    } else if (amendedAllDeadlines.length === 0) {
      reasons.push(
        `Right "${baselineRight.right_id}" (${baselineRight.label}) weakened: amended ${amendedSec.framework} ${amendedSec.sectionRef} removes the mandatory ${baselineDeadline.raw} deadline.`
      );
    }
  } else {
    // Baseline had no numeric deadline (e.g., "without undue delay"); flag newly injected long delay windows (>= 24h)
    const injectedDelay = modifiedDeadlines.find((d) => d.hoursEquivalent >= 24);
    if (injectedDelay) {
      reasons.push(
        `Right "${baselineRight.right_id}" (${baselineRight.label}) weakened: amended ${amendedSec.framework} ${amendedSec.sectionRef} introduces a delay period (${injectedDelay.raw}) where immediate/without-undue-delay compliance is required.`
      );
    }
  }

  // 2. Check newly added or modified sentences for right-weakening phrases (exemption, waiver, refusal, discretion)
  for (const sent of modifiedSentences) {
    const m = sent.match(WEAKENING_CLAUSE_REGEX);
    if (m) {
      reasons.push(
        `Right "${baselineRight.right_id}" (${baselineRight.label}) weakened: amended ${amendedSec.framework} ${amendedSec.sectionRef} introduces weakening language ("${m[0]}") in "${sent.slice(0, 140)}${sent.length > 140 ? '...' : ''}".`
      );
      break;
    }
  }

  // 3. Check whether baseline quote still verifies or was tightened vs deleted
  const directCheck = verifyCitationById(
    baselineVerified.source_section_id,
    baselineVerified.verified_quote,
    amendedCorpus
  );

  let effectiveRight: RightRegistryEntry = baselineVerified;

  if (directCheck.verified) {
    effectiveRight = {
      ...baselineVerified,
      verification: directCheck,
    };
  } else {
    // Look for a modified sentence that tightened or preserved the deadline without weakening
    const tightenedCandidate =
      reasons.length === 0 && baselineDeadline
        ? modifiedSentences.find((s) => {
            const dls = extractAllDeadlinesFromText(s);
            return (
              dls.length > 0 &&
              dls.every((d) => d.hoursEquivalent <= baselineDeadline.hoursEquivalent) &&
              !WEAKENING_CLAUSE_REGEX.test(s)
            );
          })
        : undefined;

    if (tightenedCandidate) {
      effectiveRight = evaluateRightRegistryEntry(
        {
          ...baselineVerified,
          verified_quote: tightenedCandidate,
        },
        amendedCorpus
      );
    } else if (reasons.length === 0) {
      reasons.push(
        `Right "${baselineRight.right_id}" (${baselineRight.label}) weakened or omitted: amended ${amendedSec.framework} ${amendedSec.sectionRef} removed or altered the registered statutory clause ("${baselineVerified.verified_quote.slice(0, 120)}${baselineVerified.verified_quote.length > 120 ? '...' : ''}").`
      );
      effectiveRight = {
        ...baselineVerified,
        verification: directCheck,
      };
    }
  }

  return {
    right_id: baselineRight.right_id,
    weakened: reasons.length > 0,
    reasons,
    effectiveRight,
  };
}

export function evaluateRightsWeakeningUnderAmendments(
  baselineRights: RightRegistryEntry[],
  baselineCorpus: CorpusSection[],
  amendedCorpus: CorpusSection[]
): {
  effectiveRights: RightRegistryEntry[];
  weakeningViolations: Map<string, string[]>;
} {
  const effectiveRights: RightRegistryEntry[] = [];
  const weakeningViolations = new Map<string, string[]>();

  for (const r of baselineRights) {
    const check = checkRightAgainstAmendedSection(r, baselineCorpus, amendedCorpus);
    effectiveRights.push(check.effectiveRight);
    if (check.weakened && check.reasons.length > 0) {
      weakeningViolations.set(r.right_id, check.reasons);
    }
  }

  return { effectiveRights, weakeningViolations };
}

export interface RightsGuardEvaluation {
  report: RightsGuardReport;
  verifiedControls: VerifiedArchitectureControl[];
  blockedControlCitations: Array<{
    control_id: string;
    section_id: string;
    exact_quote: string;
    reason: string;
  }>;
}

/**
 * Deterministic Mandatory-Rights Guard.
 * Never trusts any boolean from Gemini. Checks for EVERY valid registry entry:
 *  (a) at least one control exists with that right_id
 *  (b) control_type matches required_control_type
 *  (c) if the registry entry has a deadline, the control deadline equals or is stricter than it
 *  (d) the control's citations exist and pass the Citation Firewall
 *  (e) under an amendment simulation, no registered right or its deadline was weakened
 */
export function evaluateArchitectureAgainstRights(
  controls: ArchitectureControl[],
  rightsRegistry: RightRegistryEntry[],
  corpus: CorpusSection[],
  revisionCount: number,
  weakeningViolations?: Map<string, string[]>
): RightsGuardEvaluation {
  const checkedAt = new Date().toISOString();
  const validRights = rightsRegistry.filter(
    (r) => r.verification.verified || Boolean(weakeningViolations?.has(r.right_id))
  );
  const invalidRights = rightsRegistry.filter(
    (r) => !r.verification.verified && !weakeningViolations?.has(r.right_id)
  );

  const blockedControlCitations: RightsGuardEvaluation['blockedControlCitations'] = [];
  const verifiedControls: VerifiedArchitectureControl[] = [];

  for (const ctrl of controls) {
    const citeRecords = (ctrl.cites || []).map((cite) =>
      verifyCitationById(cite.section_id, cite.exact_quote, corpus, checkedAt)
    );

    for (const rec of citeRecords) {
      if (!rec.verified) {
        blockedControlCitations.push({
          control_id: ctrl.control_id,
          section_id: rec.section_id,
          exact_quote: rec.exact_quote,
          reason: rec.reason || 'Citation Firewall verification failed.',
        });
      }
    }

    verifiedControls.push({
      ...ctrl,
      verifiedCitations: citeRecords,
    });
  }

  const results: RightsGuardCheckResult[] = [];
  const failureSummary: string[] = [];

  if (validRights.length === 0) {
    failureSummary.push(
      'No verified mandatory rights in Rights Registry. At least one verified statutory right is required for Rights Guard verification.'
    );
  }

  for (const invalid of invalidRights) {
    failureSummary.push(
      `Registry entry "${invalid.right_id}" is INVALID (${invalid.verification.reason || 'unverified quote'}) and cannot be used.`
    );
  }

  for (const right of validRights) {
    const reasons: string[] = [];

    const weakenReasons = weakeningViolations?.get(right.right_id) || [];
    if (weakenReasons.length > 0) {
      reasons.push(...weakenReasons);
    }

    const matchingById = verifiedControls.filter((c) => c.right_id === right.right_id);

    // (a) at least one control exists with that right_id
    if (matchingById.length === 0) {
      reasons.push(
        `Missing control for mandatory right "${right.right_id}" (${right.label}).`
      );
    }

    // (b) control_type matches required_control_type
    const matchingType = matchingById.filter(
      (c) => c.control_type === right.required_control_type
    );
    if (matchingById.length > 0 && matchingType.length === 0) {
      reasons.push(
        `Control(s) for "${right.right_id}" must use required_control_type "${right.required_control_type}", found "${matchingById.map((c) => c.control_type).join(', ')}".`
      );
    }

    // (c) deadline check if registry entry has a deadline
    const requiredDeadline = right.deadline
      ? extractDeadlineFromQuote(right.deadline)
      : null;

    let deadlineSatisfiedControls = matchingType;
    if (requiredDeadline && matchingType.length > 0) {
      deadlineSatisfiedControls = matchingType.filter((c) => {
        const ctrlHours = convertDeadlineToHours(c.deadline_value, c.deadline_unit);
        return ctrlHours !== null && ctrlHours <= requiredDeadline.hoursEquivalent;
      });

      if (deadlineSatisfiedControls.length === 0) {
        const foundDeadlines = matchingType
          .map((c) =>
            c.deadline_value && c.deadline_unit
              ? `${c.deadline_value} ${c.deadline_unit}`
              : 'none'
          )
          .join(', ');
        reasons.push(
          `Deadline violation for "${right.right_id}" (${right.label}): requires <= ${requiredDeadline.raw}, but architecture specified [${foundDeadlines}].`
        );
      }
    }

    // (d) citations pass Citation Firewall
    const fullyVerifiedControls = deadlineSatisfiedControls.filter(
      (c) =>
        c.verifiedCitations.length > 0 &&
        c.verifiedCitations.every((vc) => vc.verified)
    );

    if (deadlineSatisfiedControls.length > 0 && fullyVerifiedControls.length === 0) {
      reasons.push(
        `Citation Firewall rejected citation(s) on control for "${right.right_id}". Every control must cite at least one verified verbatim statute quote.`
      );
    }

    const passed = reasons.length === 0;
    if (!passed) {
      failureSummary.push(...reasons);
    }

    results.push({
      right_id: right.right_id,
      passed,
      reasons,
      matchedControlIds: passed ? fullyVerifiedControls.map((c) => c.control_id) : [],
    });
  }

  const allControlsPassCitations =
    verifiedControls.length > 0 &&
    verifiedControls.every(
      (c) =>
        c.verifiedCitations.length > 0 &&
        c.verifiedCitations.every((vc) => vc.verified)
    );

  if (!allControlsPassCitations && blockedControlCitations.length > 0) {
    failureSummary.push(
      `${blockedControlCitations.length} control citation(s) failed Citation Firewall verification.`
    );
  }

  const passed =
    validRights.length > 0 &&
    results.length > 0 &&
    results.every((r) => r.passed) &&
    allControlsPassCitations;

  return {
    report: {
      passed,
      checkedAt,
      revisionCount,
      results,
      failureSummary: Array.from(new Set(failureSummary)),
    },
    verifiedControls: passed ? verifiedControls : [],
    blockedControlCitations,
  };
}
