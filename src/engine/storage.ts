import { PERMANENT_DISCLAIMER } from '../data/demoCorpus';
import type {
  AmendmentSimulationResult,
  BlockedClaim,
  CorpusSection,
  PipelineLogEntry,
  PipelineRunOutput,
  PipelineStageState,
  RightRegistryEntry,
  SavedAmendmentRecord,
} from '../types/lexforge';
import { normalizeText } from './normalizer';

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export const STORAGE_KEYS = {
  corpus: 'lexforge.v1.corpus',
  rights: 'lexforge.v1.rights',
  amendments: 'lexforge.v1.amendments',
  analysis: 'lexforge.v1.analysis',
} as const;

export interface PersistedAnalysisState {
  featureDescription: string;
  mode: 'demo' | 'live';
  baselineRunOutput: PipelineRunOutput | null;
  lastRunOutput: PipelineRunOutput | null;
  amendmentSimulation: AmendmentSimulationResult | null;
  stages: PipelineStageState[];
  logs: PipelineLogEntry[];
  blockedClaims: BlockedClaim[];
  counters: {
    verified: number;
    blocked: number;
    retries: number;
  };
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function safeReadJson<T>(key: string, storage?: StorageLike | null): T | null {
  try {
    const store = storage ?? getDefaultStorage();
    if (!store) return null;
    const raw = store.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(
  key: string,
  value: unknown,
  storage?: StorageLike | null
): boolean {
  try {
    const store = storage ?? getDefaultStorage();
    if (!store) return false;
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function sanitizeCorpusSection(
  raw: unknown,
  index: number
): CorpusSection | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const originalText = typeof obj.originalText === 'string' ? obj.originalText : '';
  const framework =
    typeof obj.framework === 'string' && obj.framework.trim()
      ? obj.framework.trim()
      : 'Imported Framework';
  const sectionRef =
    typeof obj.sectionRef === 'string' && obj.sectionRef.trim()
      ? obj.sectionRef.trim()
      : `Section ${index + 1}`;
  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim()
      : `imported-${framework.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${index + 1}`;

  const hypotheticalText =
    typeof obj.hypotheticalText === 'string' && obj.hypotheticalText.trim().length > 0
      ? obj.hypotheticalText
      : undefined;

  const isSimulatedAmendment = Boolean(
    hypotheticalText && obj.isSimulatedAmendment !== false
  );

  return {
    id,
    framework,
    jurisdiction:
      typeof obj.jurisdiction === 'string' && obj.jurisdiction.trim()
        ? obj.jurisdiction.trim()
        : 'Unspecified',
    instrument:
      typeof obj.instrument === 'string' && obj.instrument.trim()
        ? obj.instrument.trim()
        : framework,
    sectionRef,
    title:
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim()
        : sectionRef,
    originalText,
    normalizedText: normalizeText(originalText),
    officialSourceUrl:
      typeof obj.officialSourceUrl === 'string' && obj.officialSourceUrl.trim()
        ? obj.officialSourceUrl.trim()
        : 'Not entered',
    publicationDate:
      typeof obj.publicationDate === 'string' && obj.publicationDate.trim()
        ? obj.publicationDate.trim()
        : 'Not entered',
    commencementStatus:
      typeof obj.commencementStatus === 'string' && obj.commencementStatus.trim()
        ? obj.commencementStatus.trim()
        : 'Not entered',
    effectiveDate:
      typeof obj.effectiveDate === 'string' && obj.effectiveDate.trim()
        ? obj.effectiveDate.trim()
        : 'Not entered',
    sourceType: obj.sourceType === 'demo' ? 'demo' : 'user',
    status: originalText.trim().length > 0 ? 'READY' : 'NEEDS OFFICIAL TEXT',
    hypotheticalText,
    hypotheticalNormalizedText: hypotheticalText
      ? normalizeText(hypotheticalText)
      : undefined,
    amendmentInjectedAt:
      typeof obj.amendmentInjectedAt === 'string'
        ? obj.amendmentInjectedAt
        : undefined,
    isSimulatedAmendment,
  };
}

export function loadPersistedCorpus(
  storage?: StorageLike | null
): CorpusSection[] | null {
  const raw = safeReadJson<unknown>(STORAGE_KEYS.corpus, storage);
  if (!Array.isArray(raw)) return null;
  const cleaned = raw
    .map((item, idx) => sanitizeCorpusSection(item, idx))
    .filter((s): s is CorpusSection => s !== null);
  return cleaned;
}

export function savePersistedCorpus(
  corpus: CorpusSection[],
  storage?: StorageLike | null
): boolean {
  // Never store transient execution fields inside persisted corpus
  const clean = corpus.map(({ baselineOriginalText: _drop, ...rest }) => rest);
  return safeWriteJson(STORAGE_KEYS.corpus, clean, storage);
}

export function loadPersistedRights(
  storage?: StorageLike | null
): RightRegistryEntry[] | null {
  const raw = safeReadJson<unknown>(STORAGE_KEYS.rights, storage);
  if (!Array.isArray(raw)) return null;
  const valid = raw.filter(
    (item): item is RightRegistryEntry =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as RightRegistryEntry).right_id === 'string' &&
      typeof (item as RightRegistryEntry).source_section_id === 'string'
  );
  return valid;
}

export function savePersistedRights(
  rights: RightRegistryEntry[],
  storage?: StorageLike | null
): boolean {
  return safeWriteJson(STORAGE_KEYS.rights, rights, storage);
}

export function loadPersistedAmendments(
  storage?: StorageLike | null
): SavedAmendmentRecord[] {
  const raw = safeReadJson<unknown>(STORAGE_KEYS.amendments, storage);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is SavedAmendmentRecord =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as SavedAmendmentRecord).sectionId === 'string' &&
      typeof (item as SavedAmendmentRecord).hypotheticalText === 'string'
  );
}

export function savePersistedAmendments(
  amendments: SavedAmendmentRecord[],
  storage?: StorageLike | null
): boolean {
  return safeWriteJson(STORAGE_KEYS.amendments, amendments, storage);
}

export function loadPersistedAnalysis(
  storage?: StorageLike | null
): PersistedAnalysisState | null {
  const raw = safeReadJson<unknown>(STORAGE_KEYS.analysis, storage);
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<PersistedAnalysisState>;
  const safeStages = Array.isArray(obj.stages)
    ? obj.stages.map((st) =>
        st.status === 'running' || st.status === 'retrying'
          ? {
              ...st,
              status: 'failed' as const,
              error: st.error || 'Interrupted by page reload',
            }
          : st
      )
    : [];

  return {
    featureDescription:
      typeof obj.featureDescription === 'string' ? obj.featureDescription : '',
    mode: obj.mode === 'live' ? 'live' : 'demo',
    baselineRunOutput: obj.baselineRunOutput ?? null,
    lastRunOutput: obj.lastRunOutput ?? null,
    amendmentSimulation: obj.amendmentSimulation ?? null,
    stages: safeStages,
    logs: Array.isArray(obj.logs) ? obj.logs.slice(-250) : [],
    blockedClaims: Array.isArray(obj.blockedClaims) ? obj.blockedClaims : [],
    counters:
      obj.counters && typeof obj.counters === 'object'
        ? {
            verified: Number(obj.counters.verified) || 0,
            blocked: Number(obj.counters.blocked) || 0,
            retries: Number(obj.counters.retries) || 0,
          }
        : { verified: 0, blocked: 0, retries: 0 },
  };
}

export function savePersistedAnalysis(
  state: PersistedAnalysisState,
  storage?: StorageLike | null
): boolean {
  const compact: PersistedAnalysisState = {
    ...state,
    logs: state.logs.slice(-250),
  };
  return safeWriteJson(STORAGE_KEYS.analysis, compact, storage);
}

export interface CorpusJsonExportBundle {
  format: 'lexforge-corpus-v1';
  exportedAt: string;
  disclaimer: string;
  sections: CorpusSection[];
}

export function serializeCorpusToJson(corpus: CorpusSection[]): string {
  const cleanSections = corpus.map(({ baselineOriginalText: _drop, ...sec }) => sec);
  const bundle: CorpusJsonExportBundle = {
    format: 'lexforge-corpus-v1',
    exportedAt: new Date().toISOString(),
    disclaimer: PERMANENT_DISCLAIMER,
    sections: cleanSections,
  };
  return JSON.stringify(bundle, null, 2);
}

export function parseCorpusFromJson(
  jsonText: string
):
  | { ok: true; sections: CorpusSection[] }
  | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText) as unknown;
    let rawList: unknown[] | null = null;
    if (Array.isArray(parsed)) {
      rawList = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.sections)) {
        rawList = obj.sections;
      } else if (Array.isArray(obj.corpus)) {
        rawList = obj.corpus;
      }
    }

    if (!rawList) {
      return {
        ok: false,
        error:
          'Invalid corpus JSON structure. Expected an array or an object with a "sections" array.',
      };
    }

    const sections = rawList
      .map((item, idx) => sanitizeCorpusSection(item, idx))
      .filter((s): s is CorpusSection => s !== null);

    if (sections.length === 0) {
      return {
        ok: false,
        error: 'No valid corpus section objects found in JSON file.',
      };
    }

    return { ok: true, sections };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Malformed JSON: ${err.message}`
          : 'Unable to parse corpus JSON.',
    };
  }
}
