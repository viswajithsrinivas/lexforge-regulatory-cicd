import type {
  AmendmentDiff,
  ChangedObligationDiff,
  ConflictDiffChange,
  ConflictFinding,
  CorpusSection,
  PipelineRunOutput,
  RewrittenControlDiff,
  VerifiedArchitectureControl,
  WordDiffToken,
} from '../types/lexforge';
import { normalizeText } from './normalizer';

/**
 * Derives an execution-ready corpus view without EVER overwriting `originalText` or `normalizedText`.
 * When `useHypothetical` is true, any section with a stored `hypotheticalText` exposes that
 * hypothetical text to the pipeline & Citation Firewall while keeping the immutable original intact.
 */
export function resolveCorpusForExecution(
  corpus: CorpusSection[],
  useHypothetical: boolean
): CorpusSection[] {
  if (!useHypothetical) {
    return corpus.map((sec) => ({
      ...sec,
      isSimulatedAmendment: false,
      baselineOriginalText: undefined,
    }));
  }

  return corpus.map((sec) => {
    if (
      sec.isSimulatedAmendment &&
      sec.hypotheticalText &&
      sec.hypotheticalText.trim().length > 0
    ) {
      return {
        ...sec,
        baselineOriginalText: sec.originalText,
        originalText: sec.hypotheticalText,
        normalizedText:
          sec.hypotheticalNormalizedText || normalizeText(sec.hypotheticalText),
        status: 'READY' as const,
        isSimulatedAmendment: true,
      };
    }
    return {
      ...sec,
      baselineOriginalText: undefined,
    };
  });
}

/**
 * Deterministic token-level LCS diff preserving whitespace & word boundaries so UI can highlight changed words.
 */
