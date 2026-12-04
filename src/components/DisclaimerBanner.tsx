import { ShieldAlert } from 'lucide-react';
import { PERMANENT_DISCLAIMER } from '../data/demoCorpus';

export function DisclaimerBanner() {
  return (
    <div
      role="banner"
      aria-label="Legal disclaimer"
      className="fixed top-0 inset-x-0 z-50 h-9 bg-[#0B1221] border-b border-amber-500/30 px-4 flex items-center justify-between text-xs"
    >
      <div className="flex items-center gap-2 text-amber-200/95 font-medium truncate">
        <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
        <span className="truncate">{PERMANENT_DISCLAIMER}</span>
      </div>
      <span className="hidden md:inline font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0">
        Mandatory rights cannot be weakened, delayed, or omitted
      </span>
    </div>
  );
}
