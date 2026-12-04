import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileUp,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CorpusSection } from '../types/lexforge';
import { normalizeText, splitCorpusByHeadings } from '../engine/normalizer';
import {
  parseCorpusFromJson,
  serializeCorpusToJson,
} from '../engine/storage';

interface CorpusViewProps {
  corpus: CorpusSection[];
  onLoadDemoCorpus: () => void;
  onUpdateSection: (
    id: string,
    patch: Partial<
      Pick<
        CorpusSection,
        | 'originalText'
        | 'normalizedText'
        | 'publicationDate'
        | 'commencementStatus'
        | 'effectiveDate'
        | 'status'
        | 'hypotheticalText'
        | 'hypotheticalNormalizedText'
        | 'amendmentInjectedAt'
        | 'isSimulatedAmendment'
      >
    >
  ) => void;
  onAddUserSections: (sections: CorpusSection[]) => void;
  onImportCorpusSections: (sections: CorpusSection[]) => void;
  onDeleteUserSection: (id: string) => void;
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function CorpusView({
  corpus,
  onLoadDemoCorpus,
  onUpdateSection,
  onAddUserSections,
  onImportCorpusSections,
  onDeleteUserSection,
}: CorpusViewProps) {
  const [activeSourceTab, setActiveSourceTab] = useState<'demo' | 'user'>('demo');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const [jsonStatus, setJsonStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Inline editor state
  const [draftText, setDraftText] = useState('');
  const [draftPubDate, setDraftPubDate] = useState('');
  const [draftCommStatus, setDraftCommStatus] = useState('');
  const [draftEffectiveDate, setDraftEffectiveDate] = useState('');

  // User corpus upload/paste state
  const [userFramework, setUserFramework] = useState('');
  const [userJurisdiction, setUserJurisdiction] = useState('');
  const [userInstrument, setUserInstrument] = useState('');
  const [userUrl, setUserUrl] = useState('');
  const [userPubDate, setUserPubDate] = useState('');
  const [userCommStatus, setUserCommStatus] = useState('');
  const [userEffectiveDate, setUserEffectiveDate] = useState('');
  const [userRawText, setUserRawText] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  const demoSections = corpus.filter((s) => s.sourceType === 'demo');
  const userSections = corpus.filter((s) => s.sourceType === 'user');
  const displayedSections = activeSourceTab === 'demo' ? demoSections : userSections;

  const handleExportJson = () => {
    try {
      const jsonText = serializeCorpusToJson(corpus);
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lexforge-corpus-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setJsonStatus({
        type: 'success',
        message: `Exported ${corpus.length} corpus section(s) as JSON.`,
      });
    } catch {
      setJsonStatus({
        type: 'error',
        message: 'Failed to export corpus JSON.',
      });
    }
  };

  const handleImportJsonFile = async (e: ChangeEvent<HTMLInputElement>) => {
    setJsonStatus(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setJsonStatus({ type: 'error', message: 'JSON file exceeds 5 MB limit.' });
      return;
    }
    try {
      const text = await file.text();
      const result = parseCorpusFromJson(text);
      if (!result.ok) {
        setJsonStatus({ type: 'error', message: result.error });
        return;
      }
      onImportCorpusSections(result.sections);
      setJsonStatus({
        type: 'success',
        message: `Imported ${result.sections.length} section(s) from JSON and persisted to browser storage.`,
      });
    } catch {
      setJsonStatus({ type: 'error', message: 'Failed to read selected JSON file.' });
    }
  };

  const startEditing = (sec: CorpusSection) => {
    setEditingId(sec.id);
    setDraftText(sec.originalText);
    setDraftPubDate(sec.publicationDate);
    setDraftCommStatus(sec.commencementStatus);
    setDraftEffectiveDate(sec.effectiveDate);
  };

  const saveEdit = (sec: CorpusSection) => {
    const rawText = draftText;
    const normalized = normalizeText(rawText);
    onUpdateSection(sec.id, {
      originalText: rawText,
      normalizedText: normalized,
      publicationDate: draftPubDate.trim() || 'Not entered',
      commencementStatus: draftCommStatus.trim() || 'Not entered',
      effectiveDate: draftEffectiveDate.trim() || 'Not entered',
      status: rawText.trim().length > 0 ? 'READY' : 'NEEDS OFFICIAL TEXT',
    });
    setEditingId(null);
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    setUploadSuccess(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setUploadError('File exceeds 2 MB limit.');
      return;
    }
    try {
      const text = await file.text();
      setUserRawText(text);
      if (!userInstrument.trim()) {
        setUserInstrument(file.name.replace(/\.[^/.]+$/, ''));
      }
    } catch {
      setUploadError('Failed to read uploaded file.');
    }
  };

  const handleImportUserCorpus = (e: FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    setUploadSuccess(null);

    if (!userFramework.trim()) {
      setUploadError('Framework name is required (e.g., EU GDPR, HIPAA, DPDPA).');
      return;
    }
    if (!userJurisdiction.trim()) {
      setUploadError('Jurisdiction is required (e.g., European Union, India, US).');
      return;
    }
    if (!userRawText.trim()) {
      setUploadError('Paste corpus text or upload a .txt file before importing.');
      return;
    }

    const parsed = splitCorpusByHeadings(userRawText, {
      framework: userFramework,
      jurisdiction: userJurisdiction,
      instrument: userInstrument.trim() || `${userFramework.trim()} Instrument`,
      officialSourceUrl: userUrl.trim() || 'Not entered',
      publicationDate: userPubDate.trim() || 'Not entered',
      commencementStatus: userCommStatus.trim() || 'Not entered',
      effectiveDate: userEffectiveDate.trim() || 'Not entered',
      sourceType: 'user',
    });

    onAddUserSections(parsed);
    setUploadSuccess(
      `Imported ${parsed.length} section(s) into User Corpus (split by Article / Section headings).`
    );
    setUserRawText('');
    setActiveSourceTab('user');
  };

  return (
    <div className="space-y-6">
      {/* Source Isolation Header & Controls */}
      <div className="bg-[#0D1526] border border-slate-800 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Corpus Source Partitioning
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Demo Corpus and User Corpus are strictly separated. Original text is stored unmodified; normalized text is computed separately for matching.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            role="tablist"
            aria-label="Corpus source partition"
            className="flex items-center p-0.5 rounded-md bg-[#080D19] border border-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeSourceTab === 'demo'}
              onClick={() => setActiveSourceTab('demo')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSourceTab === 'demo'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Demo Corpus ({demoSections.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSourceTab === 'user'}
              onClick={() => setActiveSourceTab('user')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSourceTab === 'user'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              User Corpus ({userSections.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onLoadDemoCorpus();
              setActiveSourceTab('demo');
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Load Demo Corpus</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-700 bg-[#080D19] hover:border-blue-500 text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
            <span>Export corpus as JSON</span>
          </button>

          <button
            type="button"
            onClick={() => jsonFileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-700 bg-[#080D19] hover:border-violet-500 text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
            <span>Import corpus from JSON</span>
          </button>
          <input
            ref={jsonFileInputRef}
            type="file"
            aria-label="Import corpus JSON file"
            accept=".json,application/json"
            onChange={handleImportJsonFile}
            className="hidden"
          />
        </div>
      </div>

      {jsonStatus && (
        <div
          role={jsonStatus.type === 'error' ? 'alert' : 'status'}
          data-testid="corpus-json-status"
          className={`p-3 rounded-lg border text-xs ${
            jsonStatus.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/40 bg-red-500/10 text-red-200'
          }`}
        >
          {jsonStatus.message}
        </div>
      )}

      {/* User Corpus Upload / Auto-Split Form */}
      {activeSourceTab === 'user' && (
        <form
          onSubmit={handleImportUserCorpus}
          className="bg-[#0D1526] border border-slate-800 rounded-lg p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Upload or Paste User Corpus
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Automatically splits uploaded .txt files or pasted text by headings like "Article X" or "Section X".
              </p>
            </div>
            <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded border border-slate-700 bg-[#080D19] hover:border-blue-500 text-slate-200 cursor-pointer whitespace-nowrap shrink-0">
              <FileUp className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
              <span>Upload .txt File</span>
              <input
                type="file"
                accept=".txt,.md,.text"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label
                htmlFor="user-framework"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Framework *
              </label>
              <input
                id="user-framework"
                type="text"
                value={userFramework}
                onChange={(e) => setUserFramework(e.target.value)}
                placeholder="e.g., EU GDPR or DPDP Act 2023"
                className="w-full px-3 py-2 text-xs bg-[#080D19] border border-slate-700 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label
                htmlFor="user-jurisdiction"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Jurisdiction *
              </label>
              <input
                id="user-jurisdiction"
                type="text"
                value={userJurisdiction}
                onChange={(e) => setUserJurisdiction(e.target.value)}
                placeholder="e.g., European Union, India"
                className="w-full px-3 py-2 text-xs bg-[#080D19] border border-slate-700 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label
                htmlFor="user-instrument"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Instrument
              </label>
              <input
                id="user-instrument"
                type="text"
                value={userInstrument}
                onChange={(e) => setUserInstrument(e.target.value)}
                placeholder="e.g., Regulation (EU) 2016/679"
                className="w-full px-3 py-2 text-xs bg-[#080D19] border border-slate-700 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label
                htmlFor="user-url"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Official Source URL
              </label>
              <input
                id="user-url"
                type="url"
                value={userUrl}
                onChange={(e) => setUserUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 text-xs bg-[#080D19] border border-slate-700 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="user-pub-date"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Publication Date
              </label>
              <input
                id="user-pub-date"
                type="text"
                value={userPubDate}
                onChange={(e) => setUserPubDate(e.target.value)}
                placeholder="Not entered"
                className="w-full px-3 py-2 text-xs bg-[#080D19] border border-slate-700 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label
                htmlFor="user-comm-status"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Commencement Status
              </label>
              <input
                id="user-comm-status"
                type="text"
                value={userCommStatus}
                onChange={(e) => setUserCommStatus(e.target.value)}
                placeholder="Not entered"
                className="w-full px-3 py-2 text-xs bg-[#080D19] border border-slate-700 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label
                htmlFor="user-eff-date"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Effective Date
              </label>
              <input
                id="user-eff-date"
                type="text"
                value={userEffectiveDate}
                onChange={(e) => setUserEffectiveDate(e.target.value)}
                placeholder="Not entered"
                className="w-full px-3 py-2 text-xs bg-[#080D19] border border-slate-700 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="user-raw-text"
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              Statute Text (auto-split by "Article X" / "Section X" headings) *
            </label>
            <textarea
              id="user-raw-text"
              rows={5}
              value={userRawText}
              onChange={(e) => setUserRawText(e.target.value)}
              placeholder={`Article 17 - Right to erasure\nPaste exact statutory text...\n\nSection 8 - Obligations\nPaste exact statutory text...`}
              className="w-full px-3 py-2 text-xs font-mono bg-[#080D19] border border-slate-700 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          {uploadError && (
            <div
              role="alert"
              className="p-2.5 rounded border border-red-500/40 bg-red-500/10 text-xs text-red-300"
            >
              {uploadError}
            </div>
          )}
          {uploadSuccess && (
            <div
              role="status"
              className="p-2.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-300"
            >
              {uploadSuccess}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium rounded-md bg-violet-600 hover:bg-violet-500 text-white transition-colors cursor-pointer"
            >
              Auto-Split & Import into User Corpus
            </button>
          </div>
        </form>
      )}

      {/* Empty State */}
      {displayedSections.length === 0 ? (
        <div className="bg-[#0D1526] border border-slate-800 rounded-lg p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-200">
            {activeSourceTab === 'demo'
              ? 'Demo Corpus metadata is not loaded yet.'
              : 'No User Corpus sections uploaded yet.'}
          </p>
          <p className="text-xs text-slate-400 max-w-lg mx-auto">
            {activeSourceTab === 'demo'
              ? 'Click "Load Demo Corpus" to initialize EUR-Lex GDPR (Articles 17, 33, 44, 45, 46) and India DPDP Act 2023 (Sections 8, 16) slots with empty text fields ready for official statute pasting.'
              : 'Use the form above to upload a .txt corpus file or paste organizer-provided statutory text.'}
          </p>
          {activeSourceTab === 'demo' && (
            <button
              type="button"
              onClick={onLoadDemoCorpus}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Load Demo Corpus</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {displayedSections.map((sec) => {
            const isEditing = editingId === sec.id;
            const isComparing = compareId === sec.id;
            const isReady = sec.status === 'READY' && sec.originalText.trim().length > 0;

            return (
              <div
                key={sec.id}
                data-testid={`corpus-section-${sec.id}`}
                className="bg-[#0D1526] border border-slate-800 rounded-lg p-4 space-y-3"
              >
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-mono px-1.5 py-0.5 rounded border text-[11px] ${
                          sec.sourceType === 'demo'
                            ? 'border-blue-500/40 text-blue-300 bg-blue-500/10'
                            : 'border-violet-500/40 text-violet-300 bg-violet-500/10'
                        }`}
                      >
                        {sec.sourceType === 'demo' ? 'Demo Corpus' : 'User Corpus'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-mono px-1.5 py-0.5 rounded border text-[11px] ${
                          isReady
                            ? 'border-emerald-500/40 text-emerald-300 bg-emerald-500/10'
                            : 'border-amber-500/40 text-amber-300 bg-amber-500/10'
                        }`}
                      >
                        {isReady ? (
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>{sec.status}</span>
                      </span>
                      {sec.isSimulatedAmendment && (
                        <span className="font-mono px-1.5 py-0.5 rounded border border-fuchsia-500/40 text-fuchsia-300 bg-fuchsia-500/10 text-[11px]">
                          SIMULATION, NOT ENACTED LAW
                        </span>
                      )}
                      <span className="font-mono text-slate-400">{sec.id}</span>
                    </div>

                    <h3 className="text-sm font-semibold text-slate-100">
                      {sec.framework} · {sec.sectionRef} — {sec.title}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                      <span>Jurisdiction: {sec.jurisdiction}</span>
                      <span aria-hidden="true">·</span>
                      <span>Instrument: {sec.instrument}</span>
                      <span aria-hidden="true">·</span>
                      <span>Publication: {sec.publicationDate}</span>
                      <span aria-hidden="true">·</span>
                      <span>Commencement: {sec.commencementStatus}</span>
                      <span aria-hidden="true">·</span>
                      <span>Effective: {sec.effectiveDate}</span>
                      {isSafeHttpUrl(sec.officialSourceUrl) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <a
                            href={sec.officialSourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 underline"
                          >
                            <span>Official Source</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isReady && (
                      <button
                        type="button"
                        aria-expanded={isComparing}
                        onClick={() =>
                          setCompareId(isComparing ? null : sec.id)
                        }
                        className="px-2.5 py-1.5 text-xs font-medium rounded border border-slate-700 bg-[#080D19] hover:border-slate-500 text-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        {isComparing
                          ? 'Hide Normalized'
                          : 'Original vs Normalized'}
                      </button>
                    )}

                    <button
                      type="button"
                      aria-expanded={isEditing}
                      onClick={() =>
                        isEditing ? setEditingId(null) : startEditing(sec)
                      }
                      className="px-3 py-1.5 text-xs font-medium rounded border border-blue-500/40 bg-blue-600/15 hover:bg-blue-600/25 text-blue-200 cursor-pointer whitespace-nowrap"
                    >
                      {isEditing ? 'Cancel Edit' : 'Paste / Edit Text & Dates'}
                    </button>

                    {sec.isSimulatedAmendment && sec.hypotheticalText && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSection(sec.id, {
                            hypotheticalText: undefined,
                            hypotheticalNormalizedText: undefined,
                            amendmentInjectedAt: undefined,
                            isSimulatedAmendment: false,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-amber-500/40 text-amber-300 hover:bg-amber-500/10 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Clear Hypothetical Amendment</span>
                      </button>
                    )}

                    {sec.sourceType === 'user' && (
                      <button
                        type="button"
                        aria-label={`Delete ${sec.framework} ${sec.sectionRef}`}
                        onClick={() => onDeleteUserSection(sec.id)}
                        className="p-1.5 rounded border border-slate-700 hover:border-red-500/60 text-slate-400 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {!isReady && !isEditing && (
                  <div className="p-3 rounded border border-amber-500/30 bg-amber-500/5 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <span>
                      NEEDS OFFICIAL TEXT — This section cannot be retrieved or cited until you paste the exact official text from the official source.
                    </span>
                    <button
                      type="button"
                      onClick={() => startEditing(sec)}
                      className="px-2.5 py-1 text-xs font-medium rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 border border-amber-500/40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Paste Official Text
                    </button>
                  </div>
                )}

                {isEditing && (
                  <div className="p-4 rounded bg-[#080D19] border border-slate-700 space-y-3">
                    <div>
                      <label
                        htmlFor={`edit-text-${sec.id}`}
                        className="block text-xs font-medium text-slate-200 mb-1"
                      >
                        Original Official Statute Text (stored unmodified)
                      </label>
                      <textarea
                        id={`edit-text-${sec.id}`}
                        rows={5}
                        value={draftText}
                        onChange={(e) => setDraftText(e.target.value)}
                        placeholder="Paste verbatim statutory text from official EUR-Lex or India Code / MeitY source..."
                        className="w-full px-3 py-2 text-xs font-mono bg-[#070B14] border border-slate-700 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label
                          htmlFor={`edit-pub-${sec.id}`}
                          className="block text-xs font-medium text-slate-300 mb-1"
                        >
                          Publication Date
                        </label>
                        <input
                          id={`edit-pub-${sec.id}`}
                          type="text"
                          value={draftPubDate}
                          onChange={(e) => setDraftPubDate(e.target.value)}
                          placeholder="Not entered"
                          className="w-full px-2.5 py-1.5 text-xs bg-[#070B14] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-comm-${sec.id}`}
                          className="block text-xs font-medium text-slate-300 mb-1"
                        >
                          Commencement Status
                        </label>
                        <input
                          id={`edit-comm-${sec.id}`}
                          type="text"
                          value={draftCommStatus}
                          onChange={(e) => setDraftCommStatus(e.target.value)}
                          placeholder="Not entered"
                          className="w-full px-2.5 py-1.5 text-xs bg-[#070B14] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-eff-${sec.id}`}
                          className="block text-xs font-medium text-slate-300 mb-1"
                        >
                          Effective Date
                        </label>
                        <input
                          id={`edit-eff-${sec.id}`}
                          type="text"
                          value={draftEffectiveDate}
                          onChange={(e) => setDraftEffectiveDate(e.target.value)}
                          placeholder="Not entered"
                          className="w-full px-2.5 py-1.5 text-xs bg-[#070B14] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 text-xs rounded border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEdit(sec)}
                        className="px-3.5 py-1.5 text-xs font-medium rounded bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                      >
                        Save Official Text
                      </button>
                    </div>
                  </div>
                )}

                {isReady && !isEditing && (
                  <div
                    className={`grid gap-3 ${
                      isComparing || (sec.isSimulatedAmendment && sec.hypotheticalText)
                        ? 'grid-cols-1 lg:grid-cols-2'
                        : 'grid-cols-1'
                    }`}
                  >
                    <div>
                      <div className="text-[11px] font-mono text-slate-400 mb-1">
                        ORIGINAL TEXT ({sec.originalText.length} chars — immutable, never overwritten)
                      </div>
                      <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-200 bg-[#080D19] border border-slate-800 rounded p-3">
                        {sec.originalText}
                      </pre>
                    </div>
                    {sec.isSimulatedAmendment && sec.hypotheticalText && (
                      <div>
                        <div className="text-[11px] font-mono text-fuchsia-300 mb-1">
                          HYPOTHETICAL VERSION — SIMULATION, NOT ENACTED LAW ({sec.hypotheticalText.length} chars)
                        </div>
                        <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-fuchsia-100 bg-fuchsia-950/15 border border-fuchsia-500/40 rounded p-3">
                          {sec.hypotheticalText}
                        </pre>
                      </div>
                    )}
                    {isComparing && (
                      <div>
                        <div className="text-[11px] font-mono text-violet-300 mb-1">
                          NORMALIZED TEXT ({sec.normalizedText.length} chars — lowercase, collapsed whitespace, ASCII quotes/dashes)
                        </div>
                        <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-300 bg-[#080D19] border border-violet-500/30 rounded p-3">
                          {sec.normalizedText}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
