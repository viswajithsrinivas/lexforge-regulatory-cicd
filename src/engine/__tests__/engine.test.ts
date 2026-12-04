import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDemoCorpusSections,
  DEMO_SCENARIO_PROMPT,
  PERMANENT_DISCLAIMER,
} from '../../data/demoCorpus';
import {
  extractDeadlineFromQuote,
  normalizeText,
  normalizeWithOffsetMap,
  splitCorpusByHeadings,
} from '../normalizer';
import { auditClaimsBatch, verifyQuoteAgainstSection } from '../citationFirewall';
import {
  evaluateArchitectureAgainstRights,
  evaluateRightRegistryEntry,
  evaluateRightsWeakeningUnderAmendments,
} from '../rightsGuard';
import { checkCorpusReadiness } from '../demoRunner';
import { generateMarkdownExport } from '../markdownExport';
import {
  computeAmendmentDiff,
  computeWordDiff,
  resolveCorpusForExecution,
} from '../amendmentDiff';
import { buildShockwaveAnalysis } from '../architectureGraph';
import { buildLegalDnaGraph, findConnectedLineageChain } from '../legalDnaGraph';
import { runSixStagePipeline } from '../pipelineRunner';
import {
  loadPersistedAmendments,
  loadPersistedAnalysis,
  loadPersistedCorpus,
  loadPersistedRights,
  parseCorpusFromJson,
  savePersistedAmendments,
  savePersistedAnalysis,
  savePersistedCorpus,
  savePersistedRights,
  serializeCorpusToJson,
  type StorageLike,
} from '../storage';
import type {
  AmendmentSimulationResult,
  CorpusSection,
  PipelineRunOutput,
  RightRegistryEntry,
} from '../../types/lexforge';

test('Demo corpus loads with empty statute text, NEEDS OFFICIAL TEXT status, and Not entered dates', () => {
  const demo = createDemoCorpusSections();
  assert.equal(demo.length, 7);
  for (const sec of demo) {
    assert.equal(sec.originalText, '');
    assert.equal(sec.normalizedText, '');
    assert.equal(sec.status, 'NEEDS OFFICIAL TEXT');
    assert.equal(sec.publicationDate, 'Not entered');
    assert.equal(sec.commencementStatus, 'Not entered');
    assert.equal(sec.effectiveDate, 'Not entered');
    assert.equal(sec.sourceType, 'demo');
    assert.ok(sec.officialSourceUrl.startsWith('https://'));
  }
  const readiness = checkCorpusReadiness(demo);
  assert.equal(readiness.canRun, false);
  assert.equal(readiness.missingSections.length, 7);
});

test('Normalizer maps curly quotes, em-dashes, and multiline whitespace back to exact original offsets', () => {
  const original =
    '1. The controller   “shall\n  notify” the supervisory authority — within 72 hours.';
  const { normalized, origStartMap, origEndMap } = normalizeWithOffsetMap(original);
  assert.equal(
    normalized,
    '1. the controller "shall notify" the supervisory authority - within 72 hours.'
  );

  const section: CorpusSection = {
    id: 'test-sec-1',
    framework: 'Test Law',
    jurisdiction: 'Testland',
    instrument: 'Test Act',
    sectionRef: 'Article 33',
    title: 'Test',
    originalText: original,
    normalizedText: normalized,
    officialSourceUrl: 'https://example.org',
    publicationDate: '2026-01-01',
    commencementStatus: 'In force',
    effectiveDate: '2026-01-01',
    sourceType: 'user',
    status: 'READY',
  };

  const quote = '"shall notify" the supervisory authority - within 72 hours';
  const res = verifyQuoteAgainstSection(section, quote);
  assert.equal(res.verified, true);
  assert.notEqual(res.charStart, null);
  assert.notEqual(res.charEnd, null);
  const sliced = original.slice(res.charStart!, res.charEnd!);
  assert.equal(
    normalizeText(sliced),
    normalizeText(quote)
  );
  assert.ok(sliced.includes('“shall\n  notify”'));
  assert.ok(origStartMap.length === normalized.length);
  assert.ok(origEndMap.length === normalized.length);
});

test('Heading auto-splitter parses Article X and Section X without mutating original text', () => {
  const raw = `Article 17: Erasure Duty
The controller shall erase personal data without undue delay.

Section 8. Fiduciary Safeguards
A Data Fiduciary shall protect personal data in its possession.`;

  const split = splitCorpusByHeadings(raw, {
    framework: 'Mixed Test',
    jurisdiction: 'EU / India',
    instrument: 'Test Bundle',
    officialSourceUrl: 'https://example.org',
    publicationDate: 'Not entered',
    commencementStatus: 'Not entered',
    effectiveDate: 'Not entered',
    sourceType: 'user',
  });

  assert.equal(split.length, 2);
  assert.equal(split[0].sectionRef, 'Article 17');
  assert.equal(split[1].sectionRef, 'Section 8');
  assert.ok(split[0].originalText.includes('erase personal data without undue delay'));
  assert.ok(split[1].originalText.includes('protect personal data in its possession'));
  assert.equal(split[0].sourceType, 'user');
  assert.equal(split[0].status, 'READY');
});

