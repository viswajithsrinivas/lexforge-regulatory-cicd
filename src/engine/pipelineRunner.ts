import type {
  AgentClaim,
  ArchitectureControl,
  BlockedClaim,
  ConflictClassification,
  ConflictFinding,
  CorpusSection,
  FeatureAnalysisResult,
  ObligationItem,
  PipelineLogEntry,
  PipelineRunOutput,
  PipelineStageId,
  PipelineStageState,
  RightRegistryEntry,
  RightsGuardReport,
  VerifiedClaim,
} from '../types/lexforge';
import { resolveCorpusForExecution } from './amendmentDiff';
import { auditClaimsBatch, verifyCitationById } from './citationFirewall';
import {
  buildDemoArchitectureControls,
  buildDemoConflicts,
  buildDemoFeatureAnalysis,
  buildDemoObligationClaims,
  checkCorpusReadiness,
} from './demoRunner';
import {
  evaluateArchitectureAgainstRights,
  evaluateRightsWeakeningUnderAmendments,
} from './rightsGuard';

const VALID_CLASSIFICATIONS = new Set<ConflictClassification>([
  'Direct conflict',
  'Potential conflict',
  'Apparent conflict',
  'Compatible',
  'Insufficient evidence',
]);

export function createInitialStages(): PipelineStageState[] {
  return [
    {
      id: 'feature_analyst',
      order: 1,
      name: 'Feature Analyst',
      status: 'pending',
      startTime: null,
      endTime: null,
      durationMs: null,
      retryCount: 0,
      summary: 'Awaiting run',
      error: null,
      verifiedCount: 0,
      blockedCount: 0,
    },
    {
      id: 'retriever',
      order: 2,
      name: 'Retriever',
      status: 'pending',
      startTime: null,
      endTime: null,
      durationMs: null,
      retryCount: 0,
      summary: 'Awaiting run',
      error: null,
      verifiedCount: 0,
      blockedCount: 0,
    },
    {
      id: 'obligation_mapper',
      order: 3,
      name: 'Obligation Mapper',
      status: 'pending',
      startTime: null,
      endTime: null,
      durationMs: null,
      retryCount: 0,
      summary: 'Awaiting run',
      error: null,
      verifiedCount: 0,
      blockedCount: 0,
    },
    {
      id: 'conflict_detector',
      order: 4,
      name: 'Conflict Detector',
      status: 'pending',
      startTime: null,
      endTime: null,
      durationMs: null,
      retryCount: 0,
      summary: 'Awaiting run',
      error: null,
      verifiedCount: 0,
      blockedCount: 0,
    },
    {
      id: 'architect',
      order: 5,
      name: 'Architect',
      status: 'pending',
      startTime: null,
      endTime: null,
      durationMs: null,
      retryCount: 0,
      summary: 'Awaiting run',
      error: null,
      verifiedCount: 0,
      blockedCount: 0,
    },
    {
      id: 'verifier',
      order: 6,
      name: 'Verifier (Citation Firewall + Rights Guard)',
      status: 'pending',
      startTime: null,
      endTime: null,
      durationMs: null,
      retryCount: 0,
      summary: 'Awaiting run',
      error: null,
      verifiedCount: 0,
      blockedCount: 0,
    },
  ];
}

export interface PipelineCallbacks {
  onStagesUpdate: (stages: PipelineStageState[]) => void;
  onLog: (entry: PipelineLogEntry) => void;
  onCountersUpdate: (counts: {
    verified: number;
    blocked: number;
    retries: number;
  }) => void;
}

export interface RunPipelineOptions {
  mode: 'demo' | 'live';
  featureDescription: string;
  corpus: CorpusSection[];
  rightsRegistry: RightRegistryEntry[];
  injectFakeCitation?: boolean;
  simulateRightsFailure?: boolean;
  useHypotheticalAmendments?: boolean;
  callbacks: PipelineCallbacks;
}

export interface LiveAgentApiError extends Error {
  suggestDemoMode?: boolean;
  code?: string;
}

