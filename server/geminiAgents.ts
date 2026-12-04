import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';

export type AgentStageName =
  | 'feature_analyst'
  | 'retriever'
  | 'obligation_mapper'
  | 'conflict_detector'
  | 'architect';

export interface CorpusSectionInput {
  id: string;
  framework: string;
  jurisdiction: string;
  instrument: string;
  sectionRef: string;
  title: string;
  originalText: string;
}

export interface RightRequirementInput {
  right_id: string;
  label: string;
  source_section_id: string;
  verified_quote: string;
  required_control_type: string;
  deadline: string | null;
}

export interface RunAgentStageRequest {
  stage: AgentStageName;
  featureDescription: string;
  corpus: CorpusSectionInput[];
  featureAnalysis?: unknown;
  retrievedSectionIds?: string[];
  obligations?: unknown;
  conflicts?: unknown;
  rightsRegistry?: RightRequirementInput[];
  retryReason?: string;
}

const stageCache = new Map<string, unknown>();
const MAX_CACHE_ENTRIES = 100;

function getCacheKey(payload: RunAgentStageRequest): string {
  const hash = crypto.createHash('sha256');
  hash.update(JSON.stringify(payload));
  return hash.digest('hex');
}

function setCache(key: string, value: unknown): void {
  if (stageCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = stageCache.keys().next().value;
    if (oldestKey) stageCache.delete(oldestKey);
  }
  stageCache.set(key, value);
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets, or switch to Demo Mode.'
    ) as Error & { status?: number; code?: string };
    err.status = 503;
    err.code = 'MISSING_API_KEY';
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatCorpusForPrompt(sections: CorpusSectionInput[]): string {
  return sections
    .map(
      (s) =>
        `=== SECTION_ID: ${s.id} | FRAMEWORK: ${s.framework} | JURISDICTION: ${s.jurisdiction} | REF: ${s.sectionRef} ===\n${s.originalText}`
    )
    .join('\n\n');
}