test('Citation Firewall blocks fabricated quotes and empty sections', () => {
  const emptySec = createDemoCorpusSections()[0];
  const emptyCheck = verifyQuoteAgainstSection(emptySec, 'any quote');
  assert.equal(emptyCheck.verified, false);
  assert.match(emptyCheck.reason || '', /NEEDS OFFICIAL TEXT/);

  const populatedSec: CorpusSection = {
    ...emptySec,
    originalText: 'The data subject shall have the right to obtain erasure.',
    normalizedText: normalizeText('The data subject shall have the right to obtain erasure.'),
    status: 'READY',
  };

  const audit = auditClaimsBatch(
    [
      {
        claimId: 'C1',
        agentStage: 'obligation_mapper',
        claim: 'Valid erasure duty',
        section_id: populatedSec.id,
        exact_quote: 'right to obtain erasure',
      },
      {
        claimId: 'C2',
        agentStage: 'obligation_mapper',
        claim: 'Fabricated waiver',
        section_id: populatedSec.id,
        exact_quote: 'controllers may waive erasure indefinitely',
      },
    ],
    [populatedSec],
    true
  );

  assert.equal(audit.verified.length, 1);
  assert.equal(audit.blocked.length, 1);
  assert.equal(audit.blocked[0].claimId, 'C2');
  assert.equal(audit.blocked[0].retryAttempted, true);
});

test('Rights Registry & Mandatory-Rights Guard enforce verified quotes, control_type, and deadline strictness', () => {
  const sec33: CorpusSection = {
    id: 'gdpr-art-33',
    framework: 'EU GDPR',
    jurisdiction: 'European Union',
    instrument: 'Regulation (EU) 2016/679',
    sectionRef: 'Article 33',
    title: 'Breach notification',
    originalText:
      'In the case of a personal data breach, the controller shall without undue delay and, where feasible, not later than 72 hours after having become aware of it, notify the personal data breach.',
    normalizedText: '',
    officialSourceUrl: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj',
    publicationDate: '2016-05-04',
    commencementStatus: 'In force',
    effectiveDate: '2018-05-25',
    sourceType: 'demo',
    status: 'READY',
  };
  sec33.normalizedText = normalizeText(sec33.originalText);

  assert.equal(extractDeadlineFromQuote('no deadline here'), null);
  assert.equal(extractDeadlineFromQuote('not later than 72 hours')?.hoursEquivalent, 72);

  const draftRight: RightRegistryEntry = {
    right_id: 'breach_notification_window',
    label: 'Breach Notification Window',
    source_section_id: 'gdpr-art-33',
    verified_quote: 'not later than 72 hours after having become aware of it',
    required_control_type: 'breach_notification_pipeline',
    deadline: null,
    verification: {
      verified: false,
      section_id: 'gdpr-art-33',
      exact_quote: '',
      charStart: null,
      charEnd: null,
      timestamp: '',
    },
  };

  const evaluatedRight = evaluateRightRegistryEntry(draftRight, [sec33]);
  assert.equal(evaluatedRight.verification.verified, true);
  assert.equal(evaluatedRight.deadline, '72 hours');

  // Stricter deadline (48 hours <= 72 hours) passes
  const passResult = evaluateArchitectureAgainstRights(
    [
      {
        control_id: 'CTRL-1',
        right_id: 'breach_notification_window',
        control_type: 'breach_notification_pipeline',
        description: 'Automated 48h breach pager',
        deadline_value: 48,
        deadline_unit: 'hours',
        cites: [
          {
            section_id: 'gdpr-art-33',
            exact_quote: 'not later than 72 hours after having become aware of it',
          },
        ],
      },
    ],
    [evaluatedRight],
    [sec33],
    0
  );
  assert.equal(passResult.report.passed, true);
  assert.equal(passResult.verifiedControls.length, 1);

  // Weaker deadline (96 hours > 72 hours) fails
  const failDeadline = evaluateArchitectureAgainstRights(
    [
      {
        control_id: 'CTRL-1',
        right_id: 'breach_notification_window',
        control_type: 'breach_notification_pipeline',
        description: 'Delayed 96h notification',
        deadline_value: 96,
        deadline_unit: 'hours',
        cites: [
          {
            section_id: 'gdpr-art-33',
            exact_quote: 'not later than 72 hours after having become aware of it',
          },
        ],
      },
    ],
    [evaluatedRight],
    [sec33],
    0
  );
  assert.equal(failDeadline.report.passed, false);
  assert.equal(failDeadline.verifiedControls.length, 0);

  // Wrong control_type fails
  const failType = evaluateArchitectureAgainstRights(
    [
      {
        control_id: 'CTRL-1',
        right_id: 'breach_notification_window',
        control_type: 'manual_email_queue',
        description: 'Manual email',
        deadline_value: 24,
        deadline_unit: 'hours',
        cites: [
          {
            section_id: 'gdpr-art-33',
            exact_quote: 'not later than 72 hours after having become aware of it',
          },
        ],
      },
    ],
    [evaluatedRight],
    [sec33],
    0
  );
  assert.equal(failType.report.passed, false);
});