async function callLiveAgentStage<T>(payload: Record<string, unknown>): Promise<T> {
  const res = await fetch('/api/agents/run-stage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const json = await res.json();
  if (!res.ok) {
    const err = new Error(
      json?.error || `Live agent call failed with status ${res.status}`
    ) as LiveAgentApiError;
    err.suggestDemoMode = Boolean(json?.suggestDemoMode);
    err.code = json?.code;
    throw err;
  }
  return json.data as T;
}

function pauseDemoStep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runSixStagePipeline(
  options: RunPipelineOptions
): Promise<PipelineRunOutput> {
  const {
    mode,
    featureDescription,
    corpus: rawCorpus,
    rightsRegistry: rawRightsRegistry,
    injectFakeCitation = false,
    simulateRightsFailure = false,
    useHypotheticalAmendments = false,
    callbacks,
  } = options;

  const baselineCorpus = resolveCorpusForExecution(rawCorpus, false);
  const corpus = resolveCorpusForExecution(rawCorpus, useHypotheticalAmendments);
  const weakeningEval = useHypotheticalAmendments
    ? evaluateRightsWeakeningUnderAmendments(
        rawRightsRegistry,
        baselineCorpus,
        corpus
      )
    : {
        effectiveRights: rawRightsRegistry,
        weakeningViolations: new Map<string, string[]>(),
      };
  const rightsRegistry = weakeningEval.effectiveRights;
  const weakeningViolations = weakeningEval.weakeningViolations;
  const amendedSectionIds = corpus
    .filter((s) => s.isSimulatedAmendment)
    .map((s) => s.id);
  const isAmendmentSimulation =
    useHypotheticalAmendments && amendedSectionIds.length > 0;

  const isSimulated = mode === 'demo';
  const runId = `RUN-${Date.now().toString(36).toUpperCase()}`;
  let stages = createInitialStages();

  const verifiedClaims: VerifiedClaim[] = [];
  const blockedClaims: BlockedClaim[] = [];
  let totalRetries = 0;
  let logSeq = 0;

  const emitLog = (
    stage: PipelineStageId | 'system',
    level: PipelineLogEntry['level'],
    eventType: PipelineLogEntry['eventType'],
    message: string,
    detail?: string
  ) => {
    logSeq += 1;
    callbacks.onLog({
      id: `${runId}-L${logSeq}`,
      timestamp: new Date().toISOString(),
      stage,
      level,
      eventType,
      message,
      detail,
    });
  };

  const syncCounters = () => {
    callbacks.onCountersUpdate({
      verified: verifiedClaims.length,
      blocked: blockedClaims.length,
      retries: totalRetries,
    });
  };

  const updateStage = (
    id: PipelineStageId,
    patch: Partial<PipelineStageState>
  ) => {
    stages = stages.map((st) => (st.id === id ? { ...st, ...patch } : st));
    callbacks.onStagesUpdate(stages);
  };

  const startStage = (id: PipelineStageId, summary: string) => {
    const now = new Date().toISOString();
    updateStage(id, {
      status: 'running',
      startTime: now,
      endTime: null,
      durationMs: null,
      summary,
      error: null,
    });
    emitLog(id, 'info', 'stage_state', `Stage started: ${summary}`);
    return Date.now();
  };

  const finishStage = (
    id: PipelineStageId,
    startedMs: number,
    status: 'passed' | 'failed',
    patch: Partial<PipelineStageState>
  ) => {
    const endIso = new Date().toISOString();
    updateStage(id, {
      status,
      endTime: endIso,
      durationMs: Math.max(1, Date.now() - startedMs),
      ...patch,
    });
    emitLog(
      id,
      status === 'passed' ? 'success' : 'error',
      'stage_state',
      status === 'passed'
        ? `Stage passed: ${patch.summary || id}`
        : `Stage failed: ${patch.error || patch.summary || id}`
    );
  };

  syncCounters();

  // Check corpus readiness up front
  const readiness = checkCorpusReadiness(corpus);
  if (!readiness.canRun) {
    const s2Start = startStage('retriever', 'Checking corpus text readiness...');
    finishStage('retriever', s2Start, 'failed', {
      summary: 'Corpus missing official statute text',
      error: readiness.blockingReason,
    });
    const s6Start = startStage('verifier', 'Halting publication due to missing corpus text');
    finishStage('verifier', s6Start, 'failed', {
      summary: 'Cannot verify claims against empty corpus',
      error: readiness.blockingReason,
    });
    throw new Error(readiness.blockingReason || 'Corpus has no populated sections.');
  }

  if (readiness.missingSections.length > 0) {
    emitLog(
      'system',
      'warn',
      'stage_state',
      `${readiness.missingSections.length} corpus section(s) have status NEEDS OFFICIAL TEXT and will be excluded from retrieval and citation.`,
      readiness.missingSections.map((s) => `${s.framework} ${s.sectionRef}`).join(', ')
    );
  }

  const readyCorpusPayload = readiness.readySections.map((s) => ({
    id: s.id,
    framework: s.framework,
    jurisdiction: s.jurisdiction,
    instrument: s.instrument,
    sectionRef: s.sectionRef,
    title: s.title,
    originalText: s.originalText,
  }));

  // =========================================================================
  // STAGE 1: FEATURE ANALYST
  // =========================================================================
  const s1Start = startStage(
    'feature_analyst',
    isSimulated
      ? 'SIMULATED (deterministic demo): Analyzing product feature flows'
      : 'Analyzing product feature via Gemini'
  );

  let featureAnalysis: FeatureAnalysisResult | null = null;
  try {
    if (isSimulated) {
      await pauseDemoStep(140);
      emitLog(
        'feature_analyst',
        'info',
        'agent_call',
        'SIMULATED (deterministic demo): Feature Analyst extracted data categories and cross-border flows.'
      );
      featureAnalysis = buildDemoFeatureAnalysis(
        featureDescription,
        readiness.readySections
      );
    } else {
      emitLog(
        'feature_analyst',
        'info',
        'agent_call',
        'Calling Gemini server proxy for Stage 1 Feature Analyst'
      );
      featureAnalysis = await callLiveAgentStage<FeatureAnalysisResult>({
        stage: 'feature_analyst',
        featureDescription,
        corpus: readyCorpusPayload,
      });
    }
    finishStage('feature_analyst', s1Start, 'passed', {
      summary: `${isSimulated ? 'SIMULATED (deterministic demo): ' : ''}Identified ${featureAnalysis.jurisdictions_involved.length} jurisdiction(s) & ${featureAnalysis.transfer_flows.length} transfer flow(s).`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Feature Analyst failed';
    finishStage('feature_analyst', s1Start, 'failed', {
      summary: 'Feature Analyst error',
      error: msg,
    });
    throw err;
  }

  // =========================================================================
  // STAGE 2: RETRIEVER
  // =========================================================================
  const s2Start = startStage(
    'retriever',
    isSimulated
      ? 'SIMULATED (deterministic demo): Selecting populated corpus sections'
      : 'Retrieving relevant populated corpus sections via Gemini'
  );

  let retrievedSectionIds: string[] = [];
  try {
    if (isSimulated) {
      await pauseDemoStep(120);
      retrievedSectionIds = readiness.readySections.map((s) => s.id);
      emitLog(
        'retriever',
        'info',
        'agent_call',
        `SIMULATED (deterministic demo): Retrieved ${retrievedSectionIds.length} READY section(s). Excluded ${readiness.missingSections.length} empty section(s).`
      );
    } else {
      emitLog(
        'retriever',
        'info',
        'agent_call',
        'Calling Gemini server proxy for Stage 2 Retriever'
      );
      const res = await callLiveAgentStage<{
        selected_section_ids: string[];
        retrieval_rationale: string;
      }>({
        stage: 'retriever',
        featureDescription,
        corpus: readyCorpusPayload,
        featureAnalysis,
      });
      const readySet = new Set(readiness.readySections.map((s) => s.id));
      retrievedSectionIds = (res.selected_section_ids || []).filter((id) =>
        readySet.has(id)
      );
      if (retrievedSectionIds.length === 0) {
        retrievedSectionIds = readiness.readySections.map((s) => s.id);
      }
    }

    finishStage('retriever', s2Start, 'passed', {
      summary: `${isSimulated ? 'SIMULATED (deterministic demo): ' : ''}Retrieved ${retrievedSectionIds.length} citable section(s); ${readiness.missingSections.length} skipped (NEEDS OFFICIAL TEXT).`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Retriever failed';
    finishStage('retriever', s2Start, 'failed', {
      summary: 'Retriever error',
      error: msg,
    });
    throw err;
  }

  // =========================================================================
  // STAGE 3: OBLIGATION MAPPER (with Citation Firewall + 1 Retry)
  // =========================================================================
  const s3Start = startStage(
    'obligation_mapper',
    isSimulated
      ? 'SIMULATED (deterministic demo): Mapping statutory obligations'
      : 'Mapping statutory obligations via Gemini'
  );

  const verifiedObligations: Array<
    ObligationItem & { verification: VerifiedClaim['verification'] }
  > = [];

  try {
    let rawObligations: ObligationItem[] = [];
    if (isSimulated) {
      await pauseDemoStep(160);
      rawObligations = buildDemoObligationClaims(
        readiness.readySections,
        injectFakeCitation
      ).obligations;
      emitLog(
        'obligation_mapper',
        'info',
        'agent_call',
        `SIMULATED (deterministic demo): Generated ${rawObligations.length} obligation claim(s) for Citation Firewall audit.`
      );
    } else {
      emitLog(
        'obligation_mapper',
        'info',
        'agent_call',
        'Calling Gemini server proxy for Stage 3 Obligation Mapper'
      );
      const res = await callLiveAgentStage<{ obligations: ObligationItem[] }>({
        stage: 'obligation_mapper',
        featureDescription,
        corpus: readyCorpusPayload,
        retrievedSectionIds,
      });
      rawObligations = res.obligations || [];
    }

    const toClaims = (items: ObligationItem[]): AgentClaim[] =>
      items.map((ob) => ({
        claimId: ob.obligation_id,
        agentStage: 'obligation_mapper',
        claim: ob.summary,
        section_id: ob.section_id,
        exact_quote: ob.exact_quote,
      }));

    let audit = auditClaimsBatch(
      toClaims(rawObligations),
      corpus,
      false,
      isSimulated
    );

    if (audit.blocked.length > 0) {
      totalRetries += 1;
      updateStage('obligation_mapper', {
        status: 'retrying',
        retryCount: 1,
        summary: `Citation Firewall flagged ${audit.blocked.length} unverified quote(s); retrying agent once...`,
      });
      const failureReasons = audit.blocked
        .map((b) => `[${b.section_id}] ${b.verification.reason}`)
        .join(' | ');
      emitLog(
        'obligation_mapper',
        'warn',
        'retry',
        `Retrying Obligation Mapper once due to ${audit.blocked.length} failed citation(s).`,
        failureReasons
      );

      if (isSimulated) {
        await pauseDemoStep(140);
        // In Demo Mode with injectFakeCitation, the fabricated citation remains unverified after retry to demonstrate hard blocking
        rawObligations = buildDemoObligationClaims(
          readiness.readySections,
          injectFakeCitation
        ).obligations;
      } else {
        const retryRes = await callLiveAgentStage<{
          obligations: ObligationItem[];
        }>({
          stage: 'obligation_mapper',
          featureDescription,
          corpus: readyCorpusPayload,
          retrievedSectionIds,
          retryReason: `Your previous output contained unverified quotes: ${failureReasons}. Copy exact_quote VERBATIM from the section text.`,
        });
        rawObligations = retryRes.obligations || [];
      }

      audit = auditClaimsBatch(
        toClaims(rawObligations),
        corpus,
        true,
        isSimulated
      );
    }

    for (const v of audit.verified) {
      verifiedClaims.push(v);
      const matchOb = rawObligations.find((o) => o.obligation_id === v.claimId);
      if (matchOb) {
        verifiedObligations.push({ ...matchOb, verification: v.verification });
      }
      emitLog(
        'obligation_mapper',
        'success',
        'quote_verified',
        `Verified quote in ${v.section_id} (chars ${v.verification.charStart}-${v.verification.charEnd})`,
        v.exact_quote
      );
    }

    for (const b of audit.blocked) {
      blockedClaims.push(b);
      emitLog(
        'obligation_mapper',
        'error',
        'quote_blocked',
        `BLOCKED claim "${b.claimId}" after retry: ${b.verification.reason}`,
        b.exact_quote
      );
    }

    syncCounters();

    finishStage('obligation_mapper', s3Start, 'passed', {
      retryCount: totalRetries > 0 ? 1 : 0,
      verifiedCount: audit.verified.length,
      blockedCount: audit.blocked.length,
      summary: `${isSimulated ? 'SIMULATED (deterministic demo): ' : ''}Verified ${audit.verified.length} obligation(s); blocked ${audit.blocked.length}.`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Obligation Mapper failed';
    finishStage('obligation_mapper', s3Start, 'failed', {
      summary: 'Obligation Mapper error',
      error: msg,
    });
    throw err;
  }

  // =========================================================================
  // STAGE 4: CONFLICT DETECTOR (with Citation Firewall + 1 Retry)
  // =========================================================================
  const s4Start = startStage(
    'conflict_detector',
    isSimulated
      ? 'SIMULATED (deterministic demo): Detecting cross-jurisdictional conflicts'
      : 'Detecting cross-jurisdictional conflicts via Gemini'
  );

  const verifiedConflicts: ConflictFinding[] = [];
  let stage4Retries = 0;

  try {
    let draftConflicts = isSimulated
      ? buildDemoConflicts(readiness.readySections, injectFakeCitation)
      : (
          await callLiveAgentStage<{
            conflicts: Array<{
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
              classification: ConflictClassification;
              technical_workaround: string;
            }>;
          }>({
            stage: 'conflict_detector',
            featureDescription,
            corpus: readyCorpusPayload,
            retrievedSectionIds,
            obligations: verifiedObligations,
          })
        ).conflicts || [];

    if (isSimulated) {
      await pauseDemoStep(160);
      emitLog(
        'conflict_detector',
        'info',
        'agent_call',
        `SIMULATED (deterministic demo): Evaluating ${draftConflicts.length} candidate conflict pair(s).`
      );
    } else {
      emitLog(
        'conflict_detector',
        'info',
        'agent_call',
        `Gemini returned ${draftConflicts.length} candidate conflict pair(s).`
      );
    }

    const verifyDraftConflicts = (drafts: typeof draftConflicts) => {
      const passed: ConflictFinding[] = [];
      const failedClaims: BlockedClaim[] = [];
      const passedClaims: VerifiedClaim[] = [];

      for (const d of drafts) {
        const recA = verifyCitationById(
          d.clause_a.section_id,
          d.clause_a.exact_quote,
          corpus
        );
        const recB = verifyCitationById(
          d.clause_b.section_id,
          d.clause_b.exact_quote,
          corpus
        );

        if (recA.verified && recB.verified) {
          const safeClass: ConflictClassification = VALID_CLASSIFICATIONS.has(
            d.classification
          )
            ? d.classification
            : 'Insufficient evidence';
          passed.push({
            conflict_id: d.conflict_id,
            clause_a: d.clause_a,
            clause_b: d.clause_b,
            jurisdictions: Array.from(
              new Set([d.clause_a.jurisdiction, d.clause_b.jurisdiction])
            ),
            why_they_conflict: d.why_they_conflict,
            classification: safeClass,
            technical_workaround: d.technical_workaround,
            verification_status: 'VERIFIED',
            verified_citations: [recA, recB],
            isSimulated,
          });
          passedClaims.push(
            {
              claimId: `${d.conflict_id}-A`,
              agentStage: 'conflict_detector',
              claim: `${d.clause_a.clause_label}: ${d.why_they_conflict}`,
              section_id: d.clause_a.section_id,
              exact_quote: d.clause_a.exact_quote,
              verification: recA,
              isSimulated,
            },
            {
              claimId: `${d.conflict_id}-B`,
              agentStage: 'conflict_detector',
              claim: `${d.clause_b.clause_label}: ${d.why_they_conflict}`,
              section_id: d.clause_b.section_id,
              exact_quote: d.clause_b.exact_quote,
              verification: recB,
              isSimulated,
            }
          );
        } else {
          if (!recA.verified) {
            failedClaims.push({
              claimId: `${d.conflict_id}-A`,
              agentStage: 'conflict_detector',
              claim: `Conflict finding ${d.conflict_id} Clause A (${d.clause_a.clause_label})`,
              section_id: d.clause_a.section_id,
              exact_quote: d.clause_a.exact_quote,
              verification: recA,
              retryAttempted: stage4Retries > 0,
              isSimulated,
            });
          }
          if (!recB.verified) {
            failedClaims.push({
              claimId: `${d.conflict_id}-B`,
              agentStage: 'conflict_detector',
              claim: `Conflict finding ${d.conflict_id} Clause B (${d.clause_b.clause_label})`,
              section_id: d.clause_b.section_id,
              exact_quote: d.clause_b.exact_quote,
              verification: recB,
              retryAttempted: stage4Retries > 0,
              isSimulated,
            });
          }
        }
      }

      return { passed, failedClaims, passedClaims };
    };

    let conflictCheck = verifyDraftConflicts(draftConflicts);
    if (conflictCheck.failedClaims.length > 0) {
      stage4Retries = 1;
      totalRetries += 1;
      const reason = conflictCheck.failedClaims
        .map((f) => `[${f.section_id}] ${f.verification.reason}`)
        .join(' | ');
      updateStage('conflict_detector', {
        status: 'retrying',
        retryCount: 1,
        summary: `Citation Firewall rejected ${conflictCheck.failedClaims.length} conflict quote(s); retrying once...`,
      });
      emitLog(
        'conflict_detector',
        'warn',
        'retry',
        `Retrying Conflict Detector once due to ${conflictCheck.failedClaims.length} failed conflict citation(s).`,
        reason
      );

      if (isSimulated) {
        await pauseDemoStep(140);
        draftConflicts = buildDemoConflicts(
          readiness.readySections,
          injectFakeCitation
        );
      } else {
        const retryRes = await callLiveAgentStage<{
          conflicts: typeof draftConflicts;
        }>({
          stage: 'conflict_detector',
          featureDescription,
          corpus: readyCorpusPayload,
          retrievedSectionIds,
          obligations: verifiedObligations,
          retryReason: `Previous conflict quotes failed Citation Firewall: ${reason}. Return exact VERBATIM substrings only.`,
        });
        draftConflicts = retryRes.conflicts || [];
      }

      conflictCheck = verifyDraftConflicts(draftConflicts);
    }

    verifiedConflicts.push(...conflictCheck.passed);
    for (const vc of conflictCheck.passedClaims) {
      verifiedClaims.push(vc);
      emitLog(
        'conflict_detector',
        'success',
        'quote_verified',
        `Verified conflict quote in ${vc.section_id} (chars ${vc.verification.charStart}-${vc.verification.charEnd})`,
        vc.exact_quote
      );
    }
    for (const bc of conflictCheck.failedClaims) {
      blockedClaims.push({ ...bc, retryAttempted: true });
      emitLog(
        'conflict_detector',
        'error',
        'quote_blocked',
        `BLOCKED conflict quote "${bc.claimId}" after retry and excluded row from Conflict Matrix.`,
        bc.exact_quote
      );
    }

    syncCounters();

    finishStage('conflict_detector', s4Start, 'passed', {
      retryCount: stage4Retries,
      verifiedCount: conflictCheck.passedClaims.length,
      blockedCount: conflictCheck.failedClaims.length,
      summary: `${isSimulated ? 'SIMULATED (deterministic demo): ' : ''}Published ${verifiedConflicts.length} verified conflict row(s); blocked ${conflictCheck.failedClaims.length} unverified quote(s).`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Conflict Detector failed';
    finishStage('conflict_detector', s4Start, 'failed', {
      summary: 'Conflict Detector error',
      error: msg,
    });
    throw err;
  }

  // =========================================================================
  // STAGE 5: ARCHITECT + STAGE 6: VERIFIER (Rights Guard max 2 revisions)
  // =========================================================================
  const s5Start = startStage(
    'architect',
    isSimulated
      ? 'SIMULATED (deterministic demo): Synthesizing structured compliance controls'
      : 'Synthesizing structured compliance controls via Gemini'
  );

  const validRightsInput = rightsRegistry
    .filter((r) => r.verification.verified || weakeningViolations.has(r.right_id))
    .map((r) => ({
      right_id: r.right_id,
      label: r.label,
      source_section_id: r.source_section_id,
      verified_quote: r.verified_quote,
      required_control_type: r.required_control_type,
      deadline: r.deadline,
    }));

  let architectRevisions = 0;
  let guardEval = evaluateArchitectureAgainstRights(
    [],
    rightsRegistry,
    corpus,
    0,
    weakeningViolations
  );
  let lastControls: ArchitectureControl[] = [];

  try {
    for (let attempt = 0; attempt <= 2; attempt++) {
      if (attempt > 0) {
        architectRevisions = attempt;
        totalRetries += 1;
        const rejectReasons = guardEval.report.failureSummary.join(' | ');
        updateStage('architect', {
          status: 'retrying',
          retryCount: attempt,
          summary: `Rights Guard rejected architecture; revision ${attempt}/2 in progress...`,
        });
        emitLog(
          'architect',
          'warn',
          'retry',
          `Mandatory-Rights Guard rejected architecture; requesting Architect revision ${attempt}/2.`,
          rejectReasons
        );
      }

      if (isSimulated) {
        await pauseDemoStep(150);
        lastControls = buildDemoArchitectureControls(
          rightsRegistry,
          readiness.readySections,
          {
            simulateViolation: simulateRightsFailure,
            revisionAttempt: attempt,
            weakeningViolations,
          }
        );
        emitLog(
          'architect',
          'info',
          'agent_call',
          `SIMULATED (deterministic demo): Architect produced ${lastControls.length} structured control(s) (attempt ${attempt + 1}).`
        );
      } else {
        emitLog(
          'architect',
          'info',
          'agent_call',
          `Calling Gemini server proxy for Stage 5 Architect (attempt ${attempt + 1})`
        );
        const res = await callLiveAgentStage<{ controls: ArchitectureControl[] }>({
          stage: 'architect',
          featureDescription,
          corpus: readyCorpusPayload,
          retrievedSectionIds,
          conflicts: verifiedConflicts,
          rightsRegistry: validRightsInput,
          retryReason:
            attempt > 0
              ? `Rights Guard rejected previous controls: ${guardEval.report.failureSummary.join('; ')}. Fix ALL violations without weakening deadlines or omitting required_control_type.`
              : undefined,
        });
        lastControls = res.controls || [];
      }

      guardEval = evaluateArchitectureAgainstRights(
        lastControls,
        rightsRegistry,
        corpus,
        attempt,
        weakeningViolations
      );

      for (const r of guardEval.report.results) {
        emitLog(
          'verifier',
          r.passed ? 'success' : 'error',
          'rights_check',
          `Rights Guard check for "${r.right_id}": ${r.passed ? 'PASSED' : 'FAILED'}`,
          r.reasons.join(' | ') || `Matched controls: ${r.matchedControlIds.join(', ')}`
        );
      }

      if (guardEval.report.passed || weakeningViolations.size > 0) {
        break;
      }
    }

    syncCounters();

    if (guardEval.report.passed) {
      for (const ctrl of guardEval.verifiedControls) {
        for (const vc of ctrl.verifiedCitations) {
          verifiedClaims.push({
            claimId: `${ctrl.control_id}-${vc.section_id}`,
            agentStage: 'architect',
            claim: `${ctrl.control_type}: ${ctrl.description}`,
            section_id: vc.section_id,
            exact_quote: vc.exact_quote,
            verification: vc,
            isSimulated,
          });
        }
      }
      syncCounters();

      finishStage('architect', s5Start, 'passed', {
        retryCount: architectRevisions,
        verifiedCount: guardEval.verifiedControls.reduce(
          (acc, c) => acc + c.verifiedCitations.length,
          0
        ),
        blockedCount: 0,
        summary: `${isSimulated ? 'SIMULATED (deterministic demo): ' : ''}Produced ${guardEval.verifiedControls.length} verified control(s) across ${architectRevisions} revision(s).`,
      });
    } else {
      for (const bc of guardEval.blockedControlCitations) {
        blockedClaims.push({
          claimId: bc.control_id,
          agentStage: 'architect',
          claim: `Architecture control ${bc.control_id} citation`,
          section_id: bc.section_id,
          exact_quote: bc.exact_quote,
          retryAttempted: true,
          verification: {
            verified: false,
            section_id: bc.section_id,
            exact_quote: bc.exact_quote,
            charStart: null,
            charEnd: null,
            timestamp: new Date().toISOString(),
            reason: bc.reason,
          },
          isSimulated,
        });
      }
      syncCounters();

      finishStage('architect', s5Start, 'failed', {
        retryCount: architectRevisions,
        verifiedCount: 0,
        blockedCount: guardEval.blockedControlCitations.length,
        summary: `Architecture REJECTED after ${architectRevisions} revision(s); not published.`,
        error: guardEval.report.failureSummary.join(' | '),
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Architect failed';
    finishStage('architect', s5Start, 'failed', {
      summary: 'Architect error',
      error: msg,
    });
    throw err;
  }

  // =========================================================================
  // STAGE 6: VERIFIER (Citation Firewall + Mandatory-Rights Guard)
  // =========================================================================
  const s6Start = startStage(
    'verifier',
    'Running final deterministic Citation Firewall & Mandatory-Rights Guard sign-off'
  );

  if (isSimulated) {
    await pauseDemoStep(100);
  }

  const rightsReport: RightsGuardReport = guardEval.report;
  const architecturePublished = rightsReport.passed;

  if (!architecturePublished) {
    const errText =
      rightsReport.failureSummary.join(' | ') ||
      'Mandatory-Rights Guard failed verification.';
    finishStage('verifier', s6Start, 'failed', {
      verifiedCount: verifiedClaims.length,
      blockedCount: blockedClaims.length,
      summary: `Verification FAILED — Architecture withheld (${rightsReport.failureSummary.length} violation(s)).`,
      error: errText,
    });
  } else {
    finishStage('verifier', s6Start, 'passed', {
      verifiedCount: verifiedClaims.length,
      blockedCount: blockedClaims.length,
      summary: `Passed Citation Firewall (${verifiedClaims.length} verified, ${blockedClaims.length} blocked) & Mandatory-Rights Guard (${rightsReport.results.length} right(s) enforced).`,
    });
  }

  return {
    runId,
    mode,
    featureDescription,
    isSimulated,
    isAmendmentSimulation,
    amendedSectionIds,
    featureAnalysis,
    retrievedSectionIds,
    obligations: verifiedObligations,
    conflicts: verifiedConflicts,
    architecturePublished,
    architectureControls: architecturePublished ? guardEval.verifiedControls : [],
    rightsGuardReport: rightsReport,
    verifiedClaims,
    blockedClaims,
    totalRetries,
    completedAt: new Date().toISOString(),
  };
}
