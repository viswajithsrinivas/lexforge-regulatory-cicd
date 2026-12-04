import type {
  AgentClaim,
  ArchitectureControl,
  ConflictFinding,
  CorpusSection,
  FeatureAnalysisResult,
  ObligationItem,
  RightRegistryEntry,
} from '../types/lexforge';
import { extractDeadlineFromQuote } from './normalizer';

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
    .filter((s) => s.length >= 18);

  if (segments.length === 0) {
    return raw.slice(0, Math.min(raw.length, 220)).trim();
  }

  for (const kw of preferredKeywords) {
    const found = segments.find((seg) =>
      seg.toLowerCase().includes(kw.toLowerCase())
    );
    if (found) {
      return found.length > 260 ? found.slice(0, 260).trim() : found;
    }
  }

  const firstSubstantive =
    segments.find((seg) => seg.length >= 30 && !/^(article|section)\s+\d+/i.test(seg)) ||
    segments[0];

  return firstSubstantive.length > 260
    ? firstSubstantive.slice(0, 260).trim()
    : firstSubstantive;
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

  readySections.slice(0, 6).forEach((sec, index) => {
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
    const summary = `SIMULATED (deterministic demo): ${sec.framework} ${sec.sectionRef} statutory obligation mapped from user-provided corpus text.`;
    obligations.push({
      obligation_id: obId,
      framework: sec.framework,
      jurisdiction: sec.jurisdiction,
      summary,
      section_id: sec.id,
      exact_quote: snippet,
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

      if (i === 0 && hasTransferTerms) {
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
  } else if (readySections.length >= 1) {
    const secA = readySections[0];
    const secB = readySections[1] || readySections[0];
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
      why_they_conflict:
        'SIMULATED (deterministic demo): Insufficient evidence of cross-jurisdictional conflict because corpus text is currently populated for only one jurisdiction.',
      classification: 'Insufficient evidence',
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
  options: { simulateViolation?: boolean; revisionAttempt?: number } = {}
): ArchitectureControl[] {
  const validRights = rightsRegistry.filter((r) => r.verification.verified);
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

    if (isViolatingAttempt && parsed) {
      // Make deadline weaker (e.g., double the allowed hours) so deterministic Rights Guard rejects it
      deadlineValue = parsed.value * 2;
      deadlineUnit = parsed.unit;
    }

    controls.push({
      control_id: `CTRL-${right.right_id.toUpperCase()}-${idx + 1}`,
      right_id: right.right_id,
      control_type: controlType,
      description: `SIMULATED (deterministic demo): Automated ${right.required_control_type} enforcing mandatory statutory duty "${right.label}" without delay or omission.`,
      deadline_value: deadlineValue,
      deadline_unit: deadlineUnit,
      cites: [
        {
          section_id: right.source_section_id,
          exact_quote: right.verified_quote,
        },
      ],
    });
  });

  // Add a cross-border anonymisation safeguard control if a ready section exists
  if (readySections.length > 0 && validRights.length === 0) {
    const sec = readySections[0];
    const snippet = extractExactSnippetFromSection(sec, ['shall', 'transfer', 'protect']);
    controls.push({
      control_id: 'CTRL-BASELINE-1',
      right_id: 'baseline_statutory_duty',
      control_type: 'cross_border_transfer_safeguard',
      description:
        'SIMULATED (deterministic demo): Baseline data protection safeguard citing user-pasted corpus text.',
      deadline_value: null,
      deadline_unit: null,
      cites: snippet ? [{ section_id: sec.id, exact_quote: snippet }] : [],
    });
  }

  return controls;
}
