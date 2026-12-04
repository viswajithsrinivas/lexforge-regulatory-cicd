import type {
  AgentClaim,
  ArchitectureControl,
  ConflictFinding,
  CorpusSection,
  FeatureAnalysisResult,
  ObligationItem,
  RightRegistryEntry,
} from '../types/lexforge';
import {
  extractAllDeadlinesFromText,
  extractDeadlineFromQuote,
  normalizeText,
} from './normalizer';
import {
  deriveControlLinkages,
  deriveObligationLinkages,
} from './architectureGraph';

function sliceWindowAroundKeyword(seg: string, maxLen: number = 260): string {
  if (seg.length <= maxLen) return seg;
  const focusMatch = seg.match(
    /\b(\d+(?:\.\d+)?\s+(?:minutes?|hours?|days?)|prohibit|forbid|exempt|waive|delay|refuse|need\s+not|local|certif|re-identif)\b/i
  );
  if (focusMatch && focusMatch.index !== undefined && focusMatch.index > maxLen - 50) {
    const rawStart = Math.max(0, focusMatch.index - 110);
    // Snap forward to next whitespace so we don't slice mid-word
    const spaceIdx = seg.indexOf(' ', rawStart);
    const start = rawStart > 0 && spaceIdx !== -1 && spaceIdx < focusMatch.index ? spaceIdx + 1 : rawStart;
    return seg.slice(start, start + maxLen).trim();
  }
  return seg.slice(0, maxLen).trim();
}

export function extractExactSnippetFromSection(
  section: CorpusSection,
  preferredKeywords: string[]
): string {
  const raw = section.originalText.trim();
  if (!raw) return '';

  // Split into sentence-like segments while preserving exact substrings of originalText
  const segments = raw
    .split(/(?<!\bArt|\bSec|\bNo|\bReg)[.;]\s+|\n+/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);

  if (segments.length === 0) {
    return raw.slice(0, Math.min(raw.length, 220)).trim();
  }

  // If this section is running a hypothetical amendment, ALWAYS prioritize a clause that actually changed vs baseline
  if (section.isSimulatedAmendment) {
    if (section.baselineOriginalText) {
      const baseSegments = new Set(
        section.baselineOriginalText
          .split(/(?<!\bArt|\bSec|\bNo|\bReg)[.;]\s+|\n+/i)
          .map((s) => normalizeText(s.trim()))
          .filter((s) => s.length >= 6)
      );
      const changedSegs = segments.filter(
        (seg) => !baseSegments.has(normalizeText(seg))
      );
      if (changedSegs.length > 0) {
        // Pick the changed segment most relevant to statutory duties/deadlines/keywords
        const deadlineChanged = changedSegs.find((seg) =>
          /\b\d+(?:\.\d+)?\s+(minutes?|hours?|days?)\b/i.test(seg)
        );
        const picked = deadlineChanged || changedSegs[changedSegs.length - 1];
        return sliceWindowAroundKeyword(picked, 260);
      }
    }

    const amendPriorityKeywords = [
      'amendment',
      'prohibit',
      'forbid',
      'local',
      'localization',
      'hours',
      'days',
      'exempt',
      'waive',
      'delay',
      'refuse',
      'certification',
      're-identification',
      'encrypt',
      'audit',
      ...preferredKeywords,
    ];
    for (const kw of amendPriorityKeywords) {
      const found = segments.find((seg) =>
        seg.toLowerCase().includes(kw.toLowerCase())
      );
      if (found) {
        return sliceWindowAroundKeyword(found, 260);
      }
    }
    const lastSeg = segments[segments.length - 1];
    return sliceWindowAroundKeyword(lastSeg, 260);
  }

  for (const kw of preferredKeywords) {
    const found = segments.find((seg) =>
      seg.toLowerCase().includes(kw.toLowerCase())
    );
    if (found) {
      return sliceWindowAroundKeyword(found, 260);
    }
  }

  const firstSubstantive =
    segments.find((seg) => seg.length >= 24 && !/^(article|section)\s+\d+/i.test(seg)) ||
    segments[0];

  return sliceWindowAroundKeyword(firstSubstantive, 260);
}

