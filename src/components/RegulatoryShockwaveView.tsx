import { useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileCode2,
  FlaskConical,
  Lock,
  Radar,
  Server,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  buildShockwaveAnalysis,
  CANONICAL_ARCHITECTURE_COMPONENTS,
} from '../engine/architectureGraph';
import type {
  AmendmentSimulationResult,
  ArchitectureComponentId,
  PipelineRunOutput,
  ShockwaveComponentState,
} from '../types/lexforge';

import { AmendmentDiffPanel } from './AmendmentDiffPanel';

interface RegulatoryShockwaveViewProps {
  runOutput: PipelineRunOutput | null;
  amendmentSimulation: AmendmentSimulationResult | null;
  onOpenInjectAmendment: () => void;
}

type ShockwaveFlowNodeData = {
  component: ShockwaveComponentState;
  isSelected: boolean;
  hasSimulation: boolean;
};

function getComponentIcon(id: ArchitectureComponentId) {
  switch (id) {
    case 'customer_database':
      return Database;
    case 'regional_storage':
      return Server;
    case 'transfer_gateway':
      return Radar;
    case 'research_access':
      return FileCode2;
    case 'encryption_service':
      return Lock;
    case 'audit_logging':
      return ShieldAlert;
    case 'deletion_retention':
      return Trash2;
  }
}

