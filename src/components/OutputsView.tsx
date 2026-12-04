import { Fragment, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
} from 'lucide-react';
import type {
  ConflictClassification,
  CorpusSection,
  PipelineRunOutput,
} from '../types/lexforge';
import { generateMarkdownExport } from '../engine/markdownExport';
import {
  HighlightedStatuteText,
  verificationSpanFromRecord,
} from './HighlightedStatuteText';

interface OutputsViewProps {
  runOutput: PipelineRunOutput | null;
  corpus: CorpusSection[];
  onGoToPipeline: () => void;
}

function getClassificationStyle(classification: ConflictClassification): string {
  switch (classification) {
    case 'Direct conflict':
      return 'border-red-500/40 bg-red-500/10 text-red-300';
    case 'Potential conflict':
      return 'border-amber-500/40 bg-amber-500/10 text-amber-300';
    case 'Apparent conflict':
      return 'border-blue-500/40 bg-blue-500/10 text-blue-300';
    case 'Compatible':
      return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300';
    default:
      return 'border-slate-600 bg-slate-800/60 text-slate-300';
  }
}

export function OutputsView({
  runOutput,
  corpus,
  onGoToPipeline,
}: OutputsViewProps) {
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [showMarkdownPreview, setShowMarkdownPreview] = useState(false);

  if (!runOutput) {
    return (
      <div className="bg-[#0D1526] border border-slate-800 rounded-lg p-8 text-center space-y-3">
        <p className="text-sm font-medium text-slate-200">
          No pipeline run output available yet.
        </p>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Run the six-stage compliance pipeline in Demo Mode or Live Gemini Mode to generate the Conflict Matrix and Compliant Architecture Specification.
        </p>
        <button
          type="button"
          onClick={onGoToPipeline}
          className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
        >
          Go to Pipeline & Scenario
        </button>
      </div>
    );
  }

  const markdownContent = generateMarkdownExport(runOutput, corpus);

  const handleDownloadMarkdown = () => {
    const blob = new Blob([markdownContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lexforge-report-${runOutput.runId.toLowerCase()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Actions */}
      <div className="bg-[#0D1526] border border-slate-800 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono text-slate-300">{runOutput.runId}</span>
            <span aria-hidden="true">·</span>
            {runOutput.isSimulated ? (
              <span className="font-mono px-2 py-0.5 rounded border border-violet-500/40 bg-violet-500/10 text-violet-300">
                SIMULATED (deterministic demo)
              </span>
            ) : (
              <span className="font-mono px-2 py-0.5 rounded border border-blue-500/40 bg-blue-500/10 text-blue-300">
                Live Gemini Verified Run
              </span>
            )}
            {runOutput.isAmendmentSimulation && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono px-2 py-0.5 rounded border border-fuchsia-500/50 bg-fuchsia-950/35 text-fuchsia-200 font-semibold">
                  SIMULATION, NOT ENACTED LAW
                </span>
              </>
            )}
          </div>
          <p className="text-xs text-slate-400">
            All findings below passed the deterministic Citation Firewall. Blocked claims are never shown here.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            aria-expanded={showMarkdownPreview}
            onClick={() => setShowMarkdownPreview((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded border border-slate-700 bg-[#080D19] hover:border-slate-500 text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{showMarkdownPreview ? 'Hide Markdown' : 'Preview Markdown'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded bg-blue-600 hover:bg-blue-500 text-white cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export Markdown (.md)</span>
          </button>
        </div>
      </div>

      {showMarkdownPreview && (
        <div className="bg-[#0D1526] border border-slate-800 rounded-lg p-4 space-y-2">
          <div className="text-xs font-mono text-slate-400">
            MARKDOWN EXPORT PREVIEW (includes permanent disclaimer, verified/blocked counts, and official source URLs)
          </div>
          <pre
            data-testid="markdown-preview"
            className="max-h-80 overflow-y-auto whitespace-pre-wrap font-mono text-xs text-slate-200 bg-[#080D19] border border-slate-800 rounded p-3"
          >
            {markdownContent}
          </pre>
        </div>
      )}

      {/* Formal Conflict Matrix */}
      <div className="bg-[#0D1526] border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Formal Cross-Jurisdictional Conflict Matrix
            </h2>
            <p className="text-xs text-slate-400">
              Click any row to expand and inspect the exact verified quotes highlighted inside the original statute text.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {runOutput.conflicts.length} verified row(s)
          </span>
        </div>

        {runOutput.conflicts.length === 0 ? (
          <div className="p-6 text-xs text-slate-400 text-center">
            No verified conflict matrix rows were produced (unverified claims were blocked by the Citation Firewall).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px] text-left text-xs border-collapse">
              <thead className="bg-[#080D19] text-slate-400 border-b border-slate-800">
                <tr>
                  <th scope="col" className="py-2.5 pl-3 pr-2 font-medium w-10" aria-label="Expand row" />
                  <th scope="col" className="py-2.5 px-3 font-medium min-w-[140px]">Clause A</th>
                  <th scope="col" className="py-2.5 px-3 font-medium min-w-[140px]">Clause B</th>
                  <th scope="col" className="py-2.5 px-3 font-medium min-w-[130px]">Jurisdictions</th>
                  <th scope="col" className="py-2.5 px-3 font-medium min-w-[240px]">Exact Verified Quotes</th>
                  <th scope="col" className="py-2.5 px-3 font-medium min-w-[210px]">Why They Conflict</th>
                  <th scope="col" className="py-2.5 px-3 font-medium min-w-[125px]">Classification</th>
                  <th scope="col" className="py-2.5 px-3 font-medium min-w-[210px]">Technical Workaround</th>
                  <th scope="col" className="py-2.5 pl-3 pr-5 font-medium min-w-[100px]">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {runOutput.conflicts.map((row) => {
                  const isExpanded = expandedRowId === row.conflict_id;
                  const secA = corpus.find((s) => s.id === row.clause_a.section_id);
                  const secB = corpus.find((s) => s.id === row.clause_b.section_id);

                  return (
                    <Fragment key={row.conflict_id}>
                      <tr
                        className="hover:bg-slate-800/30 align-top"
                      >
                        <td className="py-3 pl-3 pr-2">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-label={`Inspect highlighted source text for ${row.conflict_id}`}
                            onClick={() =>
                              setExpandedRowId(isExpanded ? null : row.conflict_id)
                            }
                            className="p-1 rounded border border-slate-700 hover:border-blue-500 text-slate-300 cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-100 whitespace-nowrap">
                          <div>{row.clause_a.clause_label}</div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {row.clause_a.section_id}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-100 whitespace-nowrap">
                          <div>{row.clause_b.clause_label}</div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {row.clause_b.section_id}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                          {row.jurisdictions.join(' vs ')}
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-emerald-200 min-w-[240px] space-y-1.5">
                          <div>
                            <span className="text-slate-400">A: </span>"{row.clause_a.exact_quote}"
                          </div>
                          <div>
                            <span className="text-slate-400">B: </span>"{row.clause_b.exact_quote}"
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-300 min-w-[210px] leading-relaxed">
                          {row.why_they_conflict}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`font-mono text-[11px] px-2 py-0.5 rounded border ${getClassificationStyle(
                              row.classification
                            )}`}
                          >
                            {row.classification}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-300 min-w-[210px] leading-relaxed">
                          {row.technical_workaround}
                        </td>
                        <td className="py-3 pl-3 pr-5 font-mono text-[11px] text-emerald-300 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{row.verification_status}</span>
                          </span>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr key={`${row.conflict_id}-expanded`} className="bg-[#080D19]">
                          <td colSpan={9} className="p-4">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                              <div className="space-y-1.5">
                                <div className="text-xs font-semibold text-slate-200">
                                  Clause A Source: {row.clause_a.clause_label} ({row.clause_a.section_id})
                                </div>
                                <HighlightedStatuteText
                                  originalText={
                                    runOutput.isAmendmentSimulation &&
                                    secA?.isSimulatedAmendment &&
                                    secA.hypotheticalText
                                      ? secA.hypotheticalText
                                      : secA?.originalText || ''
                                  }
                                  highlights={
                                    row.verified_citations[0]
                                      ? [
                                          verificationSpanFromRecord(
                                            row.verified_citations[0],
                                            'Clause A'
                                          ),
                                        ]
                                      : []
                                  }
                                />
                              </div>
                              <div className="space-y-1.5">
                                <div className="text-xs font-semibold text-slate-200">
                                  Clause B Source: {row.clause_b.clause_label} ({row.clause_b.section_id})
                                </div>
                                <HighlightedStatuteText
                                  originalText={
                                    runOutput.isAmendmentSimulation &&
                                    secB?.isSimulatedAmendment &&
                                    secB.hypotheticalText
                                      ? secB.hypotheticalText
                                      : secB?.originalText || ''
                                  }
                                  highlights={
                                    row.verified_citations[1]
                                      ? [
                                          verificationSpanFromRecord(
                                            row.verified_citations[1],
                                            'Clause B'
                                          ),
                                        ]
                                      : []
                                  }
                                />
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Compliant Architecture + Policy Spec */}
      <div className="bg-[#0D1526] border border-slate-800 rounded-lg p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Compliant Architecture & Policy Specification
            </h2>
            <p className="text-xs text-slate-400">
              Generated from structured Architect controls and gated by the deterministic Mandatory-Rights Guard.
            </p>
          </div>
          <span
            className={`font-mono text-xs px-2.5 py-1 rounded border whitespace-nowrap ${
              runOutput.architecturePublished
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-red-500/40 bg-red-500/10 text-red-300'
            }`}
          >
            {runOutput.architecturePublished
              ? 'PUBLISHED (Rights Guard Passed)'
              : 'WITHHELD (Rights Guard Failed)'}
          </span>
        </div>

        {!runOutput.architecturePublished ? (
          <div
            data-testid="architecture-withheld-alert"
            className="p-4 rounded border border-red-500/40 bg-red-950/20 space-y-2"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-red-300">
              <AlertOctagon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                Architecture publication halted — Mandatory-Rights Guard did not pass.
              </span>
            </div>
            <ul className="list-disc pl-5 text-xs text-red-200 space-y-1">
              {(runOutput.rightsGuardReport?.failureSummary || []).map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="space-y-3">
            {runOutput.architectureControls.map((ctrl) => (
              <div
                key={ctrl.control_id}
                className="p-4 rounded bg-[#080D19] border border-slate-800 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-blue-300">
                      {ctrl.control_id}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-mono text-emerald-300">
                      {ctrl.control_type}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-slate-300">
                      Enforces Right: <code className="text-slate-100">{ctrl.right_id}</code>
                    </span>
                  </div>
                  <span className="font-mono text-xs text-slate-300 tabular-nums">
                    Deadline:{' '}
                    {ctrl.deadline_value && ctrl.deadline_unit
                      ? `${ctrl.deadline_value} ${ctrl.deadline_unit}`
                      : 'None'}
                  </span>
                </div>

                <p className="text-xs text-slate-200 leading-relaxed">
                  {ctrl.description}
                </p>

                <div className="space-y-1 pt-1 border-t border-slate-800/80">
                  {ctrl.verifiedCitations.map((vc, idx) => (
                    <div
                      key={idx}
                      className="text-[11px] font-mono text-emerald-300 flex flex-wrap items-baseline gap-2"
                    >
                      <span>
                        [{vc.section_id} chars {vc.charStart}–{vc.charEnd}]
                      </span>
                      <span className="text-slate-300">"{vc.exact_quote}"</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
