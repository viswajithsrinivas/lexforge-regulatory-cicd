import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FlaskConical,
  Loader2,
  Play,
  RotateCcw,
  ShieldBan,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { DEMO_SCENARIO_PROMPT } from '../data/demoCorpus';
import { checkCorpusReadiness } from '../engine/demoRunner';
import type {
  AmendmentSimulationResult,
  BlockedClaim,
  CorpusSection,
  PipelineLogEntry,
  PipelineRunOutput,
  PipelineStageState,
  PipelineStageStatus,
  RightRegistryEntry,
} from '../types/lexforge';
import { AmendmentDiffPanel } from './AmendmentDiffPanel';

interface PipelineViewProps {
  mode: 'demo' | 'live';
  onModeChange: (mode: 'demo' | 'live') => void;
  featureDescription: string;
  onFeatureDescriptionChange: (val: string) => void;
  corpus: CorpusSection[];
  rightsRegistry: RightRegistryEntry[];
  stages: PipelineStageState[];
  logs: PipelineLogEntry[];
  blockedClaims: BlockedClaim[];
  isRunning: boolean;
  pipelineError: { message: string; suggestDemoMode?: boolean } | null;
  lastRunOutput: PipelineRunOutput | null;
  amendmentSimulation: AmendmentSimulationResult | null;
  onRunPipeline: (opts: {
    injectFakeCitation: boolean;
    simulateRightsFailure: boolean;
  }) => Promise<void>;
  onInjectAmendmentAndRerun: (
    sectionId: string,
    hypotheticalText: string
  ) => Promise<void>;
  onRevertSimulatedAmendment: (sectionId: string) => void;
  onNavigateTab: (
    tab: 'corpus' | 'rights' | 'outputs' | 'shockwave' | 'dna' | 'evidence'
  ) => void;
}

function getStageStatusDisplay(status: PipelineStageStatus): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'running':
      return {
        label: 'RUNNING',
        classes: 'border-blue-500/40 bg-blue-500/10 text-blue-300',
      };
    case 'retrying':
      return {
        label: 'RETRYING',
        classes: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
      };
    case 'passed':
      return {
        label: 'PASSED',
        classes: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
      };
    case 'failed':
      return {
        label: 'FAILED',
        classes: 'border-red-500/40 bg-red-500/10 text-red-300',
      };
    default:
      return {
        label: 'PENDING',
        classes: 'border-slate-700 bg-slate-800/40 text-slate-400',
      };
  }
}

function formatIsoTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toISOString().slice(11, 23);
}

