import type { WorkspaceTab } from './Sidebar';

interface TopBarProps {
  activeTab: WorkspaceTab;
  mode: 'demo' | 'live';
  onModeChange: (mode: 'demo' | 'live') => void;
  verifiedCount: number;
  blockedCount: number;
  retriesCount: number;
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
}: TopBarProps) {
  const meta = TAB_TITLES[activeTab];

  return (
    <header className="bg-[#0B1120] border-b border-slate-800/90 px-4 sm:px-6 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-base sm:text-lg font-semibold text-slate-100 truncate">
          {meta.title}
        </h1>
        <p className="text-xs text-slate-400 truncate">{meta.subtitle}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3 shrink-0">
        <div
          data-testid="firewall-counters"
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
