import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createDemoCorpusSections,
  createInitialRightsRegistry,
  DEMO_SCENARIO_PROMPT,
} from './data/demoCorpus';
import { computeAmendmentDiff } from './engine/amendmentDiff';
import { buildShockwaveAnalysis } from './engine/architectureGraph';
import { buildLegalDnaGraph } from './engine/legalDnaGraph';
import { normalizeText } from './engine/normalizer';
import {
  createInitialStages,
  runSixStagePipeline,
  type LiveAgentApiError,
} from './engine/pipelineRunner';
import { evaluateRightRegistryEntry } from './engine/rightsGuard';
import {
  loadPersistedAmendments,
  loadPersistedAnalysis,
  loadPersistedCorpus,
  loadPersistedRights,
  savePersistedAmendments,
  savePersistedAnalysis,
  savePersistedCorpus,
  savePersistedRights,
} from './engine/storage';
import type {
  AmendmentSimulationResult,
  BlockedClaim,
  CorpusSection,
  PipelineLogEntry,
  PipelineRunOutput,
  PipelineStageState,
  RightRegistryEntry,
  SavedAmendmentRecord,
} from './types/lexforge';
import { DisclaimerBanner } from './components/DisclaimerBanner';
import { Sidebar, type WorkspaceTab } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { PipelineView } from './components/PipelineView';
import { CorpusView } from './components/CorpusView';
import { RightsRegistryView } from './components/RightsRegistryView';
import { OutputsView } from './components/OutputsView';
import { EvidenceView } from './components/EvidenceView';
import { RegulatoryShockwaveView } from './components/RegulatoryShockwaveView';
import { LegalDnaGraphView } from './components/LegalDnaGraphView';
import { InjectAmendmentModal } from './components/InjectAmendmentModal';

