import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  FlaskConical,
  Loader2,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import type { CorpusSection } from '../types/lexforge';

interface InjectAmendmentModalProps {
  isOpen: boolean;
  isRunning: boolean;
  corpus: CorpusSection[];
  initialSectionId?: string;
  onClose: () => void;
  onRunSimulation: (sectionId: string, hypotheticalText: string) => Promise<void>;
  onRevertAmendment?: (sectionId: string) => void;
  onGoToCorpus?: () => void;
}

export function InjectAmendmentModal({
  isOpen,
  isRunning,
  corpus,
  initialSectionId,
  onClose,
  onRunSimulation,
  onRevertAmendment,
  onGoToCorpus,
}: InjectAmendmentModalProps) {
  const readySections = corpus.filter(
    (s) => s.status === 'READY' && s.originalText.trim().length > 0
  );

  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    initialSectionId || readySections[0]?.id || ''
  );
  const [draftText, setDraftText] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  const activeSection =
    readySections.find((s) => s.id === selectedSectionId) || readySections[0];

  // Sync section selection and pre-fill editable hypothetical box whenever modal opens or corpus changes
  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    const target =
      (initialSectionId &&
        readySections.find((s) => s.id === initialSectionId)) ||
      readySections.find((s) => s.id === selectedSectionId) ||
      readySections[0];

    if (target) {
      setSelectedSectionId(target.id);
      setDraftText(
        target.hypotheticalText && target.hypotheticalText.trim().length > 0
          ? target.hypotheticalText
          : target.originalText
      );
    } else {
      setSelectedSectionId('');
      setDraftText('');
    }
  }, [isOpen, initialSectionId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRunning) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isRunning, onClose]);

  if (!isOpen) return null;

  const handleSectionChange = (nextId: string) => {
    setSelectedSectionId(nextId);
    setFormError(null);
    const nextSec = readySections.find((s) => s.id === nextId);
    if (nextSec) {
      setDraftText(
        nextSec.hypotheticalText && nextSec.hypotheticalText.trim().length > 0
          ? nextSec.hypotheticalText
          : nextSec.originalText
      );
    } else {
      setDraftText('');
    }
  };

  const handleSubmit = async () => {
    setFormError(null);
    if (!activeSection) {
      setFormError('No populated corpus section selected.');
      return;
    }
    if (!draftText.trim()) {
      setFormError('Enter hypothetical amended text before running simulation.');
      return;
    }
    await onRunSimulation(activeSection.id, draftText.trim());
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isRunning) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="inject-amendment-dialog-title"
        data-testid="inject-amendment-dialog"
        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-[#0D1526] border border-fuchsia-500/50 rounded-lg shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-fuchsia-950/30 border-b border-fuchsia-500/35 flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <FlaskConical className="w-4 h-4 text-fuchsia-300" aria-hidden="true" />
            <h2
              id="inject-amendment-dialog-title"
              className="text-sm font-semibold text-slate-100"
            >
              Inject Amendment
            </h2>
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-fuchsia-600/30 border border-fuchsia-400/50 text-fuchsia-100">
              SIMULATION, NOT ENACTED LAW
            </span>
          </div>
          <button
            type="button"
            disabled={isRunning}
            aria-label="Close Inject Amendment panel"
            onClick={onClose}
            className="p-1.5 rounded border border-slate-700 hover:border-slate-500 text-slate-300 hover:text-white disabled:opacity-50 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {readySections.length === 0 ? (
            <div className="p-5 rounded-lg border border-amber-500/40 bg-amber-500/10 space-y-3 text-xs text-amber-100">
              <div className="flex items-center gap-2 font-semibold text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400" aria-hidden="true" />
                <span>No Populated Corpus Sections Available</span>
              </div>
              <p>
                Paste official statute text into at least one section on the Regulatory Corpus page (or import a corpus JSON file) before simulating an amendment.
              </p>
              {onGoToCorpus && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToCorpus();
                  }}
                  className="px-3.5 py-2 text-xs font-medium rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-100 cursor-pointer"
                >
                  Go to Regulatory Corpus
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <label
                    htmlFor="modal-amend-section-select"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    Corpus Section
                  </label>
                  <select
                    id="modal-amend-section-select"
                    aria-label="Corpus section to amend"
                    value={activeSection?.id || ''}
                    disabled={isRunning}
                    onChange={(e) => handleSectionChange(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#080D19] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-fuchsia-500"
                  >
                    {readySections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.framework} · {sec.sectionRef} ({sec.id})
                        {sec.isSimulatedAmendment ? ' [Has Saved Amendment]' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {activeSection && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => setDraftText(activeSection.originalText)}
                      className="px-2.5 py-2 text-xs rounded border border-slate-700 bg-[#080D19] hover:border-slate-500 text-slate-300 cursor-pointer whitespace-nowrap"
                    >
                      Reset draft to original
                    </button>
                    {activeSection.isSimulatedAmendment && onRevertAmendment && (
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => {
                          onRevertAmendment(activeSection.id);
                          setDraftText(activeSection.originalText);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs rounded border border-amber-500/40 text-amber-300 hover:bg-amber-500/10 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Clear saved amendment</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {activeSection && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="modal-amend-original-text"
                        className="font-medium text-slate-300"
                      >
                        Original Statute Text (Read-Only — Never Modified)
                      </label>
                      <span className="font-mono text-[11px] text-slate-400">
                        {activeSection.originalText.length} chars
                      </span>
                    </div>
                    <textarea
                      id="modal-amend-original-text"
                      aria-label="Original statute text"
                      readOnly
                      rows={9}
                      value={activeSection.originalText}
                      className="w-full px-3 py-2 text-xs font-mono leading-relaxed bg-[#070B14] border border-slate-800 rounded text-slate-300 focus:outline-none cursor-default"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="modal-amend-hypothetical-text"
                        className="font-medium text-fuchsia-200"
                      >
                        Hypothetical Amended Text (SIMULATION, NOT ENACTED LAW)
                      </label>
                      <span className="font-mono text-[11px] text-fuchsia-300">
                        Stored separately
                      </span>
                    </div>
                    <textarea
                      id="modal-amend-hypothetical-text"
                      aria-label="Hypothetical amended text"
                      rows={9}
                      disabled={isRunning}
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      placeholder="Edit or paste hypothetical statutory wording..."
                      className="w-full px-3 py-2 text-xs font-mono leading-relaxed bg-[#080D19] border border-fuchsia-500/50 rounded text-fuchsia-50 focus:outline-none focus:border-fuchsia-400"
                    />
                  </div>
                </div>
              )}

              {formError && (
                <div
                  role="alert"
                  className="p-2.5 rounded border border-red-500/40 bg-red-500/10 text-xs text-red-300"
                >
                  {formError}
                </div>
              )}

              <div className="pt-2 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-[11px] font-mono text-fuchsia-300">
                  SIMULATION, NOT ENACTED LAW · Enforces deterministic Citation Firewall, Rights Guard &amp; Shockwave diff.
                </span>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={onClose}
                    className="px-3.5 py-2 text-xs font-medium rounded border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isRunning || !activeSection || !draftText.trim()}
                    onClick={handleSubmit}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-50 text-white cursor-pointer whitespace-nowrap"
                  >
                    {isRunning ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{isRunning ? 'Running simulation...' : 'Run simulation'}</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