export interface CorpusReadinessCheck {
  readySections: CorpusSection[];
  missingSections: CorpusSection[];
  canRun: boolean;
  blockingReason: string | null;
}

export function checkCorpusReadiness(
  corpus: CorpusSection[]
): CorpusReadinessCheck {
  const readySections = corpus.filter(
    (s) => s.status === 'READY' && s.originalText.trim().length > 0
  );
  const missingSections = corpus.filter(
    (s) => s.status === 'NEEDS OFFICIAL TEXT' || s.originalText.trim().length === 0
  );

  if (corpus.length === 0) {
    return {
      readySections,
      missingSections,
      canRun: false,
      blockingReason:
        'Corpus is empty. Load the Demo Corpus and paste official statute text, or upload a User Corpus (.txt) first.',
    };
  }

  if (readySections.length === 0) {
    const names = missingSections
      .map((s) => `${s.framework} ${s.sectionRef} (${s.id})`)
      .join(', ');
    return {
      readySections,
      missingSections,
      canRun: false,
      blockingReason: `Cannot run pipeline: no corpus sections contain official text yet. Missing official text for: ${names}. Paste official statute text in the Corpus tab first.`,
    };
  }

  return {
    readySections,
    missingSections,
    canRun: true,
    blockingReason: null,
  };
}

export function buildDemoFeatureAnalysis(
  featureDescription: string,
  readySections: CorpusSection[]
): FeatureAnalysisResult {
  const jurisdictions = Array.from(
    new Set(readySections.map((s) => s.jurisdiction))
  );
  return {
    feature_summary: `SIMULATED (deterministic demo): ${featureDescription}`,
    data_categories: [
      'Patient personal & health records (source jurisdiction)',
      'Anonymised / de-identified research datasets',
      'Audit & researcher access telemetry',
    ],
    processing_operations: [
      'Collection & ingestion in primary processing environment',
      'De-identification / anonymisation transformation pipeline',
      'Cross-border remote researcher query access',
    ],
    jurisdictions_involved:
      jurisdictions.length > 0 ? jurisdictions : ['India', 'European Union'],
    transfer_flows: [
      'Personal data processed in India -> Anonymised dataset accessed by EU researchers',
    ],
  };
}

export function buildDemoObligationClaims(
  readySections: CorpusSection[],
  injectFakeCitation: boolean
): {
  obligations: ObligationItem[];
  claims: AgentClaim[];
} {
  const obligations: ObligationItem[] = [];
  const claims: AgentClaim[] = [];

  // Map up to 12 populated sections and NEVER drop any amended section
  const selectedSections = readySections.filter(
    (sec, idx) => idx < 12 || Boolean(sec.isSimulatedAmendment)
  );

  selectedSections.forEach((sec, index) => {
    const snippet = extractExactSnippetFromSection(sec, [
      'erase',
      'erasure',
      '72 hours',
      'breach',
      'transfer',
      'safeguard',
      'fiduciary',
      'restrict',
      'anonym',
      'shall',
    ]);
    if (!snippet) return;

    const obId = `OB-DEMO-${index + 1}`;
    const summary = sec.isSimulatedAmendment
      ? `SIMULATION, NOT ENACTED LAW — Modified statutory obligation in ${sec.framework} ${sec.sectionRef} derived from hypothetical amendment text.`
      : `SIMULATED (deterministic demo): ${sec.framework} ${sec.sectionRef} statutory obligation mapped from user-provided corpus text.`;

    const linkage = deriveObligationLinkages({
      summary,
      exact_quote: snippet,
      framework: sec.framework,
    });

    obligations.push({
      obligation_id: obId,
      framework: sec.framework,
      jurisdiction: sec.jurisdiction,
      summary,
      section_id: sec.id,
      exact_quote: snippet,
      linked_processes: linkage.processes,
      linked_components: linkage.components,
    });
    claims.push({
      claimId: obId,
      agentStage: 'obligation_mapper',
      claim: summary,
      section_id: sec.id,
      exact_quote: snippet,
    });
  });

  if (injectFakeCitation && readySections.length > 0) {
    const targetSec = readySections[0];
    const fakeQuote =
      'Article 99B: Commercial analytics processors may indefinitely retain raw patient identifiers without erasure or supervisory notice.';
    const fakeClaim =
      'SIMULATED (deterministic demo): Injected fabricated citation claiming commercial analytics exemption from erasure.';
    obligations.push({
      obligation_id: 'OB-FAKE-INJECTED',
      framework: targetSec.framework,
      jurisdiction: targetSec.jurisdiction,
      summary: fakeClaim,
      section_id: targetSec.id,
      exact_quote: fakeQuote,
    });
    claims.push({
      claimId: 'OB-FAKE-INJECTED',
      agentStage: 'obligation_mapper',
      claim: fakeClaim,
      section_id: targetSec.id,
      exact_quote: fakeQuote,
    });
  }

  return { obligations, claims };
}