test('Markdown export includes permanent disclaimer, counts, and excludes blocked claims', () => {
  const sec = createDemoCorpusSections()[0];
  sec.originalText = 'Sample official statute text on erasure.';
  sec.normalizedText = normalizeText(sec.originalText);
  sec.status = 'READY';

  const md = generateMarkdownExport(
    {
      runId: 'RUN-TEST-1',
      mode: 'demo',
      featureDescription: DEMO_SCENARIO_PROMPT,
      isSimulated: true,
      featureAnalysis: null,
      retrievedSectionIds: [sec.id],
      obligations: [],
      conflicts: [],
      architecturePublished: false,
      architectureControls: [],
      rightsGuardReport: {
        passed: false,
        checkedAt: '2026-12-03T00:00:00Z',
        revisionCount: 2,
        results: [],
        failureSummary: ['Missing control'],
      },
      verifiedClaims: [],
      blockedClaims: [
        {
          claimId: 'BLOCKED-1',
          agentStage: 'obligation_mapper',
          claim: 'SECRET_BLOCKED_CLAIM_MUST_NOT_EXPORT',
          section_id: sec.id,
          exact_quote: 'SECRET_FAKE_QUOTE',
          retryAttempted: true,
          verification: {
            verified: false,
            section_id: sec.id,
            exact_quote: 'SECRET_FAKE_QUOTE',
            charStart: null,
            charEnd: null,
            timestamp: '2026-12-03T00:00:00Z',
            reason: 'Not found',
          },
        },
      ],
      totalRetries: 1,
      completedAt: '2026-12-03T00:00:00Z',
    },
    [sec]
  );

  assert.ok(md.includes(PERMANENT_DISCLAIMER));
  assert.ok(md.includes('Verified: 0 | Blocked: 1 | Retries: 1'));
  assert.ok(md.includes('SIMULATED (deterministic demo)'));
  assert.ok(md.includes('WITHHELD'));
  assert.ok(!md.includes('SECRET_BLOCKED_CLAIM_MUST_NOT_EXPORT'));
  assert.ok(!md.includes('SECRET_FAKE_QUOTE'));
});

test('Hypothetical amendment never overwrites originalText and Citation Firewall verifies against hypothetical view', () => {
  const originalText =
    'Transfers of personal data to third countries are permitted where adequate safeguards exist.';
  const hypotheticalText =
    'Cross-border transfers of personal data outside India are strictly prohibited unless processed inside local sovereign storage.';

  const sec: CorpusSection = {
    id: 'gdpr-art-44',
    framework: 'EU GDPR',
    jurisdiction: 'European Union',
    instrument: 'Regulation (EU) 2016/679',
    sectionRef: 'Article 44',
    title: 'General principle for transfers',
    originalText,
    normalizedText: normalizeText(originalText),
    hypotheticalText,
    hypotheticalNormalizedText: normalizeText(hypotheticalText),
    isSimulatedAmendment: true,
    officialSourceUrl: 'https://eur-lex.europa.eu',
    publicationDate: 'Not entered',
    commencementStatus: 'Not entered',
    effectiveDate: 'Not entered',
    sourceType: 'demo',
    status: 'READY',
  };

  // Original remains strictly unchanged
  assert.equal(sec.originalText, originalText);

  const baselineCorpus = resolveCorpusForExecution([sec], false);
  assert.equal(baselineCorpus[0].originalText, originalText);
  assert.equal(baselineCorpus[0].isSimulatedAmendment, false);

  const simulatedCorpus = resolveCorpusForExecution([sec], true);
  assert.equal(simulatedCorpus[0].originalText, hypotheticalText);
  assert.equal(simulatedCorpus[0].isSimulatedAmendment, true);
  // Source corpus object is still untouched
  assert.equal(sec.originalText, originalText);

  // Citation Firewall accepts hypothetical quote ONLY in simulatedCorpus, blocks in baselineCorpus
  assert.equal(
    verifyQuoteAgainstSection(simulatedCorpus[0], 'strictly prohibited unless processed inside local sovereign storage').verified,
    true
  );
  assert.equal(
    verifyQuoteAgainstSection(baselineCorpus[0], 'strictly prohibited unless processed inside local sovereign storage').verified,
    false
  );
});

