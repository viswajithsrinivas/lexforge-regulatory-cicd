import { useCallback, useState } from 'react';
import {
  createDemoCorpusSections,
  createInitialRightsRegistry,
  DEMO_SCENARIO_PROMPT,
} from './data/demoCorpus';
import { normalizeText } from './engine/normalizer';
import {
  createInitialStages,
  runSixStagePipeline,
  type LiveAgentApiError,
} from './engine/pipelineRunner';
import { evaluateRightRegistryEntry } from './engine/rightsGuard';
import type {
  BlockedClaim,
  CorpusSection,
  PipelineLogEntry,
  PipelineRunOutput,
  PipelineStageState,
  RightRegistryEntry,
} from './types/lexforge';
import { DisclaimerBanner } from './components/DisclaimerBanner';
import { Sidebar, type WorkspaceTab } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { PipelineView } from './components/PipelineView';
import { CorpusView } from './components/CorpusView';
import { RightsRegistryView } from './components/RightsRegistryView';
import { OutputsView } from './components/OutputsView';
import { EvidenceView } from './components/EvidenceView';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('pipeline');
  const [mode, setMode] = useState<'demo' | 'live'>('demo');
  const [featureDescription, setFeatureDescription] =
    useState<string>(DEMO_SCENARIO_PROMPT);

  const [corpus, setCorpus] = useState<CorpusSection[]>(() =>
    createDemoCorpusSections()
  );
  const [rightsRegistry, setRightsRegistry] = useState<RightRegistryEntry[]>(() =>
    createInitialRightsRegistry()
  );

  const [stages, setStages] = useState<PipelineStageState[]>(() =>
    createInitialStages()
  );
  const [logs, setLogs] = useState<PipelineLogEntry[]>([]);
  const [counters, setCounters] = useState({
    verified: 0,
    blocked: 0,
    retries: 0,
  });
  const [isRunning, setIsRunning] = useState(false);
  const [pipelineError, setPipelineError] = useState<{
    message: string;
    suggestDemoMode?: boolean;
  } | null>(null);
  const [lastRunOutput, setLastRunOutput] = useState<PipelineRunOutput | null>(
    null
  );
  const [blockedClaims, setBlockedClaims] = useState<BlockedClaim[]>([]);

  const reevaluateAllRights = useCallback(
    (nextCorpus: CorpusSection[], currentRights: RightRegistryEntry[]) => {
      return currentRights.map((r) => evaluateRightRegistryEntry(r, nextCorpus));
    },
    []
  );

  const handleLoadDemoCorpus = useCallback(() => {
    setPipelineError(null);
    const freshDemo = createDemoCorpusSections();
    setCorpus((prev) => {
      const userOnly = prev.filter((s) => s.sourceType === 'user');
      const existingDemoMap = new Map(
        prev.filter((s) => s.sourceType === 'demo').map((s) => [s.id, s])
      );
      const mergedDemo = freshDemo.map((d) => existingDemoMap.get(d.id) || d);
      const next = [...mergedDemo, ...userOnly];
      setRightsRegistry((curr) => reevaluateAllRights(next, curr));
      return next;
    });
  }, [reevaluateAllRights]);

  const handleUpdateSection = useCallback(
    (id: string, patch: Partial<CorpusSection>) => {
      setPipelineError(null);
      setCorpus((prev) => {
        const next = prev.map((sec) =>
          sec.id === id ? { ...sec, ...patch } : sec
        );
        setRightsRegistry((curr) => reevaluateAllRights(next, curr));
        return next;
      });
    },
    [reevaluateAllRights]
  );

  const handleAddUserSections = useCallback(
    (newSections: CorpusSection[]) => {
      setPipelineError(null);
      setCorpus((prev) => {
        const next = [...prev, ...newSections];
        setRightsRegistry((curr) => reevaluateAllRights(next, curr));
        return next;
      });
    },
    [reevaluateAllRights]
  );

  const handleDeleteUserSection = useCallback(
    (id: string) => {
      setCorpus((prev) => {
        const next = prev.filter((s) => s.id !== id);
        setRightsRegistry((curr) => reevaluateAllRights(next, curr));
        return next;
      });
    },
    [reevaluateAllRights]
  );

  const handleAddRight = useCallback(
    (draft: {
      right_id: string;
      label: string;
      source_section_id: string;
      verified_quote: string;
      required_control_type: string;
    }) => {
      const entry: RightRegistryEntry = {
        ...draft,
        deadline: null,
        verification: {
          verified: false,
          section_id: draft.source_section_id,
          exact_quote: draft.verified_quote,
          charStart: null,
          charEnd: null,
          timestamp: new Date().toISOString(),
        },
      };
      const evaluated = evaluateRightRegistryEntry(entry, corpus);
      setRightsRegistry((prev) => [...prev, evaluated]);
    },
    [corpus]
  );

  const handleUpdateRight = useCallback(
    (
      right_id: string,
      patch: Partial<
        Pick<
          RightRegistryEntry,
          'label' | 'source_section_id' | 'verified_quote' | 'required_control_type'
        >
      >
    ) => {
      setRightsRegistry((prev) =>
        prev.map((r) => {
          if (r.right_id !== right_id) return r;
          return evaluateRightRegistryEntry({ ...r, ...patch }, corpus);
        })
      );
    },
    [corpus]
  );

  const handleDeleteRight = useCallback((right_id: string) => {
    setRightsRegistry((prev) => prev.filter((r) => r.right_id !== right_id));
  }, []);

  const handleApplySimulatedAmendment = useCallback(
    (sectionId: string, amendmentClause: string) => {
      setCorpus((prev) => {
        const next = prev.map((sec) => {
          if (sec.id !== sectionId) return sec;
          const baseOriginal = sec.amendedFromOriginal ?? sec.originalText;
          const updatedOriginal = `${baseOriginal}\n\n[SIMULATED AMENDMENT] ${amendmentClause}`;
          return {
            ...sec,
            amendedFromOriginal: baseOriginal,
            originalText: updatedOriginal,
            normalizedText: normalizeText(updatedOriginal),
            isSimulatedAmendment: true,
            status: 'READY' as const,
          };
        });
        setRightsRegistry((curr) => reevaluateAllRights(next, curr));
        return next;
      });

      setLogs((prev) => [
        ...prev,
        {
          id: `AMEND-${Date.now()}`,
          timestamp: new Date().toISOString(),
          stage: 'system',
          level: 'warn',
          eventType: 'amendment',
          message: `Applied SIMULATED AMENDMENT to section ${sectionId}. Re-run pipeline to re-evaluate conflicts.`,
          detail: amendmentClause,
        },
      ]);
    },
    [reevaluateAllRights]
  );

  const handleRevertSimulatedAmendment = useCallback(
    (sectionId: string) => {
      setCorpus((prev) => {
        const next = prev.map((sec) => {
          if (sec.id !== sectionId || sec.amendedFromOriginal === undefined) {
            return sec;
          }
          return {
            ...sec,
            originalText: sec.amendedFromOriginal,
            normalizedText: normalizeText(sec.amendedFromOriginal),
            amendedFromOriginal: undefined,
            isSimulatedAmendment: false,
          };
        });
        setRightsRegistry((curr) => reevaluateAllRights(next, curr));
        return next;
      });
    },
    [reevaluateAllRights]
  );

  const handleRunPipeline = useCallback(
    async ({
      injectFakeCitation,
      simulateRightsFailure,
    }: {
      injectFakeCitation: boolean;
      simulateRightsFailure: boolean;
    }) => {
      setIsRunning(true);
      setPipelineError(null);
      setStages(createInitialStages());
      setLogs([]);
      setBlockedClaims([]);
      setCounters({ verified: 0, blocked: 0, retries: 0 });

      try {
        const result = await runSixStagePipeline({
          mode,
          featureDescription,
          corpus,
          rightsRegistry,
          injectFakeCitation,
          simulateRightsFailure,
          callbacks: {
            onStagesUpdate: (nextStages) => setStages(nextStages),
            onLog: (entry) => setLogs((prev) => [...prev, entry]),
            onCountersUpdate: (nextCounters) => setCounters(nextCounters),
          },
        });
        setLastRunOutput(result);
        setBlockedClaims(result.blockedClaims);
      } catch (err) {
        const apiErr = err as LiveAgentApiError;
        setPipelineError({
          message:
            apiErr?.message ||
            'Pipeline execution halted due to an unexpected error.',
          suggestDemoMode: Boolean(apiErr?.suggestDemoMode),
        });
      } finally {
        setIsRunning(false);
      }
    },
    [corpus, featureDescription, mode, rightsRegistry]
  );

  const readyCount = corpus.filter(
    (s) => s.status === 'READY' && s.originalText.trim().length > 0
  ).length;
  const validRightsCount = rightsRegistry.filter(
    (r) => r.verification.verified
  ).length;

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 pt-9 flex flex-col lg:flex-row">
      <DisclaimerBanner />

      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        readyCount={readyCount}
        totalCount={corpus.length}
        validRightsCount={validRightsCount}
        totalRightsCount={rightsRegistry.length}
        blockedCount={counters.blocked}
        conflictCount={lastRunOutput?.conflicts.length ?? 0}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeTab={activeTab}
          mode={mode}
          onModeChange={(nextMode) => {
            setMode(nextMode);
            setPipelineError(null);
          }}
          verifiedCount={counters.verified}
          blockedCount={counters.blocked}
          retriesCount={counters.retries}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'pipeline' && (
            <PipelineView
              mode={mode}
              onModeChange={(nextMode) => {
                setMode(nextMode);
                setPipelineError(null);
              }}
              featureDescription={featureDescription}
              onFeatureDescriptionChange={setFeatureDescription}
              corpus={corpus}
              rightsRegistry={rightsRegistry}
              stages={stages}
              logs={logs}
              blockedClaims={blockedClaims}
              isRunning={isRunning}
              pipelineError={pipelineError}
              lastRunOutput={lastRunOutput}
              onRunPipeline={handleRunPipeline}
              onApplySimulatedAmendment={handleApplySimulatedAmendment}
              onRevertSimulatedAmendment={handleRevertSimulatedAmendment}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'corpus' && (
            <CorpusView
              corpus={corpus}
              onLoadDemoCorpus={handleLoadDemoCorpus}
              onUpdateSection={handleUpdateSection}
              onAddUserSections={handleAddUserSections}
              onDeleteUserSection={handleDeleteUserSection}
            />
          )}

          {activeTab === 'rights' && (
            <RightsRegistryView
              rights={rightsRegistry}
              corpus={corpus}
              onAddRight={handleAddRight}
              onUpdateRight={handleUpdateRight}
              onDeleteRight={handleDeleteRight}
            />
          )}

          {activeTab === 'outputs' && (
            <OutputsView
              runOutput={lastRunOutput}
              corpus={corpus}
              onGoToPipeline={() => setActiveTab('pipeline')}
            />
          )}

          {activeTab === 'evidence' && (
            <EvidenceView
              corpus={corpus}
              verifiedClaims={lastRunOutput?.verifiedClaims ?? []}
              blockedClaims={blockedClaims}
            />
          )}
        </main>
      </div>
    </div>
  );
}
