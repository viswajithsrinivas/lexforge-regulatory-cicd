import { useState } from 'react';
import { CheckCircle2, ShieldBan } from 'lucide-react';
import type {
  BlockedClaim,
  CorpusSection,
  VerifiedClaim,
} from '../types/lexforge';
import {
  HighlightedStatuteText,
  verificationSpanFromRecord,
} from './HighlightedStatuteText';

interface EvidenceViewProps {
  corpus: CorpusSection[];
  verifiedClaims: VerifiedClaim[];
  blockedClaims: BlockedClaim[];
  isAmendmentSimulation?: boolean;
}

export function EvidenceView({
  corpus,
  verifiedClaims,
  blockedClaims,
  isAmendmentSimulation = false,
}: EvidenceViewProps) {
  const readySections = corpus.filter(
    (s) => s.status === 'READY' && s.originalText.trim().length > 0
  );
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    readySections[0]?.id || corpus[0]?.id || ''
  );

  const activeSection =
    corpus.find((s) => s.id === selectedSectionId) || readySections[0] || corpus[0];

  const sectionVerifiedClaims = activeSection
    ? verifiedClaims.filter((vc) => vc.section_id === activeSection.id)
    : [];

  const hypotheticalText =
    isAmendmentSimulation && activeSection?.isSimulatedAmendment
      ? activeSection.hypotheticalText
      : undefined;
  const showingHypothetical = Boolean(hypotheticalText);
  const displayedStatuteText =
    hypotheticalText ?? activeSection?.originalText ?? '';

  return (
    <div className="space-y-6">
      {/* Statute Evidence Highlighter */}
      <div className="bg-[#0D1526] border border-slate-800 rounded-lg p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Verified Quote Highlighter ({showingHypothetical ? 'Hypothetical Amendment Text' : 'Original Unmodified Statute Text'})
            </h2>
            <p className="text-xs text-slate-400">
              Inspect exact character offsets verified by the deterministic Citation Firewall inside each corpus section.
            </p>
          </div>
          {corpus.length > 0 && (
            <select
              aria-label="Select corpus section for evidence inspection"
              value={activeSection?.id || ''}
              onChange={(e) => setSelectedSectionId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#080D19] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
            >
              {corpus.map((sec) => {
                const count = verifiedClaims.filter(
                  (v) => v.section_id === sec.id
                ).length;
                return (
                  <option key={sec.id} value={sec.id}>
                    {sec.framework} · {sec.sectionRef} ({count} verified)
                  </option>
                );
              })}
            </select>
          )}
        </div>

        {!activeSection ? (
          <div className="p-6 text-center text-xs text-slate-400 border border-slate-800 rounded bg-[#080D19]">
            No corpus sections loaded yet. Load the Demo Corpus or upload a User Corpus first.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-semibold text-slate-200">
                {activeSection.framework} · {activeSection.sectionRef}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Source:{' '}
                {activeSection.sourceType === 'demo' ? 'Demo Corpus' : 'User Corpus'}
              </span>
              {showingHypothetical && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono px-1.5 py-0.5 rounded border border-fuchsia-500/50 bg-fuchsia-950/35 text-fuchsia-200">
                    SIMULATION, NOT ENACTED LAW
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {sectionVerifiedClaims.length} verified citation(s)
              </span>
            </div>

            <HighlightedStatuteText
              originalText={displayedStatuteText}
              highlights={sectionVerifiedClaims.map((vc) =>
                verificationSpanFromRecord(vc.verification, vc.agentStage)
              )}
            />

            {sectionVerifiedClaims.length > 0 && (
              <div className="overflow-x-auto border border-slate-800 rounded">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#080D19] text-slate-400 border-b border-slate-800">
                    <tr>
                      <th scope="col" className="py-2 px-3 font-medium">Stage</th>
                      <th scope="col" className="py-2 px-3 font-medium">Char Offset</th>
                      <th scope="col" className="py-2 px-3 font-medium">Verified Quote</th>
                      <th scope="col" className="py-2 px-3 font-medium">Claim Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {sectionVerifiedClaims.map((vc, idx) => (
                      <tr key={`${vc.claimId || idx}-${idx}`} className="hover:bg-slate-800/30">
                        <td className="py-2 px-3 font-mono text-emerald-300 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            <span>{vc.agentStage}</span>
                          </span>
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                          {vc.verification.charStart}–{vc.verification.charEnd}
                        </td>
                        <td className="py-2 px-3 font-mono text-emerald-200 max-w-md">
                          "{vc.exact_quote}"
                        </td>
                        <td className="py-2 px-3 text-slate-300">{vc.claim}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Blocked Claims Panel (Red) */}
      <div
        data-testid="blocked-claims-panel"
        className="bg-[#0D1526] border border-red-500/40 rounded-lg p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldBan className="w-4 h-4 text-red-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-red-200">
              Blocked Claims ({blockedClaims.length})
            </h2>
          </div>
          <span className="font-mono text-[11px] text-red-300">
            Quarantined — excluded from all findings, matrices, specs, and exports
          </span>
        </div>

        {blockedClaims.length === 0 ? (
          <div className="p-4 rounded bg-[#080D19] border border-slate-800 text-xs text-slate-400">
            No blocked claims recorded in the current run. Any fabricated or non-verbatim citation caught by the Citation Firewall appears here in red.
          </div>
        ) : (
          <div className="overflow-x-auto border border-red-500/30 rounded">
            <table className="w-full text-left text-xs">
              <thead className="bg-red-950/30 text-red-200 border-b border-red-500/30">
                <tr>
                  <th scope="col" className="py-2 px-3 font-medium">Status</th>
                  <th scope="col" className="py-2 px-3 font-medium">Stage</th>
                  <th scope="col" className="py-2 px-3 font-medium">Target Section</th>
                  <th scope="col" className="py-2 px-3 font-medium">Rejected Quote</th>
                  <th scope="col" className="py-2 px-3 font-medium">Firewall Failure Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-red-500/20 bg-red-950/10">
                {blockedClaims.map((bc, idx) => (
                  <tr key={`${bc.claimId || idx}-${idx}`}>
                    <td className="py-2 px-3 font-mono text-red-300 font-semibold whitespace-nowrap">
                      BLOCKED {bc.retryAttempted ? '(after retry)' : ''}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-300 whitespace-nowrap">
                      {bc.agentStage}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-300 whitespace-nowrap">
                      {bc.section_id}
                    </td>
                    <td className="py-2 px-3 font-mono text-red-200 max-w-sm">
                      "{bc.exact_quote}"
                    </td>
                    <td className="py-2 px-3 text-red-200">
                      {bc.verification.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