export function computeWordDiff(
  beforeText: string,
  afterText: string
): WordDiffToken[] {
  if (beforeText === afterText) {
    return beforeText ? [{ type: 'unchanged', text: beforeText }] : [];
  }
  const tokenize = (s: string): string[] =>
    s.split(/(\s+|[.,;:()[\]"{}“”'’—–-])/).filter((t) => t.length > 0);

  const a = tokenize(beforeText);
  const b = tokenize(afterText);

  // Guard against extreme token counts by falling back to line/sentence chunking if huge
  const m = a.length;
  const n = b.length;
  if (m * n > 250000) {
    const out: WordDiffToken[] = [];
    if (beforeText) out.push({ type: 'removed', text: beforeText });
    if (afterText) out.push({ type: 'added', text: afterText });
    return out;
  }

  const dp: Uint32Array[] = Array.from(
    { length: m + 1 },
    () => new Uint32Array(n + 1)
  );
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const rawTokens: WordDiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      rawTokens.push({ type: 'unchanged', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rawTokens.push({ type: 'removed', text: a[i] });
      i++;
    } else {
      rawTokens.push({ type: 'added', text: b[j] });
      j++;
    }
  }
  while (i < m) {
    rawTokens.push({ type: 'removed', text: a[i] });
    i++;
  }
  while (j < n) {
    rawTokens.push({ type: 'added', text: b[j] });
    j++;
  }

  // Merge consecutive tokens of the same type for clean rendering
  const merged: WordDiffToken[] = [];
  for (const tok of rawTokens) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === tok.type) {
      prev.text += tok.text;
    } else {
      merged.push({ ...tok });
    }
  }
  return merged;
}

function makeConflictPairKey(c: ConflictFinding): string {
  const ids = [c.clause_a.section_id, c.clause_b.section_id].sort();
  return `${ids[0]}::${ids[1]}`;
}

export function computeAmendmentDiff(
  beforeRun: PipelineRunOutput,
  afterRun: PipelineRunOutput,
  targetSectionId: string,
  beforeOriginalText: string = '',
  afterHypotheticalText: string = ''
): AmendmentDiff {
  const statuteWordDiff = computeWordDiff(beforeOriginalText, afterHypotheticalText);
  // 1. Obligations diff
  const changedObligations: ChangedObligationDiff[] = [];
  const beforeObsByKey = new Map<
    string,
    PipelineRunOutput['obligations'][number]
  >();
  beforeRun.obligations.forEach((ob) => {
    beforeObsByKey.set(`${ob.obligation_id}::${ob.section_id}`, ob);
  });

  const matchedBeforeKeys = new Set<string>();
  for (const afterOb of afterRun.obligations) {
    const exactKey = `${afterOb.obligation_id}::${afterOb.section_id}`;
    let beforeOb = beforeObsByKey.get(exactKey);
    let matchedKey = exactKey;

    if (!beforeOb) {
      const sameId = beforeRun.obligations.find(
        (b) =>
          b.obligation_id === afterOb.obligation_id &&
          !matchedBeforeKeys.has(`${b.obligation_id}::${b.section_id}`)
      );
      if (sameId) {
        beforeOb = sameId;
        matchedKey = `${sameId.obligation_id}::${sameId.section_id}`;
      }
    }

    if (!beforeOb) {
      changedObligations.push({
        obligation_id: afterOb.obligation_id,
        section_id: afterOb.section_id,
        changeType: 'appeared',
        after: afterOb,
      });
    } else {
      matchedBeforeKeys.add(matchedKey);
      const quoteChanged =
        normalizeText(beforeOb.exact_quote) !== normalizeText(afterOb.exact_quote);
      const summaryChanged = beforeOb.summary !== afterOb.summary;
      const sectionChanged = beforeOb.section_id !== afterOb.section_id;

      if (quoteChanged || summaryChanged || sectionChanged) {
        changedObligations.push({
          obligation_id: afterOb.obligation_id,
          section_id: afterOb.section_id,
          changeType: 'modified',
          before: beforeOb,
          after: afterOb,
        });
      }
    }
  }

  for (const beforeOb of beforeRun.obligations) {
    const key = `${beforeOb.obligation_id}::${beforeOb.section_id}`;
    if (!matchedBeforeKeys.has(key)) {
      changedObligations.push({
        obligation_id: beforeOb.obligation_id,
        section_id: beforeOb.section_id,
        changeType: 'disappeared',
        before: beforeOb,
      });
    }
  }

  // 2. Conflicts diff (appeared / disappeared / changed)
  const appearedConflicts: ConflictFinding[] = [];
  const disappearedConflicts: ConflictFinding[] = [];
  const changedConflicts: ConflictDiffChange[] = [];

  const beforeConflictsByKey = new Map<string, ConflictFinding[]>();
  for (const c of beforeRun.conflicts) {
    const k = makeConflictPairKey(c);
    const arr = beforeConflictsByKey.get(k) || [];
    arr.push(c);
    beforeConflictsByKey.set(k, arr);
  }

  const consumedBeforeIds = new Set<string>();

  for (const afterConf of afterRun.conflicts) {
    const pairKey = makeConflictPairKey(afterConf);
    const candidates = (beforeConflictsByKey.get(pairKey) || []).filter(
      (b) => !consumedBeforeIds.has(b.conflict_id)
    );
    const matchById = candidates.find((b) => b.conflict_id === afterConf.conflict_id);
    const beforeConf = matchById || candidates[0];

    if (!beforeConf) {
      appearedConflicts.push(afterConf);
      continue;
    }

    consumedBeforeIds.add(beforeConf.conflict_id);

    const changes: string[] = [];
    if (beforeConf.classification !== afterConf.classification) {
      changes.push(
        `Classification: ${beforeConf.classification} -> ${afterConf.classification}`
      );
    }
    if (beforeConf.why_they_conflict !== afterConf.why_they_conflict) {
      changes.push('Conflict rationale updated');
    }
    if (beforeConf.technical_workaround !== afterConf.technical_workaround) {
      changes.push('Technical workaround rewritten');
    }
    if (
      normalizeText(beforeConf.clause_a.exact_quote) !==
        normalizeText(afterConf.clause_a.exact_quote) ||
      normalizeText(beforeConf.clause_b.exact_quote) !==
        normalizeText(afterConf.clause_b.exact_quote)
    ) {
      changes.push('Cited statutory clause quote shifted');
    }

    if (changes.length > 0) {
      changedConflicts.push({
        conflict_id: afterConf.conflict_id,
        pairKey,
        before: beforeConf,
        after: afterConf,
        changes,
      });
    }
  }

  for (const beforeConf of beforeRun.conflicts) {
    if (!consumedBeforeIds.has(beforeConf.conflict_id)) {
      disappearedConflicts.push(beforeConf);
    }
  }

  // 3. Architecture controls diff (rewritten / added / removed)
  const rewrittenControls: RewrittenControlDiff[] = [];
  const addedControls: VerifiedArchitectureControl[] = [];
  const removedControls: VerifiedArchitectureControl[] = [];

  const matchedBeforeControlIds = new Set<string>();

  for (const afterCtrl of afterRun.architectureControls) {
    const beforeCtrl =
      beforeRun.architectureControls.find(
        (b) => b.control_id === afterCtrl.control_id
      ) ||
      beforeRun.architectureControls.find(
        (b) =>
          b.right_id === afterCtrl.right_id &&
          !matchedBeforeControlIds.has(b.control_id)
      );

    if (!beforeCtrl) {
      addedControls.push(afterCtrl);
      continue;
    }

    matchedBeforeControlIds.add(beforeCtrl.control_id);
    const changes: string[] = [];

    if (beforeCtrl.control_type !== afterCtrl.control_type) {
      changes.push(
        `control_type: ${beforeCtrl.control_type} -> ${afterCtrl.control_type}`
      );
    }
    if (
      beforeCtrl.deadline_value !== afterCtrl.deadline_value ||
      beforeCtrl.deadline_unit !== afterCtrl.deadline_unit
    ) {
      const beforeDl =
        beforeCtrl.deadline_value && beforeCtrl.deadline_unit
          ? `${beforeCtrl.deadline_value} ${beforeCtrl.deadline_unit}`
          : 'None';
      const afterDl =
        afterCtrl.deadline_value && afterCtrl.deadline_unit
          ? `${afterCtrl.deadline_value} ${afterCtrl.deadline_unit}`
          : 'None';
      changes.push(`Deadline: ${beforeDl} -> ${afterDl}`);
    }
    if (beforeCtrl.description !== afterCtrl.description) {
      changes.push('Specification description rewritten');
    }

    const beforeQuotes = beforeCtrl.verifiedCitations
      .map((v) => `${v.section_id}:${normalizeText(v.exact_quote)}`)
      .join('|');
    const afterQuotes = afterCtrl.verifiedCitations
      .map((v) => `${v.section_id}:${normalizeText(v.exact_quote)}`)
      .join('|');
    if (beforeQuotes !== afterQuotes) {
      changes.push('Verified statutory citations updated');
    }

    if (changes.length > 0) {
      rewrittenControls.push({
        control_id: afterCtrl.control_id,
        right_id: afterCtrl.right_id,
        before: beforeCtrl,
        after: afterCtrl,
        changes,
      });
    }
  }

  for (const beforeCtrl of beforeRun.architectureControls) {
    if (!matchedBeforeControlIds.has(beforeCtrl.control_id)) {
      removedControls.push(beforeCtrl);
    }
  }

  const rightsBeforePassed = Boolean(beforeRun.rightsGuardReport?.passed);
  const rightsAfterPassed = Boolean(afterRun.rightsGuardReport?.passed);
  const rightsGuardStatusChanged =
    rightsBeforePassed !== rightsAfterPassed ||
    JSON.stringify(beforeRun.rightsGuardReport?.failureSummary || []) !==
      JSON.stringify(afterRun.rightsGuardReport?.failureSummary || []);

  return {
    targetSectionId,
    beforeOriginalText,
    afterHypotheticalText,
    statuteWordDiff,
    appearedConflicts,
    disappearedConflicts,
    changedConflicts,
    rewrittenControls,
    addedControls,
    removedControls,
    changedObligations,
    rightsGuardBefore: beforeRun.rightsGuardReport,
    rightsGuardAfter: afterRun.rightsGuardReport,
    rightsGuardStatusChanged,
  };
}
