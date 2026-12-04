import {
  Activity,
  BookOpen,
  FileSearch,
  GitBranch,
  Radar,
  Scale,
  TableProperties,
} from 'lucide-react';

export type WorkspaceTab =
  | 'pipeline'
  | 'corpus'
  | 'rights'
  | 'outputs'
  | 'shockwave'
  | 'dna'
  | 'evidence';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  readyCount: number;
  totalCount: number;
  validRightsCount: number;
  totalRightsCount: number;
  blockedCount: number;
  conflictCount: number;
  shockwaveAffectedCount: number;
  dnaNodeCount: number;
  hasAmendmentSimulation: boolean;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: typeof Activity;
}> = [
  { id: 'pipeline', label: 'Pipeline & Scenario', icon: Activity },
  { id: 'corpus', label: 'Regulatory Corpus', icon: BookOpen },
  { id: 'rights', label: 'Rights Registry', icon: Scale },
  { id: 'outputs', label: 'Conflict Matrix & Spec', icon: TableProperties },
  { id: 'shockwave', label: 'Regulatory Shockwave', icon: Radar },
  { id: 'dna', label: 'Legal DNA Graph', icon: GitBranch },
  { id: 'evidence', label: 'Evidence & Blocked', icon: FileSearch },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  readyCount,
  totalCount,
  validRightsCount,
  totalRightsCount,
  blockedCount,
  conflictCount,
  shockwaveAffectedCount,
  dnaNodeCount,
  hasAmendmentSimulation,
}: SidebarProps) {
  const getCountText = (id: WorkspaceTab): string => {
    switch (id) {
      case 'corpus':
        return `${readyCount}/${totalCount}`;
      case 'rights':
        return `${validRightsCount}/${totalRightsCount}`;
      case 'outputs':
        return `${conflictCount}`;
      case 'shockwave':
        return hasAmendmentSimulation ? `${shockwaveAffectedCount}/7` : '7';
      case 'dna':
        return `${dnaNodeCount}`;
      case 'evidence':
        return `${blockedCount}`;
      default:
        return '';
    }
  };

  return (
    <aside className="w-full lg:w-64 shrink-0 bg-[#0A101E] border-b lg:border-b-0 lg:border-r border-slate-800/90 flex flex-col">
      <div className="px-5 py-4 border-b border-slate-800/80">
        <div className="text-base font-bold tracking-tight text-slate-100 whitespace-nowrap">
          LexForge
        </div>
        <div className="text-xs text-slate-400 mt-0.5 leading-snug">
          Regulatory Conflict Resolver
        </div>
      </div>

      <nav
        aria-label="Primary workspace navigation"
        className="flex lg:flex-col gap-1 p-2.5 overflow-x-auto lg:overflow-visible"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const countText = getCountText(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                  : 'text-slate-300 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </span>
              {countText !== '' && (
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    item.id === 'evidence' && blockedCount > 0
                      ? 'text-red-400 font-semibold'
                      : item.id === 'shockwave' && hasAmendmentSimulation && shockwaveAffectedCount > 0
                        ? 'text-red-400 font-semibold'
                        : 'text-slate-400'
                  }`}
                >
                  {countText}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {hasAmendmentSimulation && (
        <div className="hidden lg:block mx-3 my-2 p-2.5 rounded border border-fuchsia-500/40 bg-fuchsia-950/25 text-[11px] space-y-1">
          <div className="font-mono font-semibold text-fuchsia-200">
            SIMULATION, NOT ENACTED LAW
          </div>
          <div className="text-fuchsia-200/80 leading-snug">
            Hypothetical amendment active. Original corpus text remains unmodified.
          </div>
        </div>
      )}

      <div className="hidden lg:block mt-auto p-4 border-t border-slate-800/80 text-[11px] text-slate-400 space-y-1.5">
        <div className="font-medium text-slate-300">Verification Guarantees</div>
        <div>Deterministic Citation Firewall</div>
        <div>Zero-Trust Rights Guard</div>
        <div>Unmodified Original Corpus</div>
      </div>
    </aside>
  );
}