test('Amendment diff, strict Shockwave linkage, and dynamic Legal DNA lineage work together accurately', () => {
  const sec44: CorpusSection = {
    id: 'gdpr-art-44',
    framework: 'EU GDPR',
    jurisdiction: 'European Union',
    instrument: 'Regulation (EU) 2016/679',
    sectionRef: 'Article 44',
    title: 'Transfers',
    originalText: 'Any transfer of personal data shall take place only under conditions.',
    normalizedText: normalizeText('Any transfer of personal data shall take place only under conditions.'),
    hypotheticalText: 'Any transfer of personal data outside India is prohibited unless regional storage holds the payload.',
    hypotheticalNormalizedText: normalizeText('Any transfer of personal data outside India is prohibited unless regional storage holds the payload.'),
    isSimulatedAmendment: true,
    officialSourceUrl: 'https://eur-lex.europa.eu',
    publicationDate: 'Not entered',
    commencementStatus: 'Not entered',
    effectiveDate: 'Not entered',
    sourceType: 'demo',
    status: 'READY',
  };

  const sec17: CorpusSection = {
    id: 'gdpr-art-17',
    framework: 'EU GDPR',
    jurisdiction: 'European Union',
    instrument: 'Regulation (EU) 2016/679',
    sectionRef: 'Article 17',
    title: 'Right to erasure',
    originalText: 'The data subject shall have the right to obtain erasure without undue delay.',
    normalizedText: normalizeText('The data subject shall have the right to obtain erasure without undue delay.'),
    officialSourceUrl: 'https://eur-lex.europa.eu',
    publicationDate: 'Not entered',
    commencementStatus: 'Not entered',
    effectiveDate: 'Not entered',
    sourceType: 'demo',
    status: 'READY',
  };

  const sec16: CorpusSection = {
    id: 'dpdp-sec-16',
    framework: 'India DPDP Act 2023',
    jurisdiction: 'India',
    instrument: 'DPDP Act 2023',
    sectionRef: 'Section 16',
    title: 'Transfer outside India',
    originalText: 'The Central Government may restrict the transfer of personal data outside India.',
    normalizedText: normalizeText('The Central Government may restrict the transfer of personal data outside India.'),
    officialSourceUrl: 'https://www.meity.gov.in',
    publicationDate: 'Not entered',
    commencementStatus: 'Not entered',
    effectiveDate: 'Not entered',
    sourceType: 'demo',
    status: 'READY',
  };

  const verifiedRight = evaluateRightRegistryEntry(
    {
      right_id: 'right_to_erasure',
      label: 'Right to Erasure',
      source_section_id: 'gdpr-art-17',
      verified_quote: 'right to obtain erasure without undue delay',
      required_control_type: 'erasure_workflow',
      deadline: null,
      verification: {
        verified: false,
        section_id: 'gdpr-art-17',
        exact_quote: '',
        charStart: null,
        charEnd: null,
        timestamp: '',
      },
    },
    [sec44, sec17, sec16]
  );

  const beforeRun: PipelineRunOutput = {
    runId: 'RUN-BEFORE',
    mode: 'demo',
    featureDescription: DEMO_SCENARIO_PROMPT,
    isSimulated: true,
    isAmendmentSimulation: false,
    featureAnalysis: {
      feature_summary: 'Test feature',
      data_categories: ['Health records'],
      processing_operations: ['Cross-border researcher query access'],
      jurisdictions_involved: ['India', 'European Union'],
      transfer_flows: ['India -> EU'],
    },
    retrievedSectionIds: ['gdpr-art-44', 'gdpr-art-17', 'dpdp-sec-16'],
    obligations: [
      {
        obligation_id: 'OB-1',
        framework: 'EU GDPR',
        jurisdiction: 'European Union',
        summary: 'Transfer conditions apply.',
        section_id: 'gdpr-art-44',
        exact_quote: 'Any transfer of personal data shall take place only under conditions.',
        verification: verifyQuoteAgainstSection(sec44, 'Any transfer of personal data shall take place only under conditions.'),
      },
      {
        obligation_id: 'OB-2',
        framework: 'EU GDPR',
        jurisdiction: 'European Union',
        summary: 'Erasure obligation applies.',
        section_id: 'gdpr-art-17',
        exact_quote: 'right to obtain erasure without undue delay',
        verification: verifyQuoteAgainstSection(sec17, 'right to obtain erasure without undue delay'),
      },
    ],
    conflicts: [
      {
        conflict_id: 'CONF-1',
        clause_a: {
          section_id: 'gdpr-art-44',
          clause_label: 'EU GDPR Article 44',
          jurisdiction: 'European Union',
          exact_quote: 'Any transfer of personal data shall take place only under conditions.',
        },
        clause_b: {
          section_id: 'dpdp-sec-16',
          clause_label: 'India DPDP Section 16',
          jurisdiction: 'India',
          exact_quote: 'restrict the transfer of personal data outside India',
        },
        jurisdictions: ['European Union', 'India'],
        why_they_conflict: 'Potential transfer conditions mismatch.',
        classification: 'Potential conflict',
        technical_workaround: 'Use transfer gate.',
        verification_status: 'VERIFIED',
        verified_citations: [],
      },
    ],
    architecturePublished: true,
    architectureControls: [
      {
        control_id: 'CTRL-ERASURE-1',
        right_id: 'right_to_erasure',
        control_type: 'erasure_workflow',
        description: 'Baseline erasure pipeline.',
        deadline_value: null,
        deadline_unit: null,
        cites: [{ section_id: 'gdpr-art-17', exact_quote: 'right to obtain erasure without undue delay' }],
        verifiedCitations: [verifyQuoteAgainstSection(sec17, 'right to obtain erasure without undue delay')],
      },
    ],
    rightsGuardReport: {
      passed: true,
      checkedAt: '2026-12-03T00:00:00Z',
      revisionCount: 0,
      results: [{ right_id: 'right_to_erasure', passed: true, reasons: [], matchedControlIds: ['CTRL-ERASURE-1'] }],
      failureSummary: [],
    },
    verifiedClaims: [],
    blockedClaims: [],
    totalRetries: 0,
    completedAt: '2026-12-03T00:00:00Z',
  };

  const simSec44 = resolveCorpusForExecution([sec44], true)[0];
  const afterRun: PipelineRunOutput = {
    ...beforeRun,
    runId: 'RUN-AFTER',
    isAmendmentSimulation: true,
    amendedSectionIds: ['gdpr-art-44'],
    obligations: [
      {
        obligation_id: 'OB-1',
        framework: 'EU GDPR',
        jurisdiction: 'European Union',
        summary: 'Prohibited cross-border transfer without regional storage.',
        section_id: 'gdpr-art-44',
        exact_quote: 'Any transfer of personal data outside India is prohibited unless regional storage holds the payload.',
        verification: verifyQuoteAgainstSection(simSec44, 'Any transfer of personal data outside India is prohibited unless regional storage holds the payload.'),
      },
      beforeRun.obligations[1], // OB-2 (erasure) unchanged
    ],
    conflicts: [
      {
        ...beforeRun.conflicts[0],
        classification: 'Direct conflict',
        why_they_conflict: 'Prohibition directly collides with cross-border research.',
        technical_workaround: 'Block cross-border egress at Transfer Gateway.',
      },
      {
        conflict_id: 'CONF-NEW-1',
        clause_a: {
          section_id: 'gdpr-art-44',
          clause_label: 'EU GDPR Article 44',
          jurisdiction: 'European Union',
          exact_quote: 'prohibited unless regional storage holds the payload',
        },
        clause_b: {
          section_id: 'gdpr-art-17',
          clause_label: 'EU GDPR Article 17',
          jurisdiction: 'European Union',
          exact_quote: 'right to obtain erasure without undue delay',
        },
        jurisdictions: ['European Union'],
        why_they_conflict: 'New regional storage check affects transfer.',
        classification: 'Potential conflict',
        technical_workaround: 'Tag regional copies.',
        verification_status: 'VERIFIED',
        verified_citations: [],
      },
    ],
    architectureControls: [
      {
        ...beforeRun.architectureControls[0],
        description: 'Rewritten erasure pipeline noting regional storage tags.',
      },
      {
        control_id: 'CTRL-AMEND-1',
        right_id: 'amendment_gdpr-art-44',
        control_type: 'cross_border_transfer_safeguard',
        description: 'Enforce Transfer Gateway egress block.',
        deadline_value: null,
        deadline_unit: null,
        cites: [{ section_id: 'gdpr-art-44', exact_quote: 'prohibited unless regional storage holds the payload' }],
        verifiedCitations: [verifyQuoteAgainstSection(simSec44, 'prohibited unless regional storage holds the payload')],
      },
    ],
  };

  const diff = computeAmendmentDiff(beforeRun, afterRun, 'gdpr-art-44');
  assert.equal(diff.changedConflicts.length, 1);
  assert.equal(diff.changedConflicts[0].before.classification, 'Potential conflict');
  assert.equal(diff.changedConflicts[0].after.classification, 'Direct conflict');
  assert.equal(diff.appearedConflicts.length, 1);
  assert.equal(diff.rewrittenControls.length, 1);
  assert.equal(diff.addedControls.length, 1);
  assert.equal(diff.changedObligations.length, 1);
  assert.equal(diff.changedObligations[0].obligation_id, 'OB-1');

  const simResult: AmendmentSimulationResult = {
    simulationId: 'SIM-1',
    label: 'SIMULATION, NOT ENACTED LAW',
    targetSectionId: 'gdpr-art-44',
    targetSectionLabel: 'EU GDPR · Article 44',
    injectedAt: '2026-12-03T00:00:00Z',
    beforeRun,
    afterRun,
    diff,
  };

  const shockwave = buildShockwaveAnalysis(afterRun, simResult);
  assert.equal(shockwave.hasSimulation, true);
  assert.equal(shockwave.components.length, 7);
  // Only transfer-linked components from OB-1 should be red; deletion_retention & audit_logging & encryption_service stay GREEN
  assert.ok(shockwave.affectedComponentIds.includes('transfer_gateway'));
  assert.ok(shockwave.affectedComponentIds.includes('regional_storage'));
  assert.ok(!shockwave.affectedComponentIds.includes('deletion_retention'));
  assert.ok(!shockwave.affectedComponentIds.includes('audit_logging'));
  assert.ok(shockwave.suggestedModifications.length > 0);
  assert.ok(shockwave.regeneratedTests.length > 0);

  // Legal DNA Graph built dynamically from afterRun
  const dna = buildLegalDnaGraph(afterRun, [sec44, sec17, sec16], [verifiedRight], simResult);
  const nodeTypes = new Set(dna.nodes.map((n) => n.nodeType));
  assert.ok(nodeTypes.has('provision'));
  assert.ok(nodeTypes.has('obligation'));
  assert.ok(nodeTypes.has('business_process'));
  assert.ok(nodeTypes.has('software_component'));
  assert.ok(nodeTypes.has('technical_control'));
  assert.ok(nodeTypes.has('verification_test'));

  const edgeRelations = new Set(dna.edges.map((e) => e.relation));
  assert.ok(edgeRelations.has('establishes'));
  assert.ok(edgeRelations.has('applies to'));
  assert.ok(edgeRelations.has('uses'));
  assert.ok(edgeRelations.has('requires'));
  assert.ok(edgeRelations.has('is checked by'));

  // Clicking a provision highlights downstream chain through test
  const chain = findConnectedLineageChain(dna.nodes, dna.edges, 'prov-gdpr-art-17');
  assert.ok(chain.nodeIds.has('prov-gdpr-art-17'));
  assert.ok(chain.nodeIds.has('ob-OB-2'));
  assert.ok(chain.nodeIds.has('comp-deletion_retention'));
  assert.ok(chain.nodeIds.has('ctrl-CTRL-ERASURE-1'));
  assert.ok(chain.nodeIds.has('test-CTRL-ERASURE-1'));
  assert.ok(!chain.nodeIds.has('prov-gdpr-art-44'));
});

