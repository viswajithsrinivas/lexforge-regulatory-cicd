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
  BookText,
  FlaskConical,
  Scale,
  Server,
  ShieldCheck,
  Workflow,
  X,
} from 'lucide-react';
import {
  buildLegalDnaGraph,
  findConnectedLineageChain,
} from '../engine/legalDnaGraph';
import type {
  AmendmentSimulationResult,
  CorpusSection,
  LegalDnaNodeData,
  LegalDnaNodeType,
  PipelineRunOutput,
  RightRegistryEntry,
} from '../types/lexforge';

interface LegalDnaGraphViewProps {
  runOutput: PipelineRunOutput | null;
  corpus: CorpusSection[];
  rightsRegistry: RightRegistryEntry[];
  amendmentSimulation: AmendmentSimulationResult | null;
  onGoToPipeline: () => void;
}

type DnaFlowNodePayload = {
  dna: LegalDnaNodeData;
  isSelected: boolean;
  inSelectedChain: boolean;
  hasSelection: boolean;
};

const TIER_ORDER: LegalDnaNodeType[] = [
  'provision',
  'obligation',
  'business_process',
  'software_component',
  'technical_control',
  'verification_test',
];

const TIER_META: Record<
  LegalDnaNodeType,
  {
    label: string;
    icon: typeof BookText;
    cardStyle: string;
    headerStyle: string;
    minimapColor: string;
  }
> = {
  provision: {
    label: 'Provision',
    icon: BookText,
    cardStyle:
      'rounded-t-xl rounded-b-sm border-2 border-blue-500/80 bg-[#0A162E] text-blue-50',
    headerStyle: 'bg-blue-600/20 border-b border-blue-500/40 text-blue-200',
    minimapColor: '#3B82F6',
  },
  obligation: {
    label: 'Obligation',
    icon: Scale,
    cardStyle:
      'rounded-xl border-2 border-violet-500/80 bg-[#140F2B] text-violet-50',
    headerStyle: 'bg-violet-600/20 border-b border-violet-500/40 text-violet-200',
    minimapColor: '#8B5CF6',
  },
  business_process: {
    label: 'Business Process',
    icon: Workflow,
    cardStyle:
      'rounded-md border-2 border-dashed border-cyan-500/80 bg-[#081C26] text-cyan-50',
    headerStyle: 'bg-cyan-600/20 border-b border-cyan-500/40 text-cyan-200',
    minimapColor: '#06B6D4',
  },
  software_component: {
    label: 'Software Component',
    icon: Server,
    cardStyle:
      'rounded-sm border-2 border-sky-400/80 bg-[#0B1A2C] text-sky-50',
    headerStyle: 'bg-sky-500/20 border-b border-sky-400/40 text-sky-200',
    minimapColor: '#38BDF8',
  },
  technical_control: {
    label: 'Technical Control',
    icon: ShieldCheck,
    cardStyle:
      'rounded-lg border-2 border-emerald-500/80 bg-[#081F1A] text-emerald-50',
    headerStyle: 'bg-emerald-600/20 border-b border-emerald-500/40 text-emerald-200',
    minimapColor: '#10B981',
  },
  verification_test: {
    label: 'Verification Test',
    icon: FlaskConical,
    cardStyle:
      'rounded-md border-2 border-fuchsia-500/80 bg-[#1B0D24] text-fuchsia-50 font-mono',
    headerStyle: 'bg-fuchsia-600/20 border-b border-fuchsia-500/40 text-fuchsia-200',
    minimapColor: '#D946EF',
  },
};