export function PipelineView({
  mode,
  onModeChange,
  featureDescription,
  onFeatureDescriptionChange,
  corpus,
  rightsRegistry,
  stages,
  logs,
  blockedClaims,
  isRunning,
  pipelineError,
  lastRunOutput,
  amendmentSimulation,
  onRunPipeline,
  onInjectAmendmentAndRerun,
  onRevertSimulatedAmendment,
  onNavigateTab,
}: PipelineViewProps) {
  const [injectFakeCitation, setInjectFakeCitation] = useState(false);
  const [simulateRightsFailure, setSimulateRightsFailure] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Inject Amendment panel state
  const readySections = corpus.filter(
    (s) => s.status === 'READY' && s.originalText.trim().length > 0
  );
  const [amendSectionId, setAmendSectionId] = useState<string>(
    readySections[0]?.id || ''
  );
  const selectedAmendSection =
    readySections.find((s) => s.id === amendSectionId) || readySections[0];

  const [amendmentTextDraft, setAmendmentTextDraft] = useState<string>('');

  const defaultHypotheticalForSection = (sec: CorpusSection | undefined): string => {
    if (!sec) return '';
    if (sec.hypotheticalText && sec.hypotheticalText.trim().length > 0) {
      return sec.hypotheticalText;
    }
    return sec.originalText;
  };

  const effectiveAmendmentDraft =
    amendmentTextDraft.trim().length > 0
      ? amendmentTextDraft
      : defaultHypotheticalForSection(selectedAmendSection);

  const readiness = checkCorpusReadiness(corpus);
  const validRightsCount = rightsRegistry.filter(
    (r) => r.verification.verified
  ).length;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    if (featureDescription.trim().length < 10) {
      setValidationError(
        'Enter a proposed product feature description (at least 10 characters).'
      );
      return;
    }
    await onRunPipeline({
      injectFakeCitation: mode === 'demo' ? injectFakeCitation : false,
      simulateRightsFailure: mode === 'demo' ? simulateRightsFailure : false,
    });
  };

  const handleInjectFakeAndRun = async () => {
    setValidationError(null);
    if (featureDescription.trim().length < 10) {
      onFeatureDescriptionChange(DEMO_SCENARIO_PROMPT);
    }
    setInjectFakeCitation(true);
    await onRunPipeline({
      injectFakeCitation: true,
      simulateRightsFailure: false,
    });
  };

  return (
    <div className="space-y-6">
      {/* Mode & Readiness Context Banner */}
      <div
        className={`rounded-lg border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
          mode === 'demo'
            ? 'bg-violet-950/20 border-violet-500/40'
            : 'bg-blue-950/20 border-blue-500/40'
        }`}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
            {mode === 'demo' ? (
              <FlaskConical className="w-4 h-4 text-violet-400" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4 text-blue-400" aria-hidden="true" />
            )}
            <span>
              {mode === 'demo'
                ? 'Demo Mode Active — SIMULATED (deterministic demo)'
                : 'Live Gemini Mode Active (Server-Side Structured JSON)'}
            </span>
          </div>
          <p className="text-xs text-slate-300">
            {mode === 'demo'
              ? 'Runs the entire 6-stage pipeline without any API calls. Agent findings are scripted against your pasted corpus text and labelled SIMULATED (deterministic demo); the Citation Firewall and Mandatory-Rights Guard execute as real deterministic code.'
              : 'Each agent stage (Stages 1–5) issues one cached server-side Gemini call with strict JSON response schemas. Stage 6 Verifier runs purely deterministic code.'}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono shrink-0">
          <button
            type="button"
            onClick={() => onNavigateTab('corpus')}
            className="px-2.5 py-1.5 rounded border border-slate-700 bg-[#080D19] hover:border-slate-500 text-slate-200 cursor-pointer whitespace-nowrap"
          >
            Corpus Ready: {readiness.readySections.length}/{corpus.length}
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('rights')}
            className="px-2.5 py-1.5 rounded border border-slate-700 bg-[#080D19] hover:border-slate-500 text-slate-200 cursor-pointer whitespace-nowrap"
          >
            Valid Rights: {validRightsCount}/{rightsRegistry.length}
          </button>
        </div>
      </div>

      {/* Missing Official Text Warning */}
      {!readiness.canRun && (
        <div
          data-testid="missing-corpus-warning"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              <span>Official Statute Text Required Before Pipeline Execution</span>
            </div>
            <p className="text-xs text-amber-100/90 leading-relaxed">
              {readiness.blockingReason}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('corpus')}
            className="px-3.5 py-2 text-xs font-medium rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Go to Corpus & Paste Text
          </button>
        </div>
      )}

      {/* Unverified Rights Notice */}
      {readiness.canRun && validRightsCount === 0 && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-200">
          <span>
            No verified entries in the Mandatory-Rights Registry yet. Stage 6 Verifier will reject architecture publication until at least one mandatory right quote is verified in the Rights Registry.
          </span>
          <button
            type="button"
            onClick={() => onNavigateTab('rights')}
            className="px-3 py-1.5 rounded border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Verify Rights Registry
          </button>
        </div>
      )}

      {/* Feature Proposal & Run Controls */}
      <form
        onSubmit={handleSubmit}
        className="bg-[#0D1526] border border-slate-800 rounded-lg p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <label
            htmlFor="feature-description-input"
            className="text-sm font-semibold text-slate-100"
          >
            Proposed Product Feature Specification
          </label>
          <button
            type="button"
            onClick={() => onFeatureDescriptionChange(DEMO_SCENARIO_PROMPT)}
            className="text-xs text-blue-400 hover:text-blue-300 underline text-left sm:text-right cursor-pointer"
          >
            Load Preconfigured Healthcare Demo Scenario
          </button>
        </div>

        <textarea
          id="feature-description-input"
          rows={3}
          value={featureDescription}
          onChange={(e) => onFeatureDescriptionChange(e.target.value)}
          placeholder="Describe the proposed product feature, jurisdictions, data types, and cross-border flows..."
          className="w-full px-3.5 py-2.5 text-sm bg-[#080D19] border border-slate-700 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
        />

        {validationError && (
          <div
            role="alert"
            className="p-2.5 rounded border border-red-500/40 bg-red-500/10 text-xs text-red-300"
          >
            {validationError}
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pt-1">
          {mode === 'demo' ? (
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={injectFakeCitation}
                  onChange={(e) => setInjectFakeCitation(e.target.checked)}
                  className="rounded border-slate-600 bg-[#080D19] text-red-500 focus:ring-red-500"
                />
                <span>Inject fake citation (test Citation Firewall)</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulateRightsFailure}
                  onChange={(e) => setSimulateRightsFailure(e.target.checked)}
                  className="rounded border-slate-600 bg-[#080D19] text-amber-500 focus:ring-amber-500"
                />
                <span>Simulate Rights Guard rejection</span>
              </label>
            </div>
          ) : (
            <div className="text-xs text-slate-400">
              Calls <code className="font-mono text-slate-300">/api/agents/run-stage</code> on server (quota-cached).
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {mode === 'demo' && (
              <button
                type="button"
                disabled={isRunning}
                onClick={handleInjectFakeAndRun}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-200 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <ShieldBan className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Inject fake citation</span>
              </button>
            )}

            <button
              type="submit"
              disabled={isRunning}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              {isRunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isRunning ? 'Running Pipeline...' : 'Run 6-Stage Pipeline'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Live API / Pipeline Error Banner with Switch to Demo Mode offer */}
      {pipelineError && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/40 bg-red-950/25 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="space-y-1">
            <div className="text-xs font-semibold text-red-300">
              Pipeline Execution Halted
            </div>
            <p className="text-xs text-red-200">{pipelineError.message}</p>
          </div>
          {pipelineError.suggestDemoMode && mode === 'live' && (
            <button
              type="button"
              onClick={() => onModeChange('demo')}
              className="px-3.5 py-2 text-xs font-medium rounded bg-violet-600 hover:bg-violet-500 text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              Switch to Demo Mode
            </button>
          )}
        </div>
      )}

      {/* Six-Stage CI/CD Pipeline Table */}
      <div className="bg-[#0D1526] border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Six-Stage CI/CD Compliance Pipeline
            </h2>
            <p className="text-xs text-slate-400">
              Stage 6 passes only when Citation Firewall & Mandatory-Rights Guard checks succeed.
            </p>
          </div>
          {lastRunOutput && (
            <button
              type="button"
              onClick={() => onNavigateTab('outputs')}
              className="text-xs font-medium text-blue-400 hover:text-blue-300 underline cursor-pointer"
            >
              View Conflict Matrix & Architecture Spec
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#080D19] text-slate-400 border-b border-slate-800">
              <tr>
                <th scope="col" className="py-2.5 px-3 font-medium">Stage</th>
                <th scope="col" className="py-2.5 px-3 font-medium">State</th>
                <th scope="col" className="py-2.5 px-3 font-medium">Start</th>
                <th scope="col" className="py-2.5 px-3 font-medium">End</th>
                <th scope="col" className="py-2.5 px-3 font-medium text-right">Duration</th>
                <th scope="col" className="py-2.5 px-3 font-medium text-right">Retries</th>
                <th scope="col" className="py-2.5 px-3 font-medium text-right">Verified / Blocked</th>
                <th scope="col" className="py-2.5 px-3 font-medium">Result Summary & Errors</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {stages.map((st) => {
                const badge = getStageStatusDisplay(st.status);
                return (
                  <tr
                    key={st.id}
                    data-testid={`pipeline-stage-${st.id}`}
                    className="hover:bg-slate-800/25 align-top"
                  >
                    <td className="py-3 px-3 font-medium text-slate-100 whitespace-nowrap">
                      <span className="font-mono text-slate-400 mr-1.5">
                        0{st.order}.
                      </span>
                      {st.name}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded border ${badge.classes}`}
                      >
                        {st.status === 'passed' && (
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        )}
                        {st.status === 'failed' && (
                          <XCircle className="w-3 h-3" aria-hidden="true" />
                        )}
                        {(st.status === 'running' || st.status === 'retrying') && (
                          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        )}
                        {st.status === 'pending' && (
                          <Clock className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>{badge.label}</span>
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {formatIsoTime(st.startTime)}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {formatIsoTime(st.endTime)}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-300 text-right whitespace-nowrap">
                      {st.durationMs !== null ? `${st.durationMs}ms` : '—'}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-300 text-right whitespace-nowrap">
                      {st.retryCount}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                      <span className="text-emerald-400">{st.verifiedCount}</span>
                      <span className="text-slate-600"> / </span>
                      <span className={st.blockedCount > 0 ? 'text-red-400 font-semibold' : 'text-slate-400'}>
                        {st.blockedCount}
                      </span>
                    </td>
                    <td className="py-3 px-3 max-w-md space-y-1">
                      <div className="text-slate-200">{st.summary}</div>
                      {st.error && (
                        <div className="text-red-300 font-mono text-[11px] bg-red-950/30 border border-red-500/30 rounded px-2 py-1">
                          {st.error}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quarantined Blocked Claims Panel (shown prominently in red whenever blocked > 0) */}
      {blockedClaims.length > 0 && (
        <div
          data-testid="pipeline-blocked-panel"
          className="bg-[#0D1526] border border-red-500/50 rounded-lg p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-red-300">
              <ShieldBan className="w-4 h-4" aria-hidden="true" />
              <span>Blocked Claims ({blockedClaims.length}) — Quarantined by Citation Firewall</span>
            </div>
            <span className="font-mono text-[11px] text-red-200">
              Removed from all Conflict Matrix rows, Specs, and Exports
            </span>
          </div>
          <div className="space-y-2">
            {blockedClaims.map((bc, idx) => (
              <div
                key={`${bc.claimId || idx}-${idx}`}
                className="p-3 rounded border border-red-500/30 bg-red-950/20 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center gap-2 font-mono text-red-300">
                  <span className="font-semibold">BLOCKED</span>
                  <span>·</span>
                  <span>{bc.agentStage}</span>
                  <span>·</span>
                  <span>section: {bc.section_id}</span>
                  {bc.retryAttempted && <span>· retried once</span>}
                </div>
                <div className="font-mono text-red-100">"{bc.exact_quote}"</div>
                <div className="text-red-300/90">{bc.verification.reason}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Inject Amendment Panel (SIMULATION, NOT ENACTED LAW) */}
      {readySections.length > 0 && (
        <div
          data-testid="inject-amendment-panel"
          className="bg-[#0D1526] border border-fuchsia-500/40 rounded-lg p-4 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-fuchsia-600/30 border border-fuchsia-400/50 text-fuchsia-100">
                  SIMULATION, NOT ENACTED LAW
                </span>
                <h2 className="text-sm font-semibold text-slate-100">
                  Inject Amendment
                </h2>
              </div>
              <p className="text-xs text-slate-400">
                Select a corpus section, review its immutable original text, and paste a hypothetical modified version. Stored separately without overwriting the original, then re-runs the pipeline with full Citation Firewall verification.
              </p>
            </div>
            {selectedAmendSection?.isSimulatedAmendment && (
              <button
                type="button"
                disabled={isRunning}
                onClick={() => {
                  onRevertSimulatedAmendment(selectedAmendSection.id);
                  setAmendmentTextDraft('');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-amber-500/40 text-amber-300 hover:bg-amber-500/10 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear Hypothetical Amendment</span>
              </button>
            )}
          </div>

          <div>
            <label
              htmlFor="amend-section-select"
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              Target Populated Corpus Section
            </label>
            <select
              id="amend-section-select"
              value={selectedAmendSection?.id || ''}
              onChange={(e) => {
                const nextSec = readySections.find((s) => s.id === e.target.value);
                setAmendSectionId(e.target.value);
                setAmendmentTextDraft(defaultHypotheticalForSection(nextSec));
              }}
              className="w-full sm:max-w-md px-3 py-2 text-xs bg-[#080D19] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-fuchsia-500"
            >
              {readySections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.framework} · {s.sectionRef} ({s.id})
                </option>
              ))}
            </select>
          </div>

          {selectedAmendSection && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-300">
                    Original Statute Text (Immutable — Never Overwritten)
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {selectedAmendSection.originalText.length} chars
                  </span>
                </div>
                <pre
                  data-testid="amend-original-text"
                  className="h-44 overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-200 bg-[#080D19] border border-slate-800 rounded p-3"
                >
                  {selectedAmendSection.originalText}
                </pre>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="amend-text-input"
                    className="font-medium text-fuchsia-200"
                  >
                    Modified Hypothetical Version (SIMULATION, NOT ENACTED LAW)
                  </label>
                  <span className="font-mono text-[11px] text-fuchsia-300">
                    Stored separately
                  </span>
                </div>
                <textarea
                  id="amend-text-input"
                  rows={7}
                  value={effectiveAmendmentDraft}
                  onChange={(e) => setAmendmentTextDraft(e.target.value)}
                  placeholder="Paste or edit the hypothetical modified statute text..."
                  className="w-full h-44 px-3 py-2 text-xs font-mono leading-relaxed bg-[#080D19] border border-fuchsia-500/45 rounded text-fuchsia-50 focus:outline-none focus:border-fuchsia-400"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11px] font-mono text-fuchsia-300">
              Labelled SIMULATION, NOT ENACTED LAW across all diffs, Shockwave, DNA Graph, and exports.
            </span>
            <button
              type="button"
              disabled={
                isRunning ||
                !selectedAmendSection ||
                !effectiveAmendmentDraft.trim()
              }
              onClick={async () => {
                if (selectedAmendSection && effectiveAmendmentDraft.trim()) {
                  await onInjectAmendmentAndRerun(
                    selectedAmendSection.id,
                    effectiveAmendmentDraft.trim()
                  );
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-50 text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isRunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {isRunning ? 'Running simulation...' : 'Run simulation'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Before / After Amendment Diff View */}
      {amendmentSimulation && (
        <AmendmentDiffPanel
          simulation={amendmentSimulation}
          onNavigateShockwave={() => onNavigateTab('shockwave')}
          onNavigateDna={() => onNavigateTab('dna')}
        />
      )}

      {/* Live Scrolling Execution Log */}
      <div className="bg-[#0D1526] border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
            Execution & Verification Log
          </h2>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            {logs.length} event(s)
          </span>
        </div>
        <div
          role="log"
          aria-label="Execution and verification log"
          data-testid="execution-log"
          className="max-h-72 overflow-y-auto bg-[#070B14] p-3 font-mono text-[11px] space-y-1.5"
        >
          {logs.length === 0 ? (
            <div className="text-slate-500">
              No events yet. Click "Run 6-Stage Pipeline" to trace every agent call, retry, quote verification, quote block, and rights check.
            </div>
          ) : (
            logs.map((entry) => {
              const levelColor =
                entry.level === 'error'
                  ? 'text-red-400'
                  : entry.level === 'warn'
                    ? 'text-amber-300'
                    : entry.level === 'success'
                      ? 'text-emerald-400'
                      : 'text-slate-300';
              return (
                <div key={entry.id} className="leading-relaxed">
                  <span className="text-slate-500">
                    [{formatIsoTime(entry.timestamp)}]
                  </span>{' '}
                  <span className="text-blue-400">[{entry.stage}]</span>{' '}
                  <span className="text-slate-400">({entry.eventType})</span>{' '}
                  <span className={levelColor}>{entry.message}</span>
                  {entry.detail && (
                    <div className="pl-6 text-slate-400 break-words">
                      {entry.detail}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
