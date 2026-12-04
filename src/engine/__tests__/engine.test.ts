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
} from '../rightsGuard';
import { checkCorpusReadiness } from '../demoRunner';
import { generateMarkdownExport } from '../markdownExport';
import type { CorpusSection, RightRegistryEntry } from '../../types/lexforge';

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