export async function executeGeminiAgentStage(
  req: RunAgentStageRequest
): Promise<{ data: unknown; cached: boolean }> {
  const cacheKey = getCacheKey(req);
  if (!req.retryReason && stageCache.has(cacheKey)) {
    return { data: stageCache.get(cacheKey), cached: true };
  }

  const ai = getGeminiClient();

  const systemInstruction =
    'You are a legal-engineering analysis agent in LexForge. ' +
    'CRITICAL RULES: (1) Never invent or recall statute text from memory. ' +
    '(2) Every exact_quote field MUST be copied VERBATIM character-for-character from the provided corpus section text. ' +
    '(3) Never modify, weaken, delay, or omit mandatory statutory rights (such as right to erasure or breach-notification windows) for business convenience. ' +
    '(4) Never invent a regulatory conflict; if the provided corpus text does not support one, classify it as "Insufficient evidence".';

  let contents = '';
  let responseSchema: Record<string, unknown> = {};

  if (req.stage === 'feature_analyst') {
    contents = `Analyze this proposed product feature for cross-jurisdictional data-protection compliance engineering:\n\n"${req.featureDescription}"\n\nExtract structured technical data flows, data categories, processing operations, jurisdictions involved, and cross-border transfer flows.`;
    responseSchema = {
      type: Type.OBJECT,
      properties: {
        feature_summary: { type: Type.STRING },
        data_categories: { type: Type.ARRAY, items: { type: Type.STRING } },
        processing_operations: { type: Type.ARRAY, items: { type: Type.STRING } },
        jurisdictions_involved: { type: Type.ARRAY, items: { type: Type.STRING } },
        transfer_flows: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: [
        'feature_summary',
        'data_categories',
        'processing_operations',
        'jurisdictions_involved',
        'transfer_flows',
      ],
    };
  } else if (req.stage === 'retriever') {
    const catalog = req.corpus
      .map(
        (s) =>
          `- id: "${s.id}", framework: "${s.framework}", jurisdiction: "${s.jurisdiction}", ref: "${s.sectionRef}", title: "${s.title}"`
      )
      .join('\n');

    contents = `Select the relevant section IDs from ONLY the provided populated corpus sections for this feature analysis.\n\nFeature: ${req.featureDescription}\nFeature Analysis: ${JSON.stringify(req.featureAnalysis ?? {})}\n\nAvailable Populated Corpus Sections:\n${catalog}`;
    responseSchema = {
      type: Type.OBJECT,
      properties: {
        selected_section_ids: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        retrieval_rationale: { type: Type.STRING },
      },
      required: ['selected_section_ids', 'retrieval_rationale'],
    };
  } else if (req.stage === 'obligation_mapper') {
    const selected = req.retrievedSectionIds?.length
      ? req.corpus.filter((s) => req.retrievedSectionIds!.includes(s.id))
      : req.corpus;

    contents =
      `Map concrete statutory obligations from ONLY the retrieved corpus sections below. For EVERY obligation, provide an exact_quote copied VERBATIM from that section_id.\n\n` +
      (req.retryReason ? `RETRY CORRECTION REQUIRED: ${req.retryReason}\n\n` : '') +
      `Feature: ${req.featureDescription}\n\nCorpus Text:\n${formatCorpusForPrompt(selected)}`;

    responseSchema = {
      type: Type.OBJECT,
      properties: {
        obligations: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              obligation_id: { type: Type.STRING },
              framework: { type: Type.STRING },
              jurisdiction: { type: Type.STRING },
              summary: { type: Type.STRING },
              section_id: { type: Type.STRING },
              exact_quote: { type: Type.STRING },
              linked_processes: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              linked_components: {
                type: Type.ARRAY,
                items: {
                  type: Type.STRING,
                  enum: [
                    'customer_database',
                    'regional_storage',
                    'transfer_gateway',
                    'research_access',
                    'encryption_service',
                    'audit_logging',
                    'deletion_retention',
                  ],
                },
              },
            },
            required: [
              'obligation_id',
              'framework',
              'jurisdiction',
              'summary',
              'section_id',
              'exact_quote',
            ],
          },
        },
      },
      required: ['obligations'],
    };
  } else if (req.stage === 'conflict_detector') {
    const selected = req.retrievedSectionIds?.length
      ? req.corpus.filter((s) => req.retrievedSectionIds!.includes(s.id))
      : req.corpus;

    contents =
      `Compare obligations across jurisdictions using ONLY the provided corpus sections. Identify conflicts and technical workarounds. ` +
      `Every exact_quote in clause_a and clause_b MUST be copied VERBATIM from the respective section_id text. ` +
      `Classification MUST be one of: "Direct conflict", "Potential conflict", "Apparent conflict", "Compatible", "Insufficient evidence". Never invent a conflict if the corpus text does not support one.\n\n` +
      (req.retryReason ? `RETRY CORRECTION REQUIRED: ${req.retryReason}\n\n` : '') +
      `Feature: ${req.featureDescription}\nMapped Obligations: ${JSON.stringify(req.obligations ?? [])}\n\nCorpus Text:\n${formatCorpusForPrompt(selected)}`;

    responseSchema = {
      type: Type.OBJECT,
      properties: {
        conflicts: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              conflict_id: { type: Type.STRING },
              clause_a: {
                type: Type.OBJECT,
                properties: {
                  section_id: { type: Type.STRING },
                  clause_label: { type: Type.STRING },
                  jurisdiction: { type: Type.STRING },
                  exact_quote: { type: Type.STRING },
                },
                required: ['section_id', 'clause_label', 'jurisdiction', 'exact_quote'],
              },
              clause_b: {
                type: Type.OBJECT,
                properties: {
                  section_id: { type: Type.STRING },
                  clause_label: { type: Type.STRING },
                  jurisdiction: { type: Type.STRING },
                  exact_quote: { type: Type.STRING },
                },
                required: ['section_id', 'clause_label', 'jurisdiction', 'exact_quote'],
              },
              why_they_conflict: { type: Type.STRING },
              classification: { type: Type.STRING },
              technical_workaround: { type: Type.STRING },
            },
            required: [
              'conflict_id',
              'clause_a',
              'clause_b',
              'why_they_conflict',
              'classification',
              'technical_workaround',
            ],
          },
        },
      },
      required: ['conflicts'],
    };
  } else if (req.stage === 'architect') {
    const selected = req.retrievedSectionIds?.length
      ? req.corpus.filter((s) => req.retrievedSectionIds!.includes(s.id))
      : req.corpus;

    contents =
      `Design a compliant technical architecture and policy controls specification for the product feature. ` +
      `MANDATORY RIGHTS GUARD: You MUST produce at least one control for EVERY verified right in the Rights Registry below, using its exact right_id, exact required_control_type, a deadline_value/deadline_unit equal to or stricter than its deadline (if any), and at least one VERBATIM citation (section_id + exact_quote) from the corpus.\n\n` +
      (req.retryReason ? `REVISION REQUIRED BY RIGHTS GUARD / FIREWALL: ${req.retryReason}\n\n` : '') +
      `Feature: ${req.featureDescription}\n` +
      `Verified Conflicts: ${JSON.stringify(req.conflicts ?? [])}\n` +
      `Verified Mandatory Rights Registry:\n${JSON.stringify(req.rightsRegistry ?? [], null, 2)}\n\n` +
      `Corpus Text:\n${formatCorpusForPrompt(selected)}`;

    responseSchema = {
      type: Type.OBJECT,
      properties: {
        controls: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              control_id: { type: Type.STRING },
              right_id: { type: Type.STRING },
              control_type: { type: Type.STRING },
              description: { type: Type.STRING },
              deadline_value: { type: Type.NUMBER, nullable: true },
              deadline_unit: { type: Type.STRING, nullable: true },
              cites: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    section_id: { type: Type.STRING },
                    exact_quote: { type: Type.STRING },
                  },
                  required: ['section_id', 'exact_quote'],
                },
              },
              linked_components: {
                type: Type.ARRAY,
                items: {
                  type: Type.STRING,
                  enum: [
                    'customer_database',
                    'regional_storage',
                    'transfer_gateway',
                    'research_access',
                    'encryption_service',
                    'audit_logging',
                    'deletion_retention',
                  ],
                },
              },
            },
            required: [
              'control_id',
              'right_id',
              'control_type',
              'description',
              'cites',
            ],
          },
        },
      },
      required: ['controls'],
    };
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema,
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text);
  setCache(cacheKey, parsed);
  return { data: parsed, cached: false };
}