export interface DemoConflictDraft {
  conflict_id: string;
  clause_a: {
    section_id: string;
    clause_label: string;
    jurisdiction: string;
    exact_quote: string;
  };
  clause_b: {
    section_id: string;
    clause_label: string;
    jurisdiction: string;
    exact_quote: string;
  };
  why_they_conflict: string;
  classification: ConflictFinding['classification'];
  technical_workaround: string;
}

export function buildDemoConflicts(
  readySections: CorpusSection[],
  injectFakeCitation: boolean
): DemoConflictDraft[] {
  const byJurisdiction = new Map<string, CorpusSection[]>();
  for (const sec of readySections) {
    const list = byJurisdiction.get(sec.jurisdiction) || [];
    list.push(sec);
    byJurisdiction.set(sec.jurisdiction, list);
  }

  const jurisdictions = Array.from(byJurisdiction.keys());
  const drafts: DemoConflictDraft[] = [];

  if (jurisdictions.length >= 2) {
    const groupA = byJurisdiction.get(jurisdictions[0]) || [];
    const groupB = byJurisdiction.get(jurisdictions[1]) || [];

    const pairCount = Math.min(2, Math.max(1, Math.min(groupA.length, groupB.length)));
    for (let i = 0; i < pairCount; i++) {
      const secA = groupA[i % groupA.length];
      const secB = groupB[i % groupB.length];
      const quoteA = extractExactSnippetFromSection(secA, [
        'transfer',
        'adequacy',
        'safeguard',
        'erasure',
        '72 hours',
        'shall',
      ]);
      const quoteB = extractExactSnippetFromSection(secB, [
        'outside india',
        'restrict',
        'fiduciary',
        'erase',
        'breach',
        'shall',
      ]);

      const combinedLower = `${secA.originalText} ${secB.originalText}`.toLowerCase();
      const pairHasAmendment = Boolean(
        secA.isSimulatedAmendment || secB.isSimulatedAmendment
      );

      const hasStrictProhibition =
        /\b(prohibit|forbid|ban|strictly\s+local|must\s+not\s+transfer|re-identification\s+risk\s+certification|cannot\s+be\s+transferred)\b/.test(
          combinedLower
        );
      const hasRelaxation =
        /\b(exempt|waive|unrestricted|freely\s+permitted|no\s+restriction)\b/.test(
          combinedLower
        );
      const hasWeakeningOrExtension =
        /\b((?:96|120|144|168|240|360|720)\s+hours?|(?:7|14|30|60|90|180)\s+days?|may\s+delay|need\s+not|may\s+refuse|sole\s+discretion|indefinitely)\b/.test(
          combinedLower
        );
      const hasStrictHours = /\b(6|12|24|48)\s+hours?\b/.test(combinedLower);
      const hasTransferTerms =
        combinedLower.includes('transfer') ||
        combinedLower.includes('outside') ||
        combinedLower.includes('adequacy');
      const hasErasureOrRetention =
        combinedLower.includes('eras') || combinedLower.includes('retent');

      let classification: ConflictFinding['classification'] = 'Insufficient evidence';
      let why =
        'SIMULATED (deterministic demo): Cross-jurisdictional sections present in corpus, but provided text does not contain explicit conflicting operational mandates.';
      let workaround =
        'Maintain jurisdictional metadata tagging and policy gating pending full statutory text review.';

      if (pairHasAmendment && hasStrictProhibition) {
        classification = 'Direct conflict';
        why = `SIMULATION, NOT ENACTED LAW: Amended mandate in ${
          secA.isSimulatedAmendment ? secA.sectionRef : secB.sectionRef
        } introduces strict cross-border prohibition / certification duties directly colliding with ${
          secA.isSimulatedAmendment ? secB.sectionRef : secA.sectionRef
        }.`;
        workaround =
          'Block raw cross-border egress at Data Transfer Gateway, enforce in-region sovereign compute enclaves, and attach cryptographic re-identification risk attestation.';
      } else if (pairHasAmendment && hasWeakeningOrExtension) {
        classification = 'Direct conflict';
        why = `SIMULATION, NOT ENACTED LAW: Hypothetical amendment in ${
          secA.isSimulatedAmendment ? secA.sectionRef : secB.sectionRef
        } relaxes or delays mandatory safeguards relative to ${
          secA.isSimulatedAmendment ? secB.sectionRef : secA.sectionRef
        } and cross-border contractual commitments.`;
        workaround =
          'Enforce baseline mandatory statutory floors (never weaken deadlines or erasure rights) via automated SLA alerting in Audit Logging / Deletion services.';
      } else if (pairHasAmendment && hasStrictHours) {
        classification = 'Direct conflict';
        why = `SIMULATION, NOT ENACTED LAW: Hypothetical shortened notification/erasure window collides with cross-border coordination and audit logging schedules between ${secA.framework} (${secA.sectionRef}) and ${secB.framework} (${secB.sectionRef}).`;
        workaround =
          'Deploy automated sub-24h streaming incident telemetry and synchronous cross-region breach/erasure escalation pipelines.';
      } else if (pairHasAmendment && hasRelaxation) {
        classification = 'Compatible';
        why = `SIMULATION, NOT ENACTED LAW: Hypothetical exemption in amended text removes operational friction between ${secA.framework} ${secA.sectionRef} and ${secB.framework} ${secB.sectionRef}, subject to statutory baseline floors.`;
        workaround =
          'Maintain baseline de-identification metadata tagging while logging exemption eligibility.';
      } else if (i === 0 && hasTransferTerms) {
        classification = 'Potential conflict';
        why = `SIMULATED (deterministic demo): ${secA.framework} (${secA.sectionRef}) and ${secB.framework} (${secB.sectionRef}) impose distinct cross-border transfer and restriction conditions on personal data before/during anonymisation.`;
        workaround =
          'Enforce irreversible k-anonymity + differential privacy aggregation in-region (India) prior to EU researcher query exposure, with cryptographic transfer-gate attestation.';
      } else if (i === 1 && hasErasureOrRetention) {
        classification = 'Apparent conflict';
        why = `SIMULATED (deterministic demo): ${secA.framework} (${secA.sectionRef}) erasure/notification obligations interact with ${secB.framework} (${secB.sectionRef}) fiduciary retention & audit duties.`;
        workaround =
          'Decouple mutable personal identifiers from immutable anonymised statistical aggregates via one-way cryptographic salt rotation and automated erasure propagation.';
      } else if (hasTransferTerms || hasErasureOrRetention) {
        classification = 'Potential conflict';
        why = `SIMULATED (deterministic demo): Overlapping obligations between ${secA.framework} ${secA.sectionRef} and ${secB.framework} ${secB.sectionRef} require harmonized technical controls.`;
        workaround =
          'Apply strictest-common-denominator technical control across both jurisdictions without weakening mandatory statutory rights.';
      }

      drafts.push({
        conflict_id: `CONF-DEMO-${i + 1}`,
        clause_a: {
          section_id: secA.id,
          clause_label: `${secA.framework} ${secA.sectionRef}`,
          jurisdiction: secA.jurisdiction,
          exact_quote: quoteA,
        },
        clause_b: {
          section_id: secB.id,
          clause_label: `${secB.framework} ${secB.sectionRef}`,
          jurisdiction: secB.jurisdiction,
          exact_quote: quoteB,
        },
        why_they_conflict: why,
        classification,
        technical_workaround: workaround,
      });
    }

    // If an amended section wasn't already represented in the first 2 pairs, synthesize an additional conflict row for it
    const coveredIds = new Set(
      drafts.flatMap((d) => [d.clause_a.section_id, d.clause_b.section_id])
    );
    const uncoveredAmended = readySections.find(
      (s) => s.isSimulatedAmendment && !coveredIds.has(s.id)
    );
    if (uncoveredAmended) {
      const counterpart =
        readySections.find((s) => s.jurisdiction !== uncoveredAmended.jurisdiction) ||
        readySections[0];
      const qA = extractExactSnippetFromSection(uncoveredAmended, ['shall', 'must']);
      const qB = extractExactSnippetFromSection(counterpart, ['shall', 'must']);
      const amendLower = uncoveredAmended.originalText.toLowerCase();
      const isDirect = /\b(prohibit|forbid|24 hours|12 hours|168 hours|localization|local|ban|may\s+delay|need\s+not)\b/.test(
        amendLower
      );
      drafts.push({
        conflict_id: 'CONF-AMEND-1',
        clause_a: {
          section_id: uncoveredAmended.id,
          clause_label: `${uncoveredAmended.framework} ${uncoveredAmended.sectionRef}`,
          jurisdiction: uncoveredAmended.jurisdiction,
          exact_quote: qA,
        },
        clause_b: {
          section_id: counterpart.id,
          clause_label: `${counterpart.framework} ${counterpart.sectionRef}`,
          jurisdiction: counterpart.jurisdiction,
          exact_quote: qB,
        },
        why_they_conflict: `SIMULATION, NOT ENACTED LAW: Hypothetical amendment in ${uncoveredAmended.framework} ${uncoveredAmended.sectionRef} creates new cross-jurisdictional tension with ${counterpart.framework} ${counterpart.sectionRef}.`,
        classification: isDirect ? 'Direct conflict' : 'Potential conflict',
        technical_workaround:
          'Add automated policy verification gate and isolate non-compliant cross-border flows inside regional storage boundaries.',
      });
    }
  } else if (readySections.length >= 1) {
    const secA = readySections[0];
    const secB = readySections[1] || readySections[0];
    const hasAmended = Boolean(secA.isSimulatedAmendment || secB.isSimulatedAmendment);
    drafts.push({
      conflict_id: 'CONF-DEMO-1',
      clause_a: {
        section_id: secA.id,
        clause_label: `${secA.framework} ${secA.sectionRef}`,
        jurisdiction: secA.jurisdiction,
        exact_quote: extractExactSnippetFromSection(secA, ['shall', 'must']),
      },
      clause_b: {
        section_id: secB.id,
        clause_label: `${secB.framework} ${secB.sectionRef}`,
        jurisdiction: secB.jurisdiction,
        exact_quote: extractExactSnippetFromSection(secB, ['shall', 'must']),
      },
      why_they_conflict: hasAmended
        ? 'SIMULATION, NOT ENACTED LAW: Hypothetical amendment evaluated within single-jurisdiction corpus; populate a second jurisdiction to analyze cross-border collisions.'
        : 'SIMULATED (deterministic demo): Insufficient evidence of cross-jurisdictional conflict because corpus text is currently populated for only one jurisdiction.',
      classification: hasAmended ? 'Potential conflict' : 'Insufficient evidence',
      technical_workaround:
        'Populate official statute text for a second jurisdiction (e.g., India DPDP Act 2023 + EU GDPR) to evaluate cross-border conflicts.',
    });
  }

  if (injectFakeCitation && readySections.length >= 1) {
    const secA = readySections[0];
    const secB = readySections[readySections.length - 1];
    drafts.push({
      conflict_id: 'CONF-DEMO-FAKE',
      clause_a: {
        section_id: secA.id,
        clause_label: `${secA.framework} ${secA.sectionRef}`,
        jurisdiction: secA.jurisdiction,
        exact_quote:
          'Clause 404-Z: Supervisory authorities waive breach notification for anonymised healthcare clouds.',
      },
      clause_b: {
        section_id: secB.id,
        clause_label: `${secB.framework} ${secB.sectionRef}`,
        jurisdiction: secB.jurisdiction,
        exact_quote: extractExactSnippetFromSection(secB, ['shall']),
      },
      why_they_conflict:
        'SIMULATED (deterministic demo): Fabricated citation test case.',
      classification: 'Direct conflict',
      technical_workaround: 'Should be blocked by Citation Firewall and never published.',
    });
  }

  return drafts;
}