export default function App() {
  const initialAnalysis = useMemo(() => loadPersistedAnalysis(), []);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('pipeline');
  const [mode, setMode] = useState<'demo' | 'live'>(
    () => initialAnalysis?.mode ?? 'demo'
  );
  const [featureDescription, setFeatureDescription] = useState<string>(() =>
    initialAnalysis?.featureDescription
      ? initialAnalysis.featureDescription
      : DEMO_SCENARIO_PROMPT
  );

  const [corpus, setCorpus] = useState<CorpusSection[]>(() => {
    const persisted = loadPersistedCorpus();
    return persisted && persisted.length > 0
      ? persisted
      : createDemoCorpusSections();
  });

  const [rightsRegistry, setRightsRegistry] = useState<RightRegistryEntry[]>(() => {
    const persistedCorpus = loadPersistedCorpus();
    const activeCorpus =
      persistedCorpus && persistedCorpus.length > 0
        ? persistedCorpus
        : createDemoCorpusSections();
    const persistedRights = loadPersistedRights();
    const baseRights =
      persistedRights && persistedRights.length > 0
        ? persistedRights
        : createInitialRightsRegistry();
    return baseRights.map((r) => evaluateRightRegistryEntry(r, activeCorpus));
  });

  const [savedAmendments, setSavedAmendments] = useState<SavedAmendmentRecord[]>(
    () => loadPersistedAmendments()
  );

  const [stages, setStages] = useState<PipelineStageState[]>(() =>
    initialAnalysis?.stages && initialAnalysis.stages.length > 0
      ? initialAnalysis.stages
      : createInitialStages()
  );
  const [logs, setLogs] = useState<PipelineLogEntry[]>(
    () => initialAnalysis?.logs ?? []
  );
  const [counters, setCounters] = useState(
    () => initialAnalysis?.counters ?? { verified: 0, blocked: 0, retries: 0 }
  );
  const [isRunning, setIsRunning] = useState(false);
  const [pipelineError, setPipelineError] = useState<{
    message: string;
    suggestDemoMode?: boolean;
  } | null>(null);
  const [baselineRunOutput, setBaselineRunOutput] =
    useState<PipelineRunOutput | null>(
      () => initialAnalysis?.baselineRunOutput ?? null
    );
  const [lastRunOutput, setLastRunOutput] = useState<PipelineRunOutput | null>(
    () => initialAnalysis?.lastRunOutput ?? null
  );
  const [amendmentSimulation, setAmendmentSimulation] =
    useState<AmendmentSimulationResult | null>(
      () => initialAnalysis?.amendmentSimulation ?? null
    );
  const [blockedClaims, setBlockedClaims] = useState<BlockedClaim[]>(
    () => initialAnalysis?.blockedClaims ?? []
  );
  const [isInjectModalOpen, setIsInjectModalOpen] = useState(false);

  // Persist corpus, rights registry, saved amendments, and analysis results to localStorage (try/catch inside storage.ts)
  useEffect(() => {
    savePersistedCorpus(corpus);
  }, [corpus]);

  useEffect(() => {
    savePersistedRights(rightsRegistry);
  }, [rightsRegistry]);

  useEffect(() => {
    savePersistedAmendments(savedAmendments);
  }, [savedAmendments]);

  useEffect(() => {
    savePersistedAnalysis({
      featureDescription,
      mode,
      baselineRunOutput,
      lastRunOutput,
      amendmentSimulation,
      stages,
      logs,
      blockedClaims,
      counters,
    });
  }, [
    featureDescription,
    mode,
    baselineRunOutput,
    lastRunOutput,
    amendmentSimulation,
    stages,
    logs,
    blockedClaims,
    counters,
  ]);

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
      if (patch.isSimulatedAmendment === false) {
        setSavedAmendments((prev) => prev.filter((a) => a.sectionId !== id));
      }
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

  const handleImportCorpusSections = useCallback(
    (importedSections: CorpusSection[]) => {
      setPipelineError(null);
      setCorpus((prev) => {
        const importedById = new Map(importedSections.map((s) => [s.id, s]));
        const updated = prev.map((existing) => importedById.get(existing.id) || existing);
        const existingIds = new Set(prev.map((s) => s.id));
        const newlyAdded = importedSections.filter((s) => !existingIds.has(s.id));
        const next = [...updated, ...newlyAdded];
        setRightsRegistry((curr) => reevaluateAllRights(next, curr));
        return next;
      });
      const restoredAmendments: SavedAmendmentRecord[] = importedSections
        .filter((s) => s.isSimulatedAmendment && s.hypotheticalText)
        .map((s) => ({
          id: `AMEND-${s.id}`,
          sectionId: s.id,
          sectionLabel: `${s.framework} · ${s.sectionRef}`,
          hypotheticalText: s.hypotheticalText!,
          updatedAt: s.amendmentInjectedAt || new Date().toISOString(),
          label: 'SIMULATION, NOT ENACTED LAW' as const,
        }));
      if (restoredAmendments.length > 0) {
        setSavedAmendments((prev) => {
          const map = new Map(prev.map((a) => [a.sectionId, a]));
          restoredAmendments.forEach((a) => map.set(a.sectionId, a));
          return Array.from(map.values());
        });
      }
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
      setSavedAmendments((prev) => prev.filter((a) => a.sectionId !== id));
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

  const handleRevertSimulatedAmendment = useCallback(
    (sectionId: string) => {
      setCorpus((prev) =>
        prev.map((sec) => {
          if (sec.id !== sectionId) return sec;
          return {
            ...sec,
            hypotheticalText: undefined,
            hypotheticalNormalizedText: undefined,
            amendmentInjectedAt: undefined,
            isSimulatedAmendment: false,
          };
        })
      );

      setSavedAmendments((prev) =>
        prev.filter((a) => a.sectionId !== sectionId)
      );

      setAmendmentSimulation((prevSim) => {
        if (prevSim && prevSim.targetSectionId === sectionId) {
          return null;
        }
        return prevSim;
      });

      if (baselineRunOutput) {
        setLastRunOutput(baselineRunOutput);
        setBlockedClaims(baselineRunOutput.blockedClaims);
        setCounters({
          verified: baselineRunOutput.verifiedClaims.length,
          blocked: baselineRunOutput.blockedClaims.length,
          retries: baselineRunOutput.totalRetries,
        });
      }
    },
    [baselineRunOutput]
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
      setAmendmentSimulation(null);

      try {
        const result = await runSixStagePipeline({
          mode,
          featureDescription,
          corpus,
          rightsRegistry,
          injectFakeCitation,
          simulateRightsFailure,
          useHypotheticalAmendments: false,
          callbacks: {
            onStagesUpdate: (nextStages) => setStages(nextStages),
            onLog: (entry) => setLogs((prev) => [...prev, entry]),
            onCountersUpdate: (nextCounters) => setCounters(nextCounters),
          },
        });
        setBaselineRunOutput(result);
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

  const handleInjectAmendmentAndRerun = useCallback(
    async (sectionId: string, hypotheticalText: string) => {
      const injectedAt = new Date().toISOString();
      // Store hypothetical amendment separately; NEVER overwrite originalText or normalizedText
      const nextCorpus = corpus.map((sec) =>
        sec.id === sectionId
          ? {
              ...sec,
              hypotheticalText,
              hypotheticalNormalizedText: normalizeText(hypotheticalText),
              amendmentInjectedAt: injectedAt,
              isSimulatedAmendment: true,
            }
          : sec
      );
      setCorpus(nextCorpus);

      const targetSec = nextCorpus.find((s) => s.id === sectionId);
      const sectionLabel = targetSec
        ? `${targetSec.framework} · ${targetSec.sectionRef}`
        : sectionId;

      setSavedAmendments((prev) => {
        const others = prev.filter((a) => a.sectionId !== sectionId);
        return [
          ...others,
          {
            id: `AMEND-${sectionId}`,
            sectionId,
            sectionLabel,
            hypotheticalText,
            updatedAt: injectedAt,
            label: 'SIMULATION, NOT ENACTED LAW',
          },
        ];
      });

      setIsRunning(true);
      setPipelineError(null);
      setStages(createInitialStages());
      setLogs([
        {
          id: `AMEND-${Date.now()}`,
          timestamp: injectedAt,
          stage: 'system',
          level: 'warn',
          eventType: 'amendment',
          message: `SIMULATION, NOT ENACTED LAW — Stored hypothetical amendment separately for ${sectionId} (original text preserved unmodified). Re-running pipeline...`,
          detail: hypotheticalText.slice(0, 260),
        },
      ]);
      setBlockedClaims([]);
      setCounters({ verified: 0, blocked: 0, retries: 0 });

      try {
        const readyCorpusCount = nextCorpus.filter(
          (s) => s.status === 'READY' && s.originalText.trim().length > 0
        ).length;

        // Reuse baseline only if it matches current featureDescription and populated corpus count; otherwise compute fresh baseline on unmodified originalText
        let beforeRun =
          baselineRunOutput &&
          !baselineRunOutput.isAmendmentSimulation &&
          baselineRunOutput.featureDescription === featureDescription &&
          baselineRunOutput.retrievedSectionIds.length === readyCorpusCount
            ? baselineRunOutput
            : lastRunOutput &&
                !lastRunOutput.isAmendmentSimulation &&
                lastRunOutput.featureDescription === featureDescription &&
                lastRunOutput.retrievedSectionIds.length === readyCorpusCount
              ? lastRunOutput
              : null;

        if (!beforeRun) {
          beforeRun = await runSixStagePipeline({
            mode,
            featureDescription,
            corpus: nextCorpus,
            rightsRegistry,
            injectFakeCitation: false,
            simulateRightsFailure: false,
            useHypotheticalAmendments: false,
            callbacks: {
              onStagesUpdate: () => {},
              onLog: () => {},
              onCountersUpdate: () => {},
            },
          });
          setBaselineRunOutput(beforeRun);
        }

        const afterRun = await runSixStagePipeline({
          mode,
          featureDescription,
          corpus: nextCorpus,
          rightsRegistry,
          injectFakeCitation: false,
          simulateRightsFailure: false,
          useHypotheticalAmendments: true,
          callbacks: {
            onStagesUpdate: (nextStages) => setStages(nextStages),
            onLog: (entry) => setLogs((prev) => [...prev, entry]),
            onCountersUpdate: (nextCounters) => setCounters(nextCounters),
          },
        });

        const diff = computeAmendmentDiff(
          beforeRun,
          afterRun,
          sectionId,
          targetSec?.originalText || '',
          hypotheticalText
        );
        const simResult: AmendmentSimulationResult = {
          simulationId: `SIM-${Date.now().toString(36).toUpperCase()}`,
          label: 'SIMULATION, NOT ENACTED LAW',
          targetSectionId: sectionId,
          targetSectionLabel: sectionLabel,
          injectedAt,
          beforeRun,
          afterRun,
          diff,
        };

        setAmendmentSimulation(simResult);
        setLastRunOutput(afterRun);
        setBlockedClaims(afterRun.blockedClaims);
      } catch (err) {
        const apiErr = err as LiveAgentApiError;
        setPipelineError({
          message:
            apiErr?.message ||
            'Amendment simulation failed during pipeline execution.',
          suggestDemoMode: Boolean(apiErr?.suggestDemoMode),
        });
      } finally {
        setIsRunning(false);
      }
    },
    [baselineRunOutput, corpus, featureDescription, lastRunOutput, mode, rightsRegistry]
  );

  const readyCount = corpus.filter(
    (s) => s.status === 'READY' && s.originalText.trim().length > 0
  ).length;
  const validRightsCount = rightsRegistry.filter(
    (r) => r.verification.verified
  ).length;

  const shockwavePreview = useMemo(
    () => buildShockwaveAnalysis(lastRunOutput, amendmentSimulation),
    [lastRunOutput, amendmentSimulation]
  );
  const dnaPreview = useMemo(
    () =>
      buildLegalDnaGraph(
        lastRunOutput,
        corpus,
        rightsRegistry,
        amendmentSimulation
      ),
    [lastRunOutput, corpus, rightsRegistry, amendmentSimulation]
  );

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
        shockwaveAffectedCount={shockwavePreview.affectedComponentIds.length}
        dnaNodeCount={dnaPreview.nodes.length}
        hasAmendmentSimulation={Boolean(amendmentSimulation)}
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
          hasAmendmentSimulation={Boolean(amendmentSimulation)}
          onOpenInjectAmendment={() => setIsInjectModalOpen(true)}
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
              amendmentSimulation={amendmentSimulation}
              onRunPipeline={handleRunPipeline}
              onInjectAmendmentAndRerun={handleInjectAmendmentAndRerun}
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
              onImportCorpusSections={handleImportCorpusSections}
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

          {activeTab === 'shockwave' && (
            <RegulatoryShockwaveView
              runOutput={lastRunOutput}
              amendmentSimulation={amendmentSimulation}
              corpus={corpus}
              onGoToPipeline={() => setActiveTab('pipeline')}
              onOpenInjectAmendment={() => setIsInjectModalOpen(true)}
            />
          )}

          {activeTab === 'dna' && (
            <LegalDnaGraphView
              runOutput={lastRunOutput}
              corpus={corpus}
              rightsRegistry={rightsRegistry}
              amendmentSimulation={amendmentSimulation}
              onGoToPipeline={() => setActiveTab('pipeline')}
            />
          )}

          {activeTab === 'evidence' && (
            <EvidenceView
              corpus={corpus}
              verifiedClaims={lastRunOutput?.verifiedClaims ?? []}
              blockedClaims={blockedClaims}
              isAmendmentSimulation={Boolean(lastRunOutput?.isAmendmentSimulation)}
            />
          )}
        </main>
      </div>

      <InjectAmendmentModal
        isOpen={isInjectModalOpen}
        isRunning={isRunning}
        corpus={corpus}
        initialSectionId={amendmentSimulation?.targetSectionId}
        onClose={() => setIsInjectModalOpen(false)}
        onRunSimulation={handleInjectAmendmentAndRerun}
        onRevertAmendment={handleRevertSimulatedAmendment}
        onGoToCorpus={() => setActiveTab('corpus')}
      />
    </div>
  );
}