test('Storage persistence handles StorageLike round-trip, throwing storage safely, and JSON export/import preserves originalText and dates', () => {
  const mem = new Map<string, string>();
  const mockStorage: StorageLike = {
    getItem: (k) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k, v) => {
      mem.set(k, v);
    },
    removeItem: (k) => {
      mem.delete(k);
    },
  };

  const sec33: CorpusSection = {
    id: 'gdpr-art-33',
    framework: 'EU GDPR',
    jurisdiction: 'European Union',
    instrument: 'Regulation (EU) 2016/679',
    sectionRef: 'Article 33',
    title: 'Breach notification',
    originalText:
      'In the case of a personal data breach, notify the supervisory authority not later than 72 hours after having become aware of it.',
    normalizedText: normalizeText(
      'In the case of a personal data breach, notify the supervisory authority not later than 72 hours after having become aware of it.'
    ),
    officialSourceUrl: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj',
    publicationDate: '2016-05-04',
    commencementStatus: 'In force',
    effectiveDate: '2018-05-25',
    sourceType: 'demo',
    status: 'READY',
    hypotheticalText:
      'In the case of a personal data breach, notify the supervisory authority not later than 168 hours after having become aware of it.',
    hypotheticalNormalizedText: normalizeText(
      'In the case of a personal data breach, notify the supervisory authority not later than 168 hours after having become aware of it.'
    ),
    isSimulatedAmendment: true,
    amendmentInjectedAt: '2026-12-03T10:00:00Z',
  };

  assert.equal(savePersistedCorpus([sec33], mockStorage), true);
  const loadedCorpus = loadPersistedCorpus(mockStorage);
  assert.ok(loadedCorpus && loadedCorpus.length === 1);
  assert.equal(loadedCorpus[0].originalText, sec33.originalText);
  assert.equal(loadedCorpus[0].publicationDate, '2016-05-04');
  assert.equal(loadedCorpus[0].effectiveDate, '2018-05-25');
  assert.equal(loadedCorpus[0].officialSourceUrl, sec33.officialSourceUrl);
  assert.equal(loadedCorpus[0].hypotheticalText, sec33.hypotheticalText);

  const right = evaluateRightRegistryEntry(
    {
      right_id: 'breach_notification_window',
      label: 'Breach Notification Window',
      source_section_id: 'gdpr-art-33',
      verified_quote: 'not later than 72 hours after having become aware of it',
      required_control_type: 'breach_notification_pipeline',
      deadline: null,
      verification: {
        verified: false,
        section_id: 'gdpr-art-33',
        exact_quote: '',
        charStart: null,
        charEnd: null,
        timestamp: '',
      },
    },
    [sec33]
  );

  assert.equal(savePersistedRights([right], mockStorage), true);
  const loadedRights = loadPersistedRights(mockStorage);
  assert.ok(loadedRights && loadedRights.length === 1);
  assert.equal(loadedRights[0].deadline, '72 hours');

  assert.equal(
    savePersistedAmendments(
      [
        {
          id: 'AMEND-1',
          sectionId: 'gdpr-art-33',
          sectionLabel: 'EU GDPR · Article 33',
          hypotheticalText: sec33.hypotheticalText!,
          updatedAt: '2026-12-03T10:00:00Z',
          label: 'SIMULATION, NOT ENACTED LAW',
        },
      ],
      mockStorage
    ),
    true
  );
  assert.equal(loadPersistedAmendments(mockStorage).length, 1);

  assert.equal(
    savePersistedAnalysis(
      {
        featureDescription: 'Test feature',
        mode: 'demo',
        baselineRunOutput: null,
        lastRunOutput: null,
        amendmentSimulation: null,
        stages: [],
        logs: [],
        blockedClaims: [],
        counters: { verified: 3, blocked: 1, retries: 1 },
      },
      mockStorage
    ),
    true
  );
  const loadedAnalysis = loadPersistedAnalysis(mockStorage);
  assert.equal(loadedAnalysis?.counters.verified, 3);

  // JSON export & import round-trip
  const exportedJson = serializeCorpusToJson([sec33]);
  const parsed = parseCorpusFromJson(exportedJson);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.sections[0].originalText, sec33.originalText);
    assert.equal(parsed.sections[0].publicationDate, '2016-05-04');
    assert.equal(parsed.sections[0].officialSourceUrl, sec33.officialSourceUrl);
    assert.equal(parsed.sections[0].hypotheticalText, sec33.hypotheticalText);
  }

  // Corrupted / throwing storage must never crash
  const throwingStorage: StorageLike = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => {
      throw new Error('SecurityError');
    },
  };
  assert.equal(savePersistedCorpus([sec33], throwingStorage), false);
  assert.equal(loadPersistedCorpus(throwingStorage), null);
  assert.deepEqual(loadPersistedAmendments(throwingStorage), []);
});