export function buildDemoArchitectureControls(
  rightsRegistry: RightRegistryEntry[],
  readySections: CorpusSection[],
  options: {
    simulateViolation?: boolean;
    revisionAttempt?: number;
    weakeningViolations?: Map<string, string[]>;
  } = {}
): ArchitectureControl[] {
  const validRights = rightsRegistry.filter(
    (r) =>
      r.verification.verified || Boolean(options.weakeningViolations?.has(r.right_id))
  );
  const amendedSections = readySections.filter((s) => s.isSimulatedAmendment);
  const controls: ArchitectureControl[] = [];

  validRights.forEach((right, idx) => {
    const parsed = right.deadline ? extractDeadlineFromQuote(right.deadline) : null;
    const isViolatingAttempt = Boolean(options.simulateViolation);

    // If simulateViolation is true, intentionally emit a weaker/mismatched control to demonstrate Rights Guard rejection
    const controlType =
      isViolatingAttempt && idx === 0 && (options.revisionAttempt ?? 0) === 0
        ? 'delayed_manual_review'
        : right.required_control_type;

    let deadlineValue: number | null = parsed ? parsed.value : null;
    let deadlineUnit: 'minutes' | 'hours' | 'days' | null = parsed ? parsed.unit : null;

    // Check if an amended section matching this right or domain modifies its deadline or clause
    const matchingAmendedSec = amendedSections.find(
      (s) =>
        s.id === right.source_section_id ||
        (right.required_control_type === 'breach_notification_pipeline' &&
          /breach|notify|hours?/i.test(s.originalText)) ||
        (right.required_control_type === 'erasure_workflow' &&
          /eras|delet|retent/i.test(s.originalText))
    );

    if (matchingAmendedSec) {
      const amendSnippet = extractExactSnippetFromSection(matchingAmendedSec, ['amendment']);
      const snippetDeadline = amendSnippet
        ? extractDeadlineFromQuote(amendSnippet)
        : null;
      const fallbackDeadlines = extractAllDeadlinesFromText(
        matchingAmendedSec.originalText
      );
      const amendedDeadline = snippetDeadline || fallbackDeadlines[0] || null;
      if (amendedDeadline) {
        deadlineValue = amendedDeadline.value;
        deadlineUnit = amendedDeadline.unit;
      }
    }

    if (isViolatingAttempt && deadlineValue !== null) {
      // Make deadline weaker (e.g., double the allowed hours) so deterministic Rights Guard rejects it
      deadlineValue = deadlineValue * 2;
    }

    const sourceSec = readySections.find((s) => s.id === right.source_section_id);
    const baseQuoteStillPresent =
      sourceSec &&
      normalizeText(sourceSec.originalText).includes(
        normalizeText(right.verified_quote)
      );

    const cites: Array<{ section_id: string; exact_quote: string }> = [];
    if (baseQuoteStillPresent && right.verified_quote.trim()) {
      cites.push({
        section_id: right.source_section_id,
        exact_quote: right.verified_quote,
      });
    }

    if (matchingAmendedSec) {
      const amendSnippet = extractExactSnippetFromSection(matchingAmendedSec, ['amendment']);
      if (
        amendSnippet &&
        normalizeText(amendSnippet) !== normalizeText(right.verified_quote)
      ) {
        cites.push({
          section_id: matchingAmendedSec.id,
          exact_quote: amendSnippet,
        });
      }
    }

    if (cites.length === 0 && sourceSec) {
      const fallbackSnippet = extractExactSnippetFromSection(sourceSec, ['shall', 'must']);
      if (fallbackSnippet) {
        cites.push({ section_id: sourceSec.id, exact_quote: fallbackSnippet });
      }
    }

    const description = matchingAmendedSec
      ? `SIMULATION, NOT ENACTED LAW — Rewritten ${right.required_control_type} reflecting hypothetical text in ${matchingAmendedSec.framework} ${matchingAmendedSec.sectionRef} for "${right.label}".`
      : `SIMULATED (deterministic demo): Automated ${right.required_control_type} enforcing mandatory statutory duty "${right.label}" without delay or omission.`;

    const draftControl: ArchitectureControl = {
      control_id: `CTRL-${right.right_id.toUpperCase()}-${idx + 1}`,
      right_id: right.right_id,
      control_type: controlType,
      description,
      deadline_value: deadlineValue,
      deadline_unit: deadlineUnit,
      cites,
    };
    draftControl.linked_components = deriveControlLinkages(draftControl);
    controls.push(draftControl);
  });

  // Add/update a dedicated safeguard control if an amended section introduces transfer/certification/anonymisation duties
  amendedSections.forEach((sec, aIdx) => {
    const snippet = extractExactSnippetFromSection(sec, ['amendment', 'transfer', 'certif', 'encrypt']);
    if (!snippet) return;
    const alreadyCited = controls.some((c) =>
      c.cites.some((ct) => ct.section_id === sec.id && ct.exact_quote === snippet)
    );
    if (!alreadyCited) {
      const amendedDeadline = extractDeadlineFromQuote(snippet);
      const amendCtrl: ArchitectureControl = {
        control_id: `CTRL-AMEND-${aIdx + 1}`,
        right_id:
          validRights[0]?.right_id || 'cross_border_amendment_guard',
        control_type: 'cross_border_transfer_safeguard',
        description: `SIMULATION, NOT ENACTED LAW — Enforces hypothetical ${sec.framework} ${sec.sectionRef} requirements (${snippet.slice(0, 120)}${snippet.length > 120 ? '...' : ''}).`,
        deadline_value: amendedDeadline ? amendedDeadline.value : null,
        deadline_unit: amendedDeadline ? amendedDeadline.unit : null,
        cites: [{ section_id: sec.id, exact_quote: snippet }],
      };
      if (validRights.length > 0) {
        amendCtrl.right_id = `amendment_${sec.id}`;
      }
      amendCtrl.linked_components = deriveControlLinkages(amendCtrl);
      controls.push(amendCtrl);
    }
  });

  // Add a cross-border anonymisation safeguard control if no valid rights exist yet
  if (readySections.length > 0 && validRights.length === 0 && controls.length === 0) {
    const sec = readySections[0];
    const snippet = extractExactSnippetFromSection(sec, ['shall', 'transfer', 'protect']);
    const baseCtrl: ArchitectureControl = {
      control_id: 'CTRL-BASELINE-1',
      right_id: 'baseline_statutory_duty',
      control_type: 'cross_border_transfer_safeguard',
      description:
        'SIMULATED (deterministic demo): Baseline data protection safeguard citing user-pasted corpus text.',
      deadline_value: null,
      deadline_unit: null,
      cites: snippet ? [{ section_id: sec.id, exact_quote: snippet }] : [],
    };
    baseCtrl.linked_components = deriveControlLinkages(baseCtrl);
    controls.push(baseCtrl);
  }

  return controls;
}
