import { useState, type FormEvent } from 'react';
import { CheckCircle2, Plus, Trash2, XCircle } from 'lucide-react';
import type { CorpusSection, RightRegistryEntry } from '../types/lexforge';

interface RightsRegistryViewProps {
  rights: RightRegistryEntry[];
  corpus: CorpusSection[];
  onAddRight: (draft: {
    right_id: string;
    label: string;
    source_section_id: string;
    verified_quote: string;
    required_control_type: string;
  }) => void;
  onUpdateRight: (
    right_id: string,
    patch: Partial<
      Pick<
        RightRegistryEntry,
        'label' | 'source_section_id' | 'verified_quote' | 'required_control_type'
      >
    >
  ) => void;
  onDeleteRight: (right_id: string) => void;
}

const CONTROL_TYPES = [
  'erasure_workflow',
  'breach_notification_pipeline',
  'cross_border_transfer_safeguard',
  'consent_and_purpose_limitation',
  'data_fiduciary_security_safeguard',
  'adequacy_or_restricted_transfer_gate',
];

export function RightsRegistryView({
  rights,
  corpus,
  onAddRight,
  onUpdateRight,
  onDeleteRight,
}: RightsRegistryViewProps) {
  const [pickerRightId, setPickerRightId] = useState<string | null>(null);
  const [newRightId, setNewRightId] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newSectionId, setNewSectionId] = useState(corpus[0]?.id || '');
  const [newQuote, setNewQuote] = useState('');
  const [newControlType, setNewControlType] = useState('erasure_workflow');
  const [formError, setFormError] = useState<string | null>(null);

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const slug = newRightId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_');
    if (!slug) {
      setFormError('Right ID is required (e.g., right_to_erasure).');
      return;
    }
    if (rights.some((r) => r.right_id === slug)) {
      setFormError(`Right ID "${slug}" already exists.`);
      return;
    }
    if (!newLabel.trim()) {
      setFormError('Label is required.');
      return;
    }
    if (!newSectionId) {
      setFormError('Select a source corpus section.');
      return;
    }
    onAddRight({
      right_id: slug,
      label: newLabel.trim(),
      source_section_id: newSectionId,
      verified_quote: newQuote,
      required_control_type: newControlType,
    });
    setNewRightId('');
    setNewLabel('');
    setNewQuote('');
  };

  const splitSelectableSentences = (text: string): string[] => {
    return text
      .split(/(?<!\bArt|\bSec|\bNo|\bReg)[.;]\s+|\n+/i)
      .map((s) => s.trim())
      .filter((s) => s.length >= 12);
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#0D1526] border border-slate-800 rounded-lg p-4">
        <h2 className="text-sm font-semibold text-slate-100">
          Deterministic Mandatory-Rights Guardrails
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Every entry must link to a corpus section and provide a quote verified verbatim by the Citation Firewall. Entries with unverified quotes are marked INVALID and cannot be used. Deadlines are extracted strictly if present in the verified quote itself; otherwise null.
        </p>
      </div>

      {/* Existing Rights Entries */}
      <div className="space-y-3">
        {rights.map((entry) => {
          const linkedSection = corpus.find(
            (s) => s.id === entry.source_section_id
          );
          const isValid = entry.verification.verified;
          const isPickerOpen = pickerRightId === entry.right_id;
          const sentences = linkedSection?.originalText
            ? splitSelectableSentences(linkedSection.originalText)
            : [];

          return (
            <div
              key={entry.right_id}
              data-testid={`right-entry-${entry.right_id}`}
              className="bg-[#0D1526] border border-slate-800 rounded-lg p-4 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded border ${
                      isValid
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : 'border-red-500/40 bg-red-500/10 text-red-300'
                    }`}
                  >
                    {isValid ? (
                      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-3 h-3" aria-hidden="true" />
                    )}
                    <span>{isValid ? 'VALID' : 'INVALID (Cannot be used)'}</span>
                  </span>
                  <span className="font-mono text-xs text-slate-300">
                    {entry.right_id}
                  </span>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="text-sm font-semibold text-slate-100">
                    {entry.label}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-slate-400">
                    Deadline:{' '}
                    <strong className="text-slate-200">
                      {entry.deadline ?? 'null'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    aria-label={`Delete right ${entry.right_id}`}
                    onClick={() => onDeleteRight(entry.right_id)}
                    className="p-1.5 rounded border border-slate-700 hover:border-red-500/60 text-slate-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor={`right-sec-${entry.right_id}`}
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    Source Corpus Section
                  </label>
                  <select
                    id={`right-sec-${entry.right_id}`}
                    value={entry.source_section_id}
                    onChange={(e) =>
                      onUpdateRight(entry.right_id, {
                        source_section_id: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-xs bg-[#080D19] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    {corpus.length === 0 && (
                      <option value="">No corpus sections loaded</option>
                    )}
                    {corpus.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.framework} · {sec.sectionRef} ({sec.status})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={`right-ctrl-${entry.right_id}`}
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    Required Control Type
                  </label>
                  <select
                    id={`right-ctrl-${entry.right_id}`}
                    value={entry.required_control_type}
                    onChange={(e) =>
                      onUpdateRight(entry.right_id, {
                        required_control_type: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-[#080D19] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    {CONTROL_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {ct}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor={`right-quote-${entry.right_id}`}
                    className="text-xs font-medium text-slate-300"
                  >
                    Verified Statutory Quote (checked live by Citation Firewall)
                  </label>
                  {linkedSection && linkedSection.status === 'READY' && (
                    <button
                      type="button"
                      aria-expanded={isPickerOpen}
                      onClick={() =>
                        setPickerRightId(isPickerOpen ? null : entry.right_id)
                      }
                      className="text-xs text-blue-400 hover:text-blue-300 underline cursor-pointer"
                    >
                      {isPickerOpen
                        ? 'Hide Section Snippets'
                        : 'Pick snippet from pasted section text'}
                    </button>
                  )}
                </div>
                <textarea
                  id={`right-quote-${entry.right_id}`}
                  rows={2}
                  value={entry.verified_quote}
                  onChange={(e) =>
                    onUpdateRight(entry.right_id, {
                      verified_quote: e.target.value,
                    })
                  }
                  placeholder="Paste or select an exact verbatim substring from the linked corpus section..."
                  className="w-full px-3 py-2 text-xs font-mono bg-[#080D19] border border-slate-700 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              {isPickerOpen && sentences.length > 0 && (
                <div className="p-3 rounded bg-[#080D19] border border-blue-500/30 space-y-2">
                  <div className="text-[11px] font-mono text-blue-300">
                    Click any clause from {linkedSection?.framework}{' '}
                    {linkedSection?.sectionRef} to bind verbatim:
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1.5">
                    {sentences.map((sent, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          onUpdateRight(entry.right_id, {
                            verified_quote: sent,
                          });
                          setPickerRightId(null);
                        }}
                        className="w-full text-left p-2 rounded border border-slate-800 hover:border-blue-500/50 bg-[#0D1526] text-xs font-mono text-slate-200 cursor-pointer"
                      >
                        {sent}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div
                className={`text-xs font-mono px-3 py-2 rounded border ${
                  isValid
                    ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-300'
                    : 'border-red-500/30 bg-red-500/5 text-red-300'
                }`}
              >
                {isValid
                  ? `Citation Firewall VERIFIED at chars ${entry.verification.charStart}–${entry.verification.charEnd} in ${entry.source_section_id}.`
                  : `Firewall Rejection: ${entry.verification.reason || 'Unverified quote.'}`}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add New Mandatory Right Form */}
      <form
        onSubmit={handleCreate}
        className="bg-[#0D1526] border border-slate-800 rounded-lg p-4 space-y-3"
      >
        <h3 className="text-sm font-semibold text-slate-100">
          Add Mandatory Right Entry
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label
              htmlFor="new-right-id"
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              Right ID *
            </label>
            <input
              id="new-right-id"
              type="text"
              value={newRightId}
              onChange={(e) => setNewRightId(e.target.value)}
              placeholder="e.g., cross_border_safeguard"
              className="w-full px-3 py-2 text-xs font-mono bg-[#080D19] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label
              htmlFor="new-right-label"
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              Human Label *
            </label>
            <input
              id="new-right-label"
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="e.g., Appropriate Transfer Safeguards"
              className="w-full px-3 py-2 text-xs bg-[#080D19] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label
              htmlFor="new-right-section"
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              Source Corpus Section *
            </label>
            <select
              id="new-right-section"
              value={newSectionId}
              onChange={(e) => setNewSectionId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#080D19] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
            >
              {corpus.map((sec) => (
                <option key={sec.id} value={sec.id}>
                  {sec.framework} · {sec.sectionRef} ({sec.status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="new-right-ctrl"
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              Required Control Type *
            </label>
            <select
              id="new-right-ctrl"
              value={newControlType}
              onChange={(e) => setNewControlType(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-[#080D19] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
            >
              {CONTROL_TYPES.map((ct) => (
                <option key={ct} value={ct}>
                  {ct}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label
            htmlFor="new-right-quote"
            className="block text-xs font-medium text-slate-300 mb-1"
          >
            Verbatim Quote (verified on save)
          </label>
          <textarea
            id="new-right-quote"
            rows={2}
            value={newQuote}
            onChange={(e) => setNewQuote(e.target.value)}
            placeholder="Paste exact quote from the selected corpus section..."
            className="w-full px-3 py-2 text-xs font-mono bg-[#080D19] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
          />
        </div>
        {formError && (
          <div
            role="alert"
            className="p-2 rounded border border-red-500/40 bg-red-500/10 text-xs text-red-300"
          >
            {formError}
          </div>
        )}
        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add & Verify Right</span>
          </button>
        </div>
      </form>
    </div>
  );
}
