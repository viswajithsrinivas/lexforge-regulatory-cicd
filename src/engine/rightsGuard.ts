import type {
  ArchitectureControl,
  CorpusSection,
  RightRegistryEntry,
  RightsGuardCheckResult,
  RightsGuardReport,
  VerifiedArchitectureControl,
} from '../types/lexforge';
import { verifyCitationById } from './citationFirewall';
import { convertDeadlineToHours, extractDeadlineFromQuote } from './normalizer';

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
 */
export function evaluateArchitectureAgainstRights(
  controls: ArchitectureControl[],
  rightsRegistry: RightRegistryEntry[],
  corpus: CorpusSection[],
  revisionCount: number
): RightsGuardEvaluation {
  const checkedAt = new Date().toISOString();
  const validRights = rightsRegistry.filter((r) => r.verification.verified);
  const invalidRights = rightsRegistry.filter((r) => !r.verification.verified);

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
          `Deadline violation for "${right.right_id}": requires <= ${requiredDeadline.raw}, but architecture specified [${foundDeadlines}].`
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
      matchedControlIds: fullyVerifiedControls.map((c) => c.control_id),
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
