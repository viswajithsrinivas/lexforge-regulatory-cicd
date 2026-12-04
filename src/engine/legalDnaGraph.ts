import type {
  AmendmentSimulationResult,
  ArchitectureComponentId,
  CorpusSection,
  LegalDnaEdgeData,
  LegalDnaGraphData,
  LegalDnaNodeData,
  PipelineRunOutput,
  RightRegistryEntry,
} from '../types/lexforge';
import {
  CANONICAL_ARCHITECTURE_COMPONENTS,
  deriveControlLinkages,
  deriveObligationLinkages,
} from './architectureGraph';

function slugifyProcessId(label: string): string {
  return (
    'proc-' +
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
  );
}

/**
 * Dynamically builds the 6-tier Legal DNA Graph strictly from the CURRENT analysis data
 * (`runOutput`, `corpus`, `rightsRegistry`, and optional `amendmentSim`).
 *
 * Directed edge contract:
 *  - provision -> establishes -> obligation
 *  - obligation -> applies to -> business_process
 *  - business_process -> uses -> software_component
 *  - software_component -> requires -> technical_control
 *  - technical_control -> is checked by -> verification_test
 */
export function buildLegalDnaGraph(
  runOutput: PipelineRunOutput | null,
  corpus: CorpusSection[],
  rightsRegistry: RightRegistryEntry[],
  amendmentSim: AmendmentSimulationResult | null = null
): LegalDnaGraphData {
  if (!runOutput) {
    return {
      runId: 'NONE',
      isAmendmentSimulation: false,
      nodes: [],
      edges: [],
    };
  }

  const nodesMap = new Map<string, LegalDnaNodeData>();
  const edgesMap = new Map<string, LegalDnaEdgeData>();

  const amendedSet = new Set(runOutput.amendedSectionIds || []);
  const changedObIds = new Set(
    amendmentSim?.diff.changedObligations.map((c) => c.obligation_id) || []
  );

  const addNode = (node: LegalDnaNodeData) => {
    if (!nodesMap.has(node.id)) {
      nodesMap.set(node.id, node);
    }
  };

  const addEdge = (edge: LegalDnaEdgeData) => {
    const key = `${edge.source}__${edge.relation}__${edge.target}`;
    if (!edgesMap.has(key)) {
      edgesMap.set(key, { ...edge, id: key });
    }
  };

  // Track which components each business process uses so edges stay accurate to run data
  const processToComponents = new Map<string, Set<ArchitectureComponentId>>();

  // 1. Provisions + Obligations + Business Processes + Software Components
  const citedSectionIds = new Set<string>();
  runOutput.obligations.forEach((ob) => citedSectionIds.add(ob.section_id));
  runOutput.architectureControls.forEach((ctrl) =>
    ctrl.verifiedCitations.forEach((c) => citedSectionIds.add(c.section_id))
  );

  for (const secId of citedSectionIds) {
    const sec = corpus.find((s) => s.id === secId);
    if (!sec) continue;
    const isSecAmended = amendedSet.has(sec.id) || Boolean(sec.isSimulatedAmendment && runOutput.isAmendmentSimulation);
    const activeText =
      isSecAmended && sec.hypotheticalText ? sec.hypotheticalText : sec.originalText;

    addNode({
      id: `prov-${sec.id}`,
      nodeType: 'provision',
      title: `${sec.framework} · ${sec.sectionRef}`,
      subtitle: sec.jurisdiction,
      summary: sec.title,
      badge: isSecAmended ? 'SIMULATION, NOT ENACTED LAW' : sec.sourceType === 'demo' ? 'DEMO CORPUS' : 'USER CORPUS',
      sectionId: sec.id,
      exactQuote: activeText.slice(0, 220) + (activeText.length > 220 ? '...' : ''),
      isSimulated: isSecAmended,
      isAffectedByAmendment: isSecAmended,
      metadata: [
        { label: 'Section ID', value: sec.id },
        { label: 'Instrument', value: sec.instrument },
        { label: 'Effective Date', value: sec.effectiveDate },
        { label: 'Source', value: sec.sourceType === 'demo' ? 'Demo Corpus' : 'User Corpus' },
      ],
    });
  }

  const usedComponentIds = new Set<ArchitectureComponentId>();

  for (const ob of runOutput.obligations) {
    const obNodeId = `ob-${ob.obligation_id}`;
    const isAffected =
      changedObIds.has(ob.obligation_id) || amendedSet.has(ob.section_id);

    addNode({
      id: obNodeId,
      nodeType: 'obligation',
      title: ob.obligation_id,
      subtitle: `${ob.framework} (${ob.jurisdiction})`,
      summary: ob.summary,
      badge: isAffected ? 'AMENDED OBLIGATION' : 'VERIFIED OBLIGATION',
      sectionId: ob.section_id,
      exactQuote: ob.exact_quote,
      charStart: ob.verification.charStart,
      charEnd: ob.verification.charEnd,
      isSimulated: Boolean(runOutput.isAmendmentSimulation),
      isAffectedByAmendment: isAffected,
      metadata: [
        { label: 'Section ID', value: ob.section_id },
        {
          label: 'Verified Offset',
          value:
            ob.verification.charStart !== null
              ? `chars ${ob.verification.charStart}–${ob.verification.charEnd}`
              : 'Unverified',
        },
        { label: 'Jurisdiction', value: ob.jurisdiction },
      ],
    });

    const provId = `prov-${ob.section_id}`;
    if (nodesMap.has(provId)) {
      addEdge({
        source: provId,
        target: obNodeId,
        relation: 'establishes',
        id: '',
        isSimulated: isAffected,
        isAffectedByAmendment: isAffected,
      });
    }

    const linkage = deriveObligationLinkages(ob);
    for (const procLabel of linkage.processes) {
      const procId = slugifyProcessId(procLabel);
      addNode({
        id: procId,
        nodeType: 'business_process',
        title: procLabel,
        subtitle: 'Product Data Flow',
        summary:
          runOutput.featureAnalysis?.transfer_flows[0] ||
          `Operational process governed by ${ob.framework} obligations.`,
        badge: 'BUSINESS PROCESS',
        isSimulated: Boolean(runOutput.isAmendmentSimulation),
        isAffectedByAmendment: isAffected,
        metadata: [
          {
            label: 'Feature Context',
            value:
              runOutput.featureAnalysis?.processing_operations[0] ||
              'Cross-jurisdictional processing',
          },
          {
            label: 'Jurisdictions',
            value:
              runOutput.featureAnalysis?.jurisdictions_involved.join(', ') ||
              ob.jurisdiction,
          },
        ],
      });

      // If process node already existed, elevate affected status if this obligation is affected
      if (isAffected) {
        const existing = nodesMap.get(procId)!;
        existing.isAffectedByAmendment = true;
      }

      addEdge({
        id: '',
        source: obNodeId,
        target: procId,
        relation: 'applies to',
        isSimulated: isAffected,
        isAffectedByAmendment: isAffected,
      });

      if (!processToComponents.has(procId)) {
        processToComponents.set(procId, new Set());
      }
      for (const compId of linkage.components) {
        processToComponents.get(procId)!.add(compId);
        usedComponentIds.add(compId);
      }
    }
  }

  // Ensure components from architectureControls are also represented if present
  for (const ctrl of runOutput.architectureControls) {
    for (const compId of deriveControlLinkages(ctrl)) {
      usedComponentIds.add(compId);
    }
  }

  // Add Software Component nodes & Process -> uses -> Software Component edges
  for (const compId of usedComponentIds) {
    const meta = CANONICAL_ARCHITECTURE_COMPONENTS.find((c) => c.id === compId);
    if (!meta) continue;
    const compNodeId = `comp-${compId}`;
    const isCompAffected = Boolean(
      amendmentSim &&
        changedObIds.size > 0 &&
        runOutput.obligations.some(
          (o) =>
            (changedObIds.has(o.obligation_id) || amendedSet.has(o.section_id)) &&
            deriveObligationLinkages(o).components.includes(compId)
        )
    );

    addNode({
      id: compNodeId,
      nodeType: 'software_component',
      title: meta.label,
      subtitle: 'Architecture Tier',
      summary: meta.role,
      badge: isCompAffected ? 'SHOCKWAVE AFFECTED' : 'SOFTWARE COMPONENT',
      isSimulated: Boolean(runOutput.isAmendmentSimulation),
      isAffectedByAmendment: isCompAffected,
      metadata: [
        { label: 'Component ID', value: compId },
        { label: 'Role', value: meta.role },
      ],
    });
  }

  for (const [procId, compSet] of processToComponents.entries()) {
    const procNode = nodesMap.get(procId);
    for (const compId of compSet) {
      const compNodeId = `comp-${compId}`;
      const compNode = nodesMap.get(compNodeId);
      const edgeAffected = Boolean(
        procNode?.isAffectedByAmendment && compNode?.isAffectedByAmendment
      );
      addEdge({
        id: '',
        source: procId,
        target: compNodeId,
        relation: 'uses',
        isSimulated: edgeAffected,
        isAffectedByAmendment: edgeAffected,
      });
    }
  }

  // 4. Technical Controls & Software Component -> requires -> Technical Control
  const controlsList = runOutput.architectureControls;

  if (controlsList.length > 0) {
    for (const ctrl of controlsList) {
      const ctrlNodeId = `ctrl-${ctrl.control_id}`;
      const primaryCite = ctrl.verifiedCitations[0];
      const isCtrlRewritten = Boolean(
        amendmentSim?.diff.rewrittenControls.some(
          (r) => r.control_id === ctrl.control_id
        ) ||
          amendmentSim?.diff.addedControls.some(
            (a) => a.control_id === ctrl.control_id
          )
      );

      addNode({
        id: ctrlNodeId,
        nodeType: 'technical_control',
        title: ctrl.control_id,
        subtitle: ctrl.control_type,
        summary: ctrl.description,
        badge: isCtrlRewritten ? 'REWRITTEN CONTROL' : 'TECHNICAL CONTROL',
        sectionId: primaryCite?.section_id,
        exactQuote: primaryCite?.exact_quote,
        charStart: primaryCite?.charStart ?? null,
        charEnd: primaryCite?.charEnd ?? null,
        isSimulated: Boolean(runOutput.isAmendmentSimulation),
        isAffectedByAmendment: isCtrlRewritten,
        metadata: [
          { label: 'Mandatory Right', value: ctrl.right_id },
          { label: 'Control Type', value: ctrl.control_type },
          {
            label: 'Deadline',
            value:
              ctrl.deadline_value && ctrl.deadline_unit
                ? `${ctrl.deadline_value} ${ctrl.deadline_unit}`
                : 'None specified',
          },
        ],
      });

      const compIds = deriveControlLinkages(ctrl);
      for (const compId of compIds) {
        const compNodeId = `comp-${compId}`;
        if (!nodesMap.has(compNodeId)) {
          const meta = CANONICAL_ARCHITECTURE_COMPONENTS.find(
            (c) => c.id === compId
          );
          if (meta) {
            addNode({
              id: compNodeId,
              nodeType: 'software_component',
              title: meta.label,
              subtitle: 'Architecture Tier',
              summary: meta.role,
              badge: 'SOFTWARE COMPONENT',
              metadata: [{ label: 'Component ID', value: compId }],
            });
          }
        }
        addEdge({
          id: '',
          source: compNodeId,
          target: ctrlNodeId,
          relation: 'requires',
          isSimulated: isCtrlRewritten,
          isAffectedByAmendment: isCtrlRewritten,
        });
      }

      // 5. Verification Tests & Technical Control -> is checked by -> Verification Test
      const guardMatch = runOutput.rightsGuardReport?.results.find(
        (r) => r.right_id === ctrl.right_id
      );
      const rightMeta = rightsRegistry.find((r) => r.right_id === ctrl.right_id);
      const testNodeId = `test-${ctrl.control_id}`;
      const testPassed = guardMatch ? guardMatch.passed : runOutput.architecturePublished;

      addNode({
        id: testNodeId,
        nodeType: 'verification_test',
        title: `TEST-${ctrl.control_id}`,
        subtitle: testPassed ? 'Rights Guard & Firewall PASS' : 'Rights Guard FAIL',
        summary: rightMeta
          ? `Detects ${ctrl.control_type} compliance for "${rightMeta.label}"${
              ctrl.deadline_value && ctrl.deadline_unit
                ? ` within <= ${ctrl.deadline_value} ${ctrl.deadline_unit}`
                : ''
            } and verifies verbatim citation offset.`
          : `Verifies ${ctrl.control_type} execution and Citation Firewall offset.`,
        badge: isCtrlRewritten
          ? 'REGENERATED TEST'
          : testPassed
            ? 'VERIFIED TEST'
            : 'FAILING TEST',
        sectionId: primaryCite?.section_id,
        exactQuote: primaryCite?.exact_quote,
        charStart: primaryCite?.charStart ?? null,
        charEnd: primaryCite?.charEnd ?? null,
        isSimulated: Boolean(runOutput.isAmendmentSimulation),
        isAffectedByAmendment: isCtrlRewritten || !testPassed,
        metadata: [
          { label: 'Control Verified', value: ctrl.control_id },
          { label: 'Status', value: testPassed ? 'PASS' : 'FAIL-CLOSED' },
          {
            label: 'Citation Check',
            value: primaryCite?.verified ? 'Citation Firewall PASS' : 'Pending',
          },
        ],
      });

      addEdge({
        id: '',
        source: ctrlNodeId,
        target: testNodeId,
        relation: 'is checked by',
        isSimulated: isCtrlRewritten,
        isAffectedByAmendment: isCtrlRewritten || !testPassed,
      });
    }
  } else if (runOutput.rightsGuardReport) {
    // If architecture was WITHHELD by Rights Guard, represent the failed guard checks as withheld controls & failing tests
    const firstCompId: ArchitectureComponentId =
      Array.from(usedComponentIds)[0] || 'customer_database';

    runOutput.rightsGuardReport.results.forEach((res) => {
      const ctrlNodeId = `ctrl-withheld-${res.right_id}`;
      const testNodeId = `test-withheld-${res.right_id}`;
      const rightEntry = rightsRegistry.find((r) => r.right_id === res.right_id);

      addNode({
        id: ctrlNodeId,
        nodeType: 'technical_control',
        title: `WITHHELD-${res.right_id}`,
        subtitle: rightEntry?.required_control_type || 'mandatory_control',
        summary: res.reasons.join(' | ') || 'Withheld by Mandatory-Rights Guard',
        badge: 'GUARD WITHHELD',
        sectionId: rightEntry?.source_section_id,
        exactQuote: rightEntry?.verified_quote,
        isSimulated: Boolean(runOutput.isAmendmentSimulation),
        isAffectedByAmendment: true,
        metadata: [{ label: 'Right ID', value: res.right_id }],
      });

      if (nodesMap.has(`comp-${firstCompId}`)) {
        addEdge({
          id: '',
          source: `comp-${firstCompId}`,
          target: ctrlNodeId,
          relation: 'requires',
          isAffectedByAmendment: true,
        });
      }

      addNode({
        id: testNodeId,
        nodeType: 'verification_test',
        title: `TEST-${res.right_id.toUpperCase()}`,
        subtitle: res.passed ? 'PASS' : 'FAIL-CLOSED',
        summary: res.reasons.join(' | ') || 'Rights Guard verification check',
        badge: res.passed ? 'VERIFIED TEST' : 'FAILED TEST',
        sectionId: rightEntry?.source_section_id,
        exactQuote: rightEntry?.verified_quote,
        isSimulated: Boolean(runOutput.isAmendmentSimulation),
        isAffectedByAmendment: !res.passed,
        metadata: [{ label: 'Right ID', value: res.right_id }],
      });

      addEdge({
        id: '',
        source: ctrlNodeId,
        target: testNodeId,
        relation: 'is checked by',
        isAffectedByAmendment: !res.passed,
      });
    });
  }

  return {
    runId: runOutput.runId,
    isAmendmentSimulation: Boolean(runOutput.isAmendmentSimulation),
    nodes: Array.from(nodesMap.values()),
    edges: Array.from(edgesMap.values()),
  };
}

