import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  MinusCircle,
  PlusCircle,
  Radar,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import type { AmendmentSimulationResult } from '../types/lexforge';

interface AmendmentDiffPanelProps {
  simulation: AmendmentSimulationResult;
  onNavigateShockwave?: () => void;
  onNavigateDna?: () => void;
}

export function AmendmentDiffPanel({
  simulation,
  onNavigateShockwave,
  onNavigateDna,
}: AmendmentDiffPanelProps) {
  const { diff, beforeRun, afterRun, targetSectionLabel, injectedAt } = simulation;
  const totalConflictDeltas =
    diff.appearedConflicts.length +
    diff.disappearedConflicts.length +
    diff.changedConflicts.length;
  const totalControlDeltas =
    diff.rewrittenControls.length +
    diff.addedControls.length +
    diff.removedControls.length;

  return (
    <div
      data-testid="amendment-diff-panel"
      className="bg-[#0D1526] border border-fuchsia-500/45 rounded-lg overflow-hidden"
    >
      {/* Prominent Simulation Warning Header */}
      <div className="px-4 py-3 bg-fuchsia-950/30 border-b border-fuchsia-500/35 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-fuchsia-600/30 border border-fuchsia-400/50 text-fuchsia-100">
              {simulation.label}
            </span>
            <h3 className="text-sm font-semibold text-slate-100">
              Before / After Amendment Impact Diff · {targetSectionLabel}
            </h3>
          </div>
          <p className="text-xs text-slate-300">
            Baseline <code className="font-mono text-slate-200">{beforeRun.runId}</code>{' '}
            vs Hypothetical Run <code className="font-mono text-fuchsia-200">{afterRun.runId}</code>{' '}
            · Same deterministic Citation Firewall &amp; Rights Guard rules enforced ({injectedAt.slice(11, 19)} UTC)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onNavigateShockwave && (
            <button
              type="button"
              onClick={onNavigateShockwave}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-blue-500/40 bg-blue-600/15 hover:bg-blue-600/25 text-blue-200 cursor-pointer whitespace-nowrap"
            >
              <Radar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>View Regulatory Shockwave</span>
            </button>
          )}
          {onNavigateDna && (
            <button
              type="button"
              onClick={onNavigateDna}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-violet-500/40 bg-violet-600/15 hover:bg-violet-600/25 text-violet-200 cursor-pointer whitespace-nowrap"
            >
              <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
              <span>View Legal DNA Graph</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-800 border-b border-slate-800 bg-[#080D19] text-xs">
        <div className="p-3">
          <div className="text-slate-400">Conflicts Delta</div>
          <div className="font-mono text-sm font-semibold text-slate-100 tabular-nums mt-0.5">
            +{diff.appearedConflicts.length} appeared · -{diff.disappearedConflicts.length} removed · {diff.changedConflicts.length} changed
          </div>
        </div>
        <div className="p-3">
          <div className="text-slate-400">Spec Controls Delta</div>
          <div className="font-mono text-sm font-semibold text-slate-100 tabular-nums mt-0.5">
            {diff.rewrittenControls.length} rewritten · +{diff.addedControls.length} added · -{diff.removedControls.length} removed
          </div>
        </div>
        <div className="p-3">
          <div className="text-slate-400">Changed Obligations</div>
          <div className="font-mono text-sm font-semibold text-slate-100 tabular-nums mt-0.5">
            {diff.changedObligations.length} obligation(s) shifted
          </div>
        </div>
        <div className="p-3">
          <div className="text-slate-400">Rights Guard Result</div>
          <div className="font-mono text-sm font-semibold mt-0.5 flex items-center gap-1.5">
            <span className={diff.rightsGuardBefore?.passed ? 'text-emerald-400' : 'text-red-400'}>
              {diff.rightsGuardBefore?.passed ? 'PASS' : 'FAIL'}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span className={diff.rightsGuardAfter?.passed ? 'text-emerald-400' : 'text-red-400'}>
              {diff.rightsGuardAfter?.passed ? 'PASS' : 'FAIL'}
            </span>
          </div>
        </div>
      </div>

      <div className="p-4 space-y-5">
        {/* 0. Statute Text Word-Level Diff (Changed Words Highlighted) */}
        {diff.statuteWordDiff && diff.statuteWordDiff.length > 0 && (
          <section className="space-y-2.5" data-testid="amendment-word-diff">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                0. Statute Text Word Diff (Changed Words Highlighted)
              </h4>
              <div className="flex items-center gap-3 font-mono text-[11px]">
                <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 line-through">
                  Removed / Replaced
                </span>
                <span className="px-1.5 py-0.5 rounded bg-fuchsia-500/25 text-fuchsia-100 underline decoration-fuchsia-400">
                  Added / Modified
                </span>
              </div>
            </div>
            <div className="p-3.5 rounded bg-[#080D19] border border-slate-800 font-mono text-xs leading-relaxed whitespace-pre-wrap text-slate-200">
              {diff.statuteWordDiff.map((tok, idx) => {
                if (tok.type === 'removed') {
                  return (
                    <del
                      key={idx}
                      className="bg-red-500/25 text-red-200 line-through px-0.5 rounded-sm"
                    >
                      {tok.text}
                    </del>
                  );
                }
                if (tok.type === 'added') {
                  return (
                    <ins
                      key={idx}
                      className="bg-fuchsia-500/30 text-fuchsia-100 underline decoration-fuchsia-400 px-0.5 rounded-sm font-semibold no-underline border-b border-fuchsia-400"
                    >
                      {tok.text}
                    </ins>
                  );
                }
                return <span key={idx}>{tok.text}</span>;
              })}
            </div>
          </section>
        )}

        {/* 1. Conflicts Diff */}
        <section className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            1. Conflict Matrix Diff ({totalConflictDeltas} change(s))
          </h4>

          {totalConflictDeltas === 0 ? (
            <div className="p-3 rounded bg-[#080D19] border border-slate-800 text-xs text-slate-400">
              No conflicts appeared, disappeared, or changed classification between baseline and simulated amendment.
            </div>
          ) : (
            <div className="space-y-2.5">
              {diff.appearedConflicts.map((c) => (
                <div
                  key={`appeared-${c.conflict_id}`}
                  className="p-3 rounded border border-red-500/40 bg-red-950/15 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-red-300">
                      <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>APPEARED · {c.conflict_id}</span>
                    </span>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded border border-red-500/40 text-red-200">
                      {c.classification}
                    </span>
                  </div>
                  <div className="text-slate-200 font-medium">
                    {c.clause_a.clause_label} vs {c.clause_b.clause_label}
                  </div>
                  <div className="text-slate-300">{c.why_they_conflict}</div>
                  <div className="font-mono text-[11px] text-emerald-300">
                    Workaround: {c.technical_workaround}
                  </div>
                </div>
              ))}

              {diff.disappearedConflicts.map((c) => (
                <div
                  key={`disappeared-${c.conflict_id}`}
                  className="p-3 rounded border border-emerald-500/40 bg-emerald-950/15 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-emerald-300">
                      <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>DISAPPEARED · {c.conflict_id}</span>
                    </span>
                    <span className="font-mono text-[11px] text-emerald-200">
                      Was: {c.classification}
                    </span>
                  </div>
                  <div className="text-slate-300">
                    {c.clause_a.clause_label} vs {c.clause_b.clause_label} — resolved or no longer triggered under hypothetical text.
                  </div>
                </div>
              ))}

              {diff.changedConflicts.map((ch) => (
                <div
                  key={`changed-${ch.conflict_id}`}
                  className="p-3 rounded border border-amber-500/40 bg-amber-950/15 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-amber-200">
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>CHANGED · {ch.conflict_id}</span>
                    </span>
                    <span className="font-mono text-[11px] text-amber-300">
                      {ch.changes.join(' · ')}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div className="p-2.5 rounded bg-[#080D19] border border-slate-800 space-y-1">
                      <div className="font-mono text-[11px] text-slate-400">
                        BEFORE ({ch.before.classification})
                      </div>
                      <div className="text-slate-300">{ch.before.why_they_conflict}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        Quote A: "{ch.before.clause_a.exact_quote}"
                      </div>
                    </div>
                    <div className="p-2.5 rounded bg-[#080D19] border border-fuchsia-500/35 space-y-1">
                      <div className="font-mono text-[11px] text-fuchsia-300">
                        AFTER ({ch.after.classification} · SIMULATION, NOT ENACTED LAW)
                      </div>
                      <div className="text-slate-200">{ch.after.why_they_conflict}</div>
                      <div className="font-mono text-[11px] text-emerald-300">
                        Quote A: "{ch.after.clause_a.exact_quote}"
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. Rewritten / Added / Removed Spec Controls */}
        <section className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            2. Rewritten &amp; Updated Spec Controls ({totalControlDeltas} change(s))
          </h4>

          {totalControlDeltas === 0 ? (
            <div className="p-3 rounded bg-[#080D19] border border-slate-800 text-xs text-slate-400">
              No architecture controls were rewritten, added, or removed.
            </div>
          ) : (
            <div className="space-y-2.5">
              {diff.rewrittenControls.map((rc) => (
                <div
                  key={`rewritten-${rc.control_id}`}
                  className="p-3 rounded border border-blue-500/40 bg-blue-950/15 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-blue-300">
                      REWRITTEN · {rc.control_id} ({rc.right_id})
                    </span>
                    <span className="font-mono text-[11px] text-blue-200">
                      {rc.changes.join(' · ')}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div className="p-2.5 rounded bg-[#080D19] border border-slate-800 space-y-1">
                      <div className="font-mono text-[11px] text-slate-400">
                        BEFORE · Deadline:{' '}
                        {rc.before.deadline_value && rc.before.deadline_unit
                          ? `${rc.before.deadline_value} ${rc.before.deadline_unit}`
                          : 'None'}
                      </div>
                      <div className="text-slate-300">{rc.before.description}</div>
                    </div>
                    <div className="p-2.5 rounded bg-[#080D19] border border-fuchsia-500/35 space-y-1">
                      <div className="font-mono text-[11px] text-fuchsia-300">
                        AFTER · Deadline:{' '}
                        {rc.after.deadline_value && rc.after.deadline_unit
                          ? `${rc.after.deadline_value} ${rc.after.deadline_unit}`
                          : 'None'}
                      </div>
                      <div className="text-slate-100">{rc.after.description}</div>
                    </div>
                  </div>
                </div>
              ))}

              {diff.addedControls.map((ac) => (
                <div
                  key={`added-${ac.control_id}`}
                  className="p-3 rounded border border-emerald-500/40 bg-emerald-950/15 text-xs space-y-1"
                >
                  <div className="font-mono font-semibold text-emerald-300">
                    ADDED CONTROL · {ac.control_id} ({ac.control_type})
                  </div>
                  <div className="text-slate-200">{ac.description}</div>
                </div>
              ))}

              {diff.removedControls.map((rem) => (
                <div
                  key={`removed-${rem.control_id}`}
                  className="p-3 rounded border border-red-500/40 bg-red-950/15 text-xs space-y-1"
                >
                  <div className="font-mono font-semibold text-red-300">
                    REMOVED / WITHHELD CONTROL · {rem.control_id} ({rem.control_type})
                  </div>
                  <div className="text-slate-300">{rem.description}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 3. Mandatory-Rights Guard Before vs After */}
        <section className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            3. Mandatory-Rights Guard Verification Result
          </h4>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded bg-[#080D19] border border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-slate-400">BEFORE (Baseline Enacted Text)</span>
                {diff.rightsGuardBefore?.passed ? (
                  <span className="inline-flex items-center gap-1 font-mono text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>PASSED</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-mono text-red-400 font-semibold">
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>FAILED</span>
                  </span>
                )}
              </div>
              {diff.rightsGuardBefore?.failureSummary.length ? (
                <ul className="list-disc pl-4 text-red-300 space-y-0.5">
                  {diff.rightsGuardBefore.failureSummary.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              ) : (
                <div className="text-slate-300">
                  All {diff.rightsGuardBefore?.results.length ?? 0} mandatory right(s) satisfied.
                </div>
              )}
            </div>

            <div
              className={`p-3 rounded bg-[#080D19] border space-y-1.5 ${
                diff.rightsGuardAfter?.passed
                  ? 'border-emerald-500/40'
                  : 'border-red-500/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-fuchsia-300">
                  AFTER (SIMULATION, NOT ENACTED LAW)
                </span>
                {diff.rightsGuardAfter?.passed ? (
                  <span className="inline-flex items-center gap-1 font-mono text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>PASSED</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-mono text-red-400 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>FAILED (ARCHITECTURE WITHHELD)</span>
                  </span>
                )}
              </div>
              {diff.rightsGuardAfter?.results && diff.rightsGuardAfter.results.length > 0 && (
                <div className="space-y-1 pt-1">
                  {diff.rightsGuardAfter.results.map((res) => (
                    <div
                      key={res.right_id}
                      data-testid={`rights-diff-${res.right_id}`}
                      className={`px-2.5 py-1.5 rounded border ${
                        res.passed
                          ? 'border-emerald-500/30 bg-emerald-950/15 text-emerald-200'
                          : 'border-red-500/40 bg-red-950/25 text-red-200'
                      }`}
                    >
                      <div className="font-mono font-semibold">
                        {res.passed ? 'PASS' : 'FAIL'} · {res.right_id}
                      </div>
                      {res.reasons.length > 0 && (
                        <div className="text-red-200/95 mt-0.5">{res.reasons.join(' ')}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {diff.rightsGuardAfter?.failureSummary.length ? (
                <ul className="list-disc pl-4 text-red-300 space-y-0.5 pt-1">
                  {diff.rightsGuardAfter.failureSummary.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              ) : (
                <div className="text-slate-200">
                  All {diff.rightsGuardAfter?.results.length ?? 0} mandatory right(s) verified against hypothetical text without delay or omission.
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