function DnaCustomNode({ data }: NodeProps<Node<DnaFlowNodePayload>>) {
  const { dna, isSelected, inSelectedChain, hasSelection } = data;
  const meta = TIER_META[dna.nodeType];
  const Icon = meta.icon;
  const dimmed = hasSelection && !inSelectedChain;

  return (
    <div
      data-testid={`dna-node-${dna.id}`}
      data-node-type={dna.nodeType}
      className={`w-[235px] overflow-hidden shadow-lg transition-all cursor-pointer ${
        meta.cardStyle
      } ${
        isSelected
          ? 'ring-2 ring-white ring-offset-2 ring-offset-[#070B14]'
          : inSelectedChain && hasSelection
            ? 'ring-2 ring-amber-400/90'
            : ''
      } ${dimmed ? 'opacity-25' : 'opacity-100'}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2 !h-2 !bg-slate-300 !border-[#070B14]"
      />
      <div
        className={`px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider ${meta.headerStyle}`}
      >
        <span className="flex items-center gap-1.5 truncate">
          <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{meta.label}</span>
        </span>
        {dna.isAffectedByAmendment && (
          <span className="px-1 py-0.5 rounded bg-red-600/40 text-red-100 text-[9px] shrink-0">
            DELTA
          </span>
        )}
      </div>

      <div className="p-2.5 space-y-1">
        <div className="text-xs font-semibold leading-snug truncate">
          {dna.title}
        </div>
        <div className="text-[11px] opacity-75 truncate">{dna.subtitle}</div>
        <p className="text-[11px] opacity-90 leading-snug line-clamp-2 pt-0.5">
          {dna.summary}
        </p>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!w-2 !h-2 !bg-slate-300 !border-[#070B14]"
      />
    </div>
  );
}

const DNA_NODE_TYPES = {
  dnaNode: DnaCustomNode,
};

export function LegalDnaGraphView({
  runOutput,
  corpus,
  rightsRegistry,
  amendmentSimulation,
  onGoToPipeline,
}: LegalDnaGraphViewProps) {
  const graphData = useMemo(
    () => buildLegalDnaGraph(runOutput, corpus, rightsRegistry, amendmentSimulation),
    [runOutput, corpus, rightsRegistry, amendmentSimulation]
  );

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const validSelectedId =
    selectedNodeId && graphData.nodes.some((n) => n.id === selectedNodeId)
      ? selectedNodeId
      : null;

  const lineage = useMemo(
    () => findConnectedLineageChain(graphData.nodes, graphData.edges, validSelectedId),
    [graphData.nodes, graphData.edges, validSelectedId]
  );

  const selectedNode = validSelectedId
    ? graphData.nodes.find((n) => n.id === validSelectedId) || null
    : null;

  const flowNodes = useMemo<Node<DnaFlowNodePayload>[]>(() => {
    const grouped = new Map<LegalDnaNodeType, LegalDnaNodeData[]>();
    for (const t of TIER_ORDER) grouped.set(t, []);
    for (const n of graphData.nodes) {
      grouped.get(n.nodeType)?.push(n);
    }

    const result: Node<DnaFlowNodePayload>[] = [];
    const hasSelection = validSelectedId !== null;

    TIER_ORDER.forEach((tierType, colIdx) => {
      const items = grouped.get(tierType) || [];
      items.forEach((dna, rowIdx) => {
        result.push({
          id: dna.id,
          type: 'dnaNode',
          position: {
            x: colIdx * 345 + 40,
            y: rowIdx * 155 + 30,
          },
          data: {
            dna,
            isSelected: dna.id === validSelectedId,
            inSelectedChain: lineage.nodeIds.has(dna.id),
            hasSelection,
          },
        });
      });
    });

    return result;
  }, [graphData.nodes, lineage.nodeIds, validSelectedId]);

  const flowEdges = useMemo<Edge[]>(() => {
    const hasSelection = validSelectedId !== null;
    return graphData.edges.map((e) => {
      const inChain = lineage.edgeIds.has(e.id);
      const dimmed = hasSelection && !inChain;
      const stroke = inChain
        ? '#FBBF24'
        : e.isAffectedByAmendment
          ? '#EF4444'
          : '#60A5FA';

      return {
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.relation,
        animated: inChain,
        style: {
          stroke,
          strokeWidth: inChain ? 2.6 : 1.5,
          opacity: dimmed ? 0.16 : 0.92,
        },
        labelStyle: {
          fill: inChain ? '#FDE68A' : '#CBD5E1',
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
          opacity: dimmed ? 0.2 : 1,
        },
        labelBgStyle: {
          fill: '#080D19',
          fillOpacity: dimmed ? 0.25 : 0.9,
        },
        labelBgPadding: [4, 2] as [number, number],
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: stroke,
        },
      };
    });
  }, [graphData.edges, lineage.edgeIds, validSelectedId]);

  // Chain nodes ordered left-to-right by tier for the inspector summary
  const orderedChainNodes = useMemo(() => {
    if (!validSelectedId) return [];
    return TIER_ORDER.flatMap((tier) =>
      graphData.nodes.filter(
        (n) => n.nodeType === tier && lineage.nodeIds.has(n.id)
      )
    );
  }, [graphData.nodes, lineage.nodeIds, validSelectedId]);

  if (!runOutput) {
    return (
      <div className="bg-[#0D1526] border border-slate-800 rounded-lg p-8 text-center space-y-3">
        <p className="text-sm font-medium text-slate-200">
          Legal DNA Graph awaits current analysis data.
        </p>
        <p className="text-xs text-slate-400 max-w-lg mx-auto">
          Run the 6-stage pipeline first. The graph builds dynamically from your verified provisions, obligations, business processes, software components, technical controls, and verification tests.
        </p>
        <button
          type="button"
          onClick={onGoToPipeline}
          className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
        >
          Go to Pipeline &amp; Scenario
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Legend */}
      <div className="bg-[#0D1526] border border-slate-800 rounded-lg p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-slate-300">{graphData.runId}</span>
              {graphData.isAmendmentSimulation && (
                <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-fuchsia-600/30 border border-fuchsia-400/50 text-fuchsia-100">
                  SIMULATION, NOT ENACTED LAW
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Click any node to inspect its details and verified quote, and highlight the complete upstream/downstream evidence-to-implementation chain.
            </p>
          </div>
          {validSelectedId && (
            <button
              type="button"
              onClick={() => setSelectedNodeId(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Chain Highlight</span>
            </button>
          )}
        </div>

        {/* 6 Visual Node Types Legend */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800 text-[11px]">
          {TIER_ORDER.map((tier, idx) => {
            const meta = TIER_META[tier];
            const Icon = meta.icon;
            const edgeLabel =
              idx === 0
                ? 'establishes'
                : idx === 1
                  ? 'applies to'
                  : idx === 2
                    ? 'uses'
                    : idx === 3
                      ? 'requires'
                      : idx === 4
                        ? 'is checked by'
                        : null;
            return (
              <div key={tier} className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 font-mono px-2 py-0.5 rounded border border-slate-700 bg-[#080D19] text-slate-200">
                  <Icon className="w-3 h-3" style={{ color: meta.minimapColor }} aria-hidden="true" />
                  <span>{meta.label}</span>
                </span>
                {edgeLabel && (
                  <span className="font-mono text-slate-500">→ {edgeLabel} →</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Interactive Canvas + Node & Chain Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
        <div
          data-testid="dna-react-flow"
          className="xl:col-span-3 h-[560px] bg-[#070B14] border border-slate-800 rounded-lg overflow-hidden"
        >
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={DNA_NODE_TYPES}
            fitView
            minZoom={0.22}
            fitViewOptions={{ padding: 0.16 }}
            nodesDraggable={false}
            nodesConnectable={false}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            onPaneClick={() => setSelectedNodeId(null)}
          >
            <Background color="#1E293B" gap={22} size={1} />
            <Controls showInteractive={false} />
            <MiniMap
              style={{ width: 135, height: 85 }}
              nodeColor={(n) => {
                const payload = n.data as DnaFlowNodePayload | undefined;
                return payload
                  ? TIER_META[payload.dna.nodeType].minimapColor
                  : '#64748B';
              }}
              maskColor="rgba(7, 11, 20, 0.78)"
            />
          </ReactFlow>
        </div>

        {/* Node & Lineage Chain Inspector */}
        <div
          data-testid="dna-node-inspector"
          className="bg-[#0D1526] border border-slate-800 rounded-lg p-4 space-y-4 max-h-[540px] overflow-y-auto"
        >
          {!selectedNode ? (
            <div className="space-y-3 text-xs">
              <div className="font-semibold text-slate-200">
                Node &amp; Lineage Inspector
              </div>
              <p className="text-slate-400 leading-relaxed">
                Select any Provision, Obligation, Business Process, Software Component, Technical Control, or Verification Test node in the graph to highlight its full evidence-to-implementation chain and inspect verified statutory quotes.
              </p>
              <div className="p-3 rounded bg-[#080D19] border border-slate-800 space-y-1 font-mono text-[11px] text-slate-300">
                <div>Total Nodes: {graphData.nodes.length}</div>
                <div>Total Edges: {graphData.edges.length}</div>
                <div>Verified Claims: {runOutput.verifiedClaims.length}</div>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase px-2 py-0.5 rounded border border-slate-700 bg-[#080D19] text-slate-200">
                  {TIER_META[selectedNode.nodeType].label}
                </span>
                <span className="font-mono text-[11px] text-amber-300">
                  {orderedChainNodes.length} node(s) in chain
                </span>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  {selectedNode.title}
                </h3>
                <div className="text-slate-400">{selectedNode.subtitle}</div>
              </div>

              <p className="text-slate-200 leading-relaxed">{selectedNode.summary}</p>

              {selectedNode.exactQuote && (
                <div className="p-2.5 rounded bg-[#080D19] border border-emerald-500/35 space-y-1">
                  <div className="font-mono text-[10px] text-emerald-300">
                    VERIFIED STATUTORY QUOTE ({selectedNode.sectionId}
                    {selectedNode.charStart !== null && selectedNode.charStart !== undefined
                      ? ` · chars ${selectedNode.charStart}–${selectedNode.charEnd}`
                      : ''}
                    )
                  </div>
                  <div className="font-mono text-[11px] text-emerald-100 leading-relaxed">
                    "{selectedNode.exactQuote}"
                  </div>
                </div>
              )}

              <div className="space-y-1 pt-2 border-t border-slate-800">
                {selectedNode.metadata.map((m) => (
                  <div key={m.label} className="flex justify-between gap-2 text-[11px]">
                    <span className="text-slate-400">{m.label}:</span>
                    <span className="font-mono text-slate-200 text-right">{m.value}</span>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-amber-300">
                  Highlighted Evidence-to-Implementation Chain
                </div>
                <div className="space-y-1">
                  {orderedChainNodes.map((cn) => (
                    <button
                      key={cn.id}
                      type="button"
                      aria-current={cn.id === selectedNode.id ? 'true' : undefined}
                      onClick={() => setSelectedNodeId(cn.id)}
                      className={`w-full text-left px-2 py-1.5 rounded border text-[11px] cursor-pointer transition-colors ${
                        cn.id === selectedNode.id
                          ? 'border-amber-400/70 bg-amber-500/15 text-amber-100'
                          : 'border-slate-800 bg-[#080D19] hover:border-slate-600 text-slate-300'
                      }`}
                    >
                      <span className="font-mono text-[10px] text-slate-400 mr-1.5">
                        [{TIER_META[cn.nodeType].label}]
                      </span>
                      <span className="font-medium">{cn.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