test('computeWordDiff highlights changed tokens accurately', () => {
  const tokens = computeWordDiff(
    'notify not later than 72 hours after awareness.',
    'notify not later than 168 hours after awareness.'
  );
  assert.ok(tokens.some((t) => t.type === 'removed' && t.text === '72'));
  assert.ok(tokens.some((t) => t.type === 'added' && t.text === '168'));
  assert.ok(tokens.some((t) => t.type === 'unchanged' && t.text.includes('notify')));
});

test('Amending 72 hours -> 168 hours FAILS Mandatory-Rights Guard, withholds architecture, and flags Regulatory Shockwave RED while tightening 72h -> 24h PASSES', async () => {
  const sec33Orig =
    'In the case of a personal data breach, the controller shall without undue delay and, where feasible, not later than 72 hours after having become aware of it, notify the personal data breach to the supervisory authority.';
  const sec17Orig =
    'The data subject shall have the right to obtain from the controller the erasure of personal data concerning him or her without undue delay.';
  const sec44Orig =
    'Any transfer of personal data to a third country shall take place only if conditions are complied with.';
  const sec16Orig =
    'The Central Government may restrict the transfer of personal data outside India.';

  const makeSec = (
    id: string,
    framework: string,
    jurisdiction: string,
    sectionRef: string,
    originalText: string,
    hypotheticalText?: string
  ): CorpusSection => ({
    id,
    framework,
    jurisdiction,
    instrument: framework,
    sectionRef,
    title: sectionRef,
    originalText,
    normalizedText: normalizeText(originalText),
    officialSourceUrl: 'https://example.org/law',
    publicationDate: '2016-05-04',
    commencementStatus: 'In force',
    effectiveDate: '2018-05-25',
    sourceType: 'demo',
    status: 'READY',
    hypotheticalText,
    hypotheticalNormalizedText: hypotheticalText
      ? normalizeText(hypotheticalText)
      : undefined,
    isSimulatedAmendment: Boolean(hypotheticalText),
  });

  const weakenedCorpus: CorpusSection[] = [
    makeSec(
      'gdpr-art-33',
      'EU GDPR',
      'European Union',
      'Article 33',
      sec33Orig,
      sec33Orig.replace('72 hours', '168 hours')
    ),
    makeSec('gdpr-art-17', 'EU GDPR', 'European Union', 'Article 17', sec17Orig),
    makeSec('gdpr-art-44', 'EU GDPR', 'European Union', 'Article 44', sec44Orig),
    makeSec('dpdp-sec-16', 'India DPDP Act 2023', 'India', 'Section 16', sec16Orig),
  ];

  const rights = [
    evaluateRightRegistryEntry(
      {
        right_id: 'breach_notification_window',
        label: 'Breach Notification Window',
        source_section_id: 'gdpr-art-33',
        verified_quote: 'not later than 72 hours after having become aware of it',
        required_control_type: 'breach_notification_pipeline',
        deadline: null,
        verification: {
          verified: false,
          section_id: 'gdpr-art-33',
          exact_quote: '',
          charStart: null,
          charEnd: null,
          timestamp: '',
        },
      },
      weakenedCorpus
    ),
    evaluateRightRegistryEntry(
      {
        right_id: 'right_to_erasure',
        label: 'Right to Erasure',
        source_section_id: 'gdpr-art-17',
        verified_quote: 'erasure of personal data concerning him or her without undue delay',
        required_control_type: 'erasure_workflow',
        deadline: null,
        verification: {
          verified: false,
          section_id: 'gdpr-art-17',
          exact_quote: '',
          charStart: null,
          charEnd: null,
          timestamp: '',
        },
      },
      weakenedCorpus
    ),
  ];

  const noopCallbacks = {
    onStagesUpdate: () => {},
    onLog: () => {},
    onCountersUpdate: () => {},
  };

  const baselineRun = await runSixStagePipeline({
    mode: 'demo',
    featureDescription: DEMO_SCENARIO_PROMPT,
    corpus: weakenedCorpus,
    rightsRegistry: rights,
    useHypotheticalAmendments: false,
    callbacks: noopCallbacks,
  });
  assert.equal(baselineRun.rightsGuardReport?.passed, true);
  assert.equal(baselineRun.architecturePublished, true);

  const weakenedRun = await runSixStagePipeline({
    mode: 'demo',
    featureDescription: DEMO_SCENARIO_PROMPT,
    corpus: weakenedCorpus,
    rightsRegistry: rights,
    useHypotheticalAmendments: true,
    callbacks: noopCallbacks,
  });

  // Original corpus object must NEVER be overwritten
  assert.equal(weakenedCorpus[0].originalText, sec33Orig);

  // Rights Guard MUST FAIL naming breach_notification_window and 72h -> 168h
  assert.equal(weakenedRun.rightsGuardReport?.passed, false);
  assert.equal(weakenedRun.architecturePublished, false);
  const breachCheck = weakenedRun.rightsGuardReport?.results.find(
    (r) => r.right_id === 'breach_notification_window'
  );
  assert.ok(breachCheck && breachCheck.passed === false);
  assert.ok(
    breachCheck.reasons.some((reason) => reason.includes('72 hours') && reason.includes('168 hours'))
  );

  const diff = computeAmendmentDiff(
    baselineRun,
    weakenedRun,
    'gdpr-art-33',
    sec33Orig,
    weakenedCorpus[0].hypotheticalText!
  );
  assert.ok(diff.statuteWordDiff.some((t) => t.type === 'removed' && t.text === '72'));
  assert.ok(diff.statuteWordDiff.some((t) => t.type === 'added' && t.text === '168'));

  const shockwave = buildShockwaveAnalysis(weakenedRun, {
    simulationId: 'SIM-WEAK',
    label: 'SIMULATION, NOT ENACTED LAW',
    targetSectionId: 'gdpr-art-33',
    targetSectionLabel: 'EU GDPR · Article 33',
    injectedAt: '2026-12-03T00:00:00Z',
    beforeRun: baselineRun,
    afterRun: weakenedRun,
    diff,
  });
  // Breach / audit component turns RED; unlinked deletion_retention stays GREEN
  assert.ok(shockwave.affectedComponentIds.includes('audit_logging'));
  assert.ok(!shockwave.affectedComponentIds.includes('deletion_retention'));

  // Tightening 72 hours -> 24 hours does NOT weaken the right and PASSES
  const tightenedCorpus = weakenedCorpus.map((s) =>
    s.id === 'gdpr-art-33'
      ? makeSec(
          'gdpr-art-33',
          'EU GDPR',
          'European Union',
          'Article 33',
          sec33Orig,
          sec33Orig.replace('72 hours', '24 hours')
        )
      : s
  );
  const evalTight = evaluateRightsWeakeningUnderAmendments(
    rights,
    resolveCorpusForExecution(tightenedCorpus, false),
    resolveCorpusForExecution(tightenedCorpus, true)
  );
  assert.equal(evalTight.weakeningViolations.size, 0);

  const tightenedRun = await runSixStagePipeline({
    mode: 'demo',
    featureDescription: DEMO_SCENARIO_PROMPT,
    corpus: tightenedCorpus,
    rightsRegistry: rights,
    useHypotheticalAmendments: true,
    callbacks: noopCallbacks,
  });
  assert.equal(tightenedRun.rightsGuardReport?.passed, true);
  assert.equal(tightenedRun.architecturePublished, true);
});