function ShockwaveComponentNode({ data }: NodeProps<Node<ShockwaveFlowNodeData>>) {
  const { component, isSelected, hasSimulation } = data;
  const Icon = getComponentIcon(component.componentId);
  const isAffected = component.affected;

  const containerClass = isAffected
    ? 'bg-red-950/60 border-red-500 text-red-50 shadow-[0_0_24px_rgba(239,68,68,0.22)]'
    : 'bg-emerald-950/35 border-emerald-500/70 text-emerald-50 shadow-[0_0_16px_rgba(16,185,129,0.12)]';

  const ringClass = isSelected ? 'ring-2 ring-white/80 ring-offset-2 ring-offset-[#070B14]' : '';

  return (
    <div
      data-testid={`shockwave-node-${component.componentId}`}
      data-status={component.statusLabel}
      className={`w-[225px] rounded-lg border-2 p-3 transition-all cursor-pointer ${containerClass} ${ringClass}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2.5 !h-2.5 !bg-slate-300 !border-[#070B14]"
      />
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`p-1.5 rounded ${
              isAffected ? 'bg-red-500/25 text-red-200' : 'bg-emerald-500/20 text-emerald-200'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold leading-tight truncate">
              {component.label}
            </div>
            <div className="font-mono text-[10px] opacity-80 mt-0.5">
              {isAffected
                ? 'AFFECTED (RED)'
                : hasSimulation
                  ? 'UNAFFECTED (GREEN)'
                  : 'BASELINE (GREEN)'}
            </div>
          </div>
        </div>
        {isAffected ? (
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
        )}
      </div>

      <p className="text-[11px] leading-snug opacity-90 mt-2 line-clamp-2">
        {component.role}
      </p>

      {component.linkedObligationIds.length > 0 && (
        <div className="mt-2 pt-1.5 border-t border-white/10 font-mono text-[10px] truncate opacity-85">
          Obligations: {component.linkedObligationIds.join(', ')}
        </div>
      )}

      <Handle
        type="source"
        position={Position.Right}
        className="!w-2.5 !h-2.5 !bg-slate-300 !border-[#070B14]"
      />
    </div>
  );
}

const NODE_TYPES = {
  shockwaveComponent: ShockwaveComponentNode,
};

export function RegulatoryShockwaveView({
  runOutput,
  amendmentSimulation,
  onOpenInjectAmendment,
}: RegulatoryShockwaveViewProps) {
  const analysis = useMemo(
    () => buildShockwaveAnalysis(runOutput, amendmentSimulation),
    [runOutput, amendmentSimulation]
  );

  const [selectedComponentId, setSelectedComponentId] =
    useState<ArchitectureComponentId | null>(() => analysis.affectedComponentIds[0] || 'transfer_gateway');
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const effectiveSelectedCompId: ArchitectureComponentId =
    selectedComponentId &&
    analysis.components.some((c) => c.componentId === selectedComponentId)
      ? selectedComponentId
      : analysis.affectedComponentIds[0] || 'transfer_gateway';

  const selectedComponent =
    analysis.components.find((c) => c.componentId === effectiveSelectedCompId) ||
    analysis.components[0];

  const selectedEdge = selectedEdgeId
    ? analysis.edges.find((e) => e.id === selectedEdgeId) || null
    : null;

  const flowNodes = useMemo<Node<ShockwaveFlowNodeData>[]>(() => {
    return analysis.components.map((comp) => {
      const canonical = CANONICAL_ARCHITECTURE_COMPONENTS.find(
        (c) => c.id === comp.componentId
      );
      return {
        id: comp.componentId,
        type: 'shockwaveComponent',
        position: canonical?.position ?? { x: 0, y: 0 },
        data: {
          component: comp,
          isSelected: !selectedEdgeId && comp.componentId === effectiveSelectedCompId,
          hasSimulation: analysis.hasSimulation,
        },
      };
    });
  }, [analysis.components, analysis.hasSimulation, effectiveSelectedCompId, selectedEdgeId]);

  const flowEdges = useMemo<Edge[]>(() => {
    return analysis.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: e.label,
      animated: e.affected,
      style: {
        stroke: e.affected ? '#EF4444' : '#10B981',
        strokeWidth: e.affected ? 2.6 : 1.8,
      },
      labelStyle: {
        fill: e.affected ? '#FCA5A5' : '#A7F3D0',
        fontSize: 10,
        fontFamily: 'JetBrains Mono, monospace',
      },
      labelBgStyle: {
        fill: '#080D19',
        fillOpacity: 0.92,
      },
      labelBgPadding: [4, 2] as [number, number],
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: e.affected ? '#EF4444' : '#10B981',
      },
    }));
  }, [analysis.edges]);

  return (
    <div className="space-y-6">
      {/* Status Banner */}
      <div
        className={`rounded-lg border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
          analysis.hasSimulation
            ? 'border-fuchsia-500/45 bg-fuchsia-950/20'
            : 'border-slate-800 bg-[#0D1526]'
        }`}
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {analysis.hasSimulation && (
              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-fuchsia-600/30 border border-fuchsia-400/50 text-fuchsia-100">
                {analysis.simulationLabel}
              </span>
            )}
            <h2 className="text-sm font-semibold text-slate-100">
              {analysis.hasSimulation
                ? `Amendment Blast Radius · ${analysis.targetSectionLabel}`
                : '7-Component Architecture Topology (Baseline Nominal State)'}
            </h2>
          </div>
          <p className="text-xs text-slate-300">
            {analysis.hasSimulation
              ? `${analysis.affectedComponentIds.length} of 7 architecture component(s) are linked by current analysis data to changed obligations (highlighted RED). All ${7 - analysis.affectedComponentIds.length} unlinked component(s) stay GREEN.`
              : 'Inject a hypothetical statutory amendment on the Pipeline & Scenario page to trigger real-time shockwave propagation across the 7 software components.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenInjectAmendment}
          className="px-3.5 py-2 text-xs font-semibold rounded-md bg-fuchsia-600 hover:bg-fuchsia-500 text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          Inject amendment
        </button>
      </div>

      {/* Interactive React Flow Canvas + Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-[#0D1526] border border-slate-800 rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-200">
              Interactive Architecture &amp; Data Flow Diagram
            </span>
            <div className="flex items-center gap-4 font-mono text-[11px]">
              <span className="text-red-400">
                Red = Linked to Changed Obligation ({analysis.affectedComponentIds.length})
              </span>
              <span className="text-emerald-400">
                Green = Unaffected ({7 - analysis.affectedComponentIds.length})
              </span>
            </div>
          </div>

          <div
            data-testid="shockwave-react-flow"
            className="h-[490px] w-full bg-[#070B14]"
          >
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={NODE_TYPES}
              fitView
              minZoom={0.35}
              fitViewOptions={{ padding: 0.22 }}
              nodesDraggable={false}
              nodesConnectable={false}
              onNodeClick={(_, node) => {
                setSelectedEdgeId(null);
                setSelectedComponentId(node.id as ArchitectureComponentId);
              }}
              onEdgeClick={(_, edge) => {
                setSelectedEdgeId(edge.id);
              }}
            >
              <Background color="#1E293B" gap={20} size={1} />
              <Controls showInteractive={false} />
              <MiniMap
                style={{ width: 135, height: 85 }}
                nodeColor={(n) => {
                  const d = n.data as ShockwaveFlowNodeData | undefined;
                  return d?.component?.affected ? '#EF4444' : '#10B981';
                }}
                maskColor="rgba(7, 11, 20, 0.78)"
              />
            </ReactFlow>
          </div>
        </div>

        {/* Selected Node / Flow Explanation Inspector */}
        <div
          data-testid="shockwave-inspector"
          className="bg-[#0D1526] border border-slate-800 rounded-lg p-4 space-y-4"
        >
          {selectedEdge ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Data Flow Inspector
                </span>
                <span
                  className={`font-mono text-[11px] px-2 py-0.5 rounded border ${
                    selectedEdge.affected
                      ? 'border-red-500/50 bg-red-950/30 text-red-300'
                      : 'border-emerald-500/50 bg-emerald-950/20 text-emerald-300'
                  }`}
                >
                  {selectedEdge.affected ? 'AFFECTED FLOW' : 'UNAFFECTED FLOW'}
                </span>
              </div>
              <h3 className="text-sm font-semibold text-slate-100">
                {selectedEdge.label}
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {selectedEdge.explanation}
              </p>
              <button
                type="button"
                onClick={() => setSelectedEdgeId(null)}
                className="text-xs text-blue-400 hover:text-blue-300 underline cursor-pointer"
              >
                Back to Component Inspector
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Component Inspector
                </span>
                <span
                  className={`font-mono text-[11px] px-2 py-0.5 rounded border ${
                    selectedComponent.affected
                      ? 'border-red-500/50 bg-red-950/30 text-red-300'
                      : 'border-emerald-500/50 bg-emerald-950/20 text-emerald-300'
                  }`}
                >
                  {selectedComponent.statusLabel}
                </span>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  {selectedComponent.label}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {selectedComponent.role}
                </p>
              </div>

              <div className="p-3 rounded bg-[#080D19] border border-slate-800 space-y-1.5 text-xs">
                <div className="font-mono text-[11px] text-slate-400">
                  SHOCKWAVE EXPLANATION
                </div>
                <p className="text-slate-200 leading-relaxed">
                  {selectedComponent.explanation}
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="p-2.5 rounded bg-[#080D19] border border-slate-800">
                  <div className="font-mono text-[10px] text-slate-400 mb-1">
                    BEFORE STATE
                  </div>
                  <div className="text-slate-300">{selectedComponent.beforeState}</div>
                </div>
                <div
                  className={`p-2.5 rounded bg-[#080D19] border ${
                    selectedComponent.affected
                      ? 'border-red-500/40'
                      : 'border-emerald-500/30'
                  }`}
                >
                  <div className="font-mono text-[10px] text-slate-400 mb-1">
                    AFTER STATE {analysis.hasSimulation ? '(SIMULATION, NOT ENACTED LAW)' : ''}
                  </div>
                  <div className="text-slate-100">{selectedComponent.afterState}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Before / After Side-by-Side Table across all 7 Components */}
      <div className="bg-[#0D1526] border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Before / After Side-by-Side Component Comparison
            </h3>
            <p className="text-xs text-slate-400">
              Only components linked in analysis data to a changed obligation transition to AFFECTED (red).
            </p>
          </div>
          {analysis.hasSimulation && (
            <span className="font-mono text-[11px] text-fuchsia-300">
              {analysis.simulationLabel}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs border-collapse">
            <thead className="bg-[#080D19] text-slate-400 border-b border-slate-800">
              <tr>
                <th scope="col" className="py-2.5 px-3 font-medium">Software Component</th>
                <th scope="col" className="py-2.5 px-3 font-medium">Shockwave Status</th>
                <th scope="col" className="py-2.5 px-3 font-medium">Before (Baseline Enacted Corpus)</th>
                <th scope="col" className="py-2.5 px-3 font-medium">After (Hypothetical Amendment State)</th>
                <th scope="col" className="py-2.5 px-3 font-medium">Analysis Linkage Explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {analysis.components.map((comp) => (
                <tr
                  key={comp.componentId}
                  tabIndex={0}
                  onClick={() => {
                    setSelectedEdgeId(null);
                    setSelectedComponentId(comp.componentId);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedEdgeId(null);
                      setSelectedComponentId(comp.componentId);
                    }
                  }}
                  className="hover:bg-slate-800/30 cursor-pointer align-top focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-400"
                >
                  <td className="py-3 px-3 font-medium text-slate-100 whitespace-nowrap">
                    {comp.label}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span
                      className={`font-mono text-[11px] px-2 py-0.5 rounded border ${
                        comp.affected
                          ? 'border-red-500/50 bg-red-950/30 text-red-300'
                          : 'border-emerald-500/40 bg-emerald-950/20 text-emerald-300'
                      }`}
                    >
                      {comp.statusLabel}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-slate-300 max-w-xs">{comp.beforeState}</td>
                  <td className="py-3 px-3 text-slate-200 max-w-xs">{comp.afterState}</td>
                  <td className="py-3 px-3 text-slate-300 max-w-sm">{comp.explanation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Suggested Technical Modifications & Regenerated Verification Tests */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0D1526] border border-slate-800 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Suggested Technical Modifications
            </h3>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {analysis.suggestedModifications.length} item(s)
            </span>
          </div>

          {analysis.suggestedModifications.length === 0 ? (
            <div className="p-4 rounded bg-[#080D19] border border-slate-800 text-xs text-slate-400">
              No component modifications required yet. Inject an amendment to generate targeted technical changes for affected components.
            </div>
          ) : (
            <div className="space-y-2.5">
              {analysis.suggestedModifications.map((mod) => (
                <div
                  key={mod.modificationId}
                  className="p-3 rounded bg-[#080D19] border border-red-500/35 space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-red-300">
                      {mod.modificationId} · {mod.componentLabel}
                    </span>
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded border border-red-500/40 text-red-200">
                      {mod.priority}
                    </span>
                  </div>
                  <div className="font-medium text-slate-100">{mod.title}</div>
                  <div className="text-slate-300 leading-relaxed">{mod.rationale}</div>
                  {mod.citedQuote && (
                    <div className="font-mono text-[11px] text-emerald-300 pt-1 border-t border-slate-800">
                      [{mod.citedSectionId}] "{mod.citedQuote}"
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#0D1526] border border-slate-800 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-fuchsia-400" aria-hidden="true" />
              <span>Regenerated Verification Tests</span>
            </h3>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {analysis.regeneratedTests.length} test(s)
            </span>
          </div>

          {analysis.regeneratedTests.length === 0 ? (
            <div className="p-4 rounded bg-[#080D19] border border-slate-800 text-xs text-slate-400">
              Verification tests regenerate automatically for affected software components when an amendment simulation runs.
            </div>
          ) : (
            <div className="space-y-2.5">
              {analysis.regeneratedTests.map((t) => (
                <div
                  key={t.testId}
                  className="p-3 rounded bg-[#080D19] border border-fuchsia-500/35 space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-fuchsia-200">
                      {t.testId}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {t.componentLabel}
                    </span>
                  </div>
                  <div className="font-medium text-slate-100">{t.title}</div>
                  <div className="font-mono text-[11px] text-blue-200">{t.assertion}</div>
                  <div className="text-emerald-300 font-mono text-[11px]">
                    Expected: {t.expectedOutcome}
                  </div>
                  <div className="text-slate-400">{t.regeneratedReason}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Inline Amendment Before/After Diff (including word diff & Rights Guard result) */}
      {amendmentSimulation && (
        <AmendmentDiffPanel simulation={amendmentSimulation} />
      )}
    </div>
  );
}
