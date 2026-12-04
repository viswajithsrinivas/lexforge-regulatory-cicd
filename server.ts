import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  executeGeminiAgentStage,
  type AgentStageName,
  type RunAgentStageRequest,
} from './server/geminiAgents.ts';

const PORT = 3000;
const ALLOWED_STAGES = new Set<AgentStageName>([
  'feature_analyst',
  'retriever',
  'obligation_mapper',
  'conflict_detector',
  'architect',
]);

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(
        process.env.GEMINI_API_KEY &&
          process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
    });
  });

  app.post('/api/agents/run-stage', async (req, res) => {
    try {
      const body = req.body as Partial<RunAgentStageRequest>;
      if (!body || typeof body !== 'object') {
        res.status(400).json({
          error: 'Invalid JSON request body.',
          code: 'BAD_REQUEST',
          suggestDemoMode: true,
        });
        return;
      }

      if (!body.stage || !ALLOWED_STAGES.has(body.stage)) {
        res.status(400).json({
          error: `Unsupported agent stage "${String(body.stage)}".`,
          code: 'INVALID_STAGE',
          suggestDemoMode: false,
        });
        return;
      }

      if (
        typeof body.featureDescription !== 'string' ||
        body.featureDescription.trim().length < 5
      ) {
        res.status(400).json({
          error: 'A proposed product feature description is required.',
          code: 'MISSING_FEATURE_DESCRIPTION',
          suggestDemoMode: false,
        });
        return;
      }

      if (!Array.isArray(body.corpus) || body.corpus.length === 0) {
        res.status(400).json({
          error:
            'At least one populated corpus section with official text is required.',
          code: 'EMPTY_CORPUS',
          suggestDemoMode: false,
        });
        return;
      }

      const validCorpus = body.corpus.filter(
        (s) =>
          s &&
          typeof s.id === 'string' &&
          typeof s.originalText === 'string' &&
          s.originalText.trim().length > 0
      );

      if (validCorpus.length === 0) {
        res.status(400).json({
          error:
            'All provided corpus sections are empty (NEEDS OFFICIAL TEXT). Paste official statute text first.',
          code: 'MISSING_OFFICIAL_TEXT',
          suggestDemoMode: false,
        });
        return;
      }

      const result = await executeGeminiAgentStage({
        stage: body.stage,
        featureDescription: body.featureDescription.trim(),
        corpus: validCorpus,
        featureAnalysis: body.featureAnalysis,
        retrievedSectionIds: Array.isArray(body.retrievedSectionIds)
          ? body.retrievedSectionIds
          : undefined,
        obligations: body.obligations,
        conflicts: body.conflicts,
        rightsRegistry: Array.isArray(body.rightsRegistry)
          ? body.rightsRegistry
          : undefined,
        retryReason:
          typeof body.retryReason === 'string' ? body.retryReason : undefined,
      });

      res.json(result);
    } catch (err: unknown) {
      const errorObj = err as {
        status?: number;
        statusCode?: number;
        code?: string;
        message?: string;
      };
      const rawMessage = errorObj?.message || 'Unknown Gemini API failure.';
      const status = errorObj?.status || errorObj?.statusCode || 500;

      const isRateLimit =
        status === 429 ||
        rawMessage.includes('429') ||
        rawMessage.includes('RESOURCE_EXHAUSTED') ||
        rawMessage.toLowerCase().includes('quota');

      const isKeyError =
        errorObj?.code === 'MISSING_API_KEY' ||
        status === 401 ||
        status === 403 ||
        rawMessage.includes('API_KEY_INVALID') ||
        rawMessage.includes('PERMISSION_DENIED');

      if (isRateLimit) {
        res.status(429).json({
          error:
            'Gemini API rate limit or quota reached (429 RESOURCE_EXHAUSTED). Wait briefly or switch to Demo Mode to run deterministically without API calls.',
          code: 'RATE_LIMIT',
          suggestDemoMode: true,
        });
        return;
      }

      if (isKeyError) {
        res.status(403).json({
          error:
            'Gemini API key missing or unauthorized on server. Configure GEMINI_API_KEY in Settings > Secrets, or switch to Demo Mode.',
          code: 'API_KEY_ERROR',
          suggestDemoMode: true,
        });
        return;
      }

      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: `Gemini agent error: ${rawMessage}`,
        code: errorObj?.code || 'AGENT_ERROR',
        suggestDemoMode: true,
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LexForge server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp();