/**
 * Given a selected node ID, walks BOTH upstream (towards `provision`) and downstream
 * (towards `verification_test`) along directed edges so clicking any node highlights the
 * entire evidence-to-implementation lineage chain.
 */
export function findConnectedLineageChain(
  nodes: LegalDnaNodeData[],
  edges: LegalDnaEdgeData[],
  selectedNodeId: string | null
): {
  nodeIds: Set<string>;
  edgeIds: Set<string>;
} {
  if (!selectedNodeId || !nodes.some((n) => n.id === selectedNodeId)) {
    return { nodeIds: new Set(), edgeIds: new Set() };
  }

  const nodeIds = new Set<string>([selectedNodeId]);
  const edgeIds = new Set<string>();

  // Walk upstream (reverse edges)
  const upQueue = [selectedNodeId];
  const upVisited = new Set<string>([selectedNodeId]);
  while (upQueue.length > 0) {
    const curr = upQueue.shift()!;
    for (const e of edges) {
      if (e.target === curr) {
        edgeIds.add(e.id);
        nodeIds.add(e.source);
        if (!upVisited.has(e.source)) {
          upVisited.add(e.source);
          upQueue.push(e.source);
        }
      }
    }
  }

  // Walk downstream (forward edges)
  const downQueue = [selectedNodeId];
  const downVisited = new Set<string>([selectedNodeId]);
  while (downQueue.length > 0) {
    const curr = downQueue.shift()!;
    for (const e of edges) {
      if (e.source === curr) {
        edgeIds.add(e.id);
        nodeIds.add(e.target);
        if (!downVisited.has(e.target)) {
          downVisited.add(e.target);
          downQueue.push(e.target);
        }
      }
    }
  }

  return { nodeIds, edgeIds };
}
