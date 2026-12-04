import { FlaskConical } from 'lucide-react';
import type { WorkspaceTab } from './Sidebar';

interface TopBarProps {
  activeTab: WorkspaceTab;
  mode: 'demo' | 'live';
  onModeChange: (mode: 'demo' | 'live') => void;
  verifiedCount: number;
  blockedCount: number;
  retriesCount: number;
  hasAmendmentSimulation?: boolean;
  onOpenInjectAmendment: () => void;
}

const TAB_TITLES: Record<WorkspaceTab, { title: string; subtitle: string }> = {
  pipeline: {
    title: 'Pipeline & Scenario Execution',
    subtitle: 'Six-stage CI/CD compliance analysis with deterministic verification gates',
  },
  corpus: {
    title: 'Regulatory Corpus',
    subtitle: 'Immutable original statute text separated from normalized matching text',
  },
  rights: {
    title: 'Mandatory-Rights Registry',
    subtitle: 'Statutory guardrails verified directly against corpus substrings',
  },
  outputs: {
    title: 'Conflict Matrix & Architecture Spec',
    subtitle: 'Verified cross-jurisdictional conflicts, technical workarounds, and controls',
  },
  shockwave: {
    title: 'Regulatory Shockwave',
    subtitle: 'Component-level blast radius, before/after architecture state, and regenerated tests',
  },
  dna: {
    title: 'Legal DNA Graph',
    subtitle: 'Interactive lineage from statutory provisions through software components to verification tests',
  },
  evidence: {
    title: 'Evidence Inspector & Blocked Claims',
    subtitle: 'Original statute offset highlighting and rejected citation audit log',
  },
};

export function TopBar({
  activeTab,
  mode,
  onModeChange,
  verifiedCount,
  blockedCount,
  retriesCount,
  hasAmendmentSimulation = false,
  onOpenInjectAmendment,
}: TopBarProps) {
  const meta = TAB_TITLES[activeTab];

  return (
    <header className="bg-[#0B1120] border-b border-slate-800/90 px-4 sm:px-6 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-base sm:text-lg font-semibold text-slate-100 truncate">
            {meta.title}
          </h1>
          {hasAmendmentSimulation && (
            <span
              data-testid="topbar-simulation-badge"
              className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded border border-fuchsia-500/50 bg-fuchsia-950/40 text-fuchsia-200 whitespace-nowrap"
            >
              SIMULATION, NOT ENACTED LAW
            </span>
          )}
        </div>
        <p className="text-xs text-slate-400 truncate">{meta.subtitle}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenInjectAmendment}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-fuchsia-500/50 bg-fuchsia-600/20 hover:bg-fuchsia-600/35 text-fuchsia-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FlaskConical className="w-3.5 h-3.5 text-fuchsia-300" aria-hidden="true" />
          <span>Inject amendment</span>
        </button>

        <div
          data-testid="firewall-counters"
          aria-live="polite"
          aria-label="Citation firewall counters"
          className="font-mono text-xs tabular-nums px-3 py-1.5 rounded-md bg-[#080D19] border border-slate-800 flex items-center gap-2.5 whitespace-nowrap shrink-0"
        >
          <span className="text-emerald-400">
            Verified: <strong className="font-semibold">{verifiedCount}</strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">|</span>
          <span className={blockedCount > 0 ? 'text-red-400 font-semibold' : 'text-slate-300'}>
            Blocked: <strong className="font-semibold">{blockedCount}</strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">|</span>
          <span className={retriesCount > 0 ? 'text-amber-400' : 'text-slate-300'}>
            Retries: <strong className="font-semibold">{retriesCount}</strong>
          </span>
        </div>

        <div
          role="group"
          aria-label="Execution mode"
          className="flex items-center p-0.5 rounded-md bg-[#080D19] border border-slate-800 shrink-0"
        >
          <button
            type="button"
            aria-pressed={mode === 'demo'}
            onClick={() => onModeChange('demo')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'demo'
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Demo Mode
          </button>
          <button
            type="button"
            aria-pressed={mode === 'live'}
            onClick={() => onModeChange('live')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'live'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Live Gemini
          </button>
        </div>
      </div>
    </header>
  );
}
