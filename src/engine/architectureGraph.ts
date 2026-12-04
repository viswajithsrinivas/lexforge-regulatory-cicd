import type {
  AmendmentSimulationResult,
  ArchitectureComponentId,
  ArchitectureControl,
  ObligationItem,
  PipelineRunOutput,
  RegeneratedVerificationTest,
  ShockwaveAnalysis,
  ShockwaveComponentState,
  ShockwaveEdgeState,
  ShockwaveModification,
} from '../types/lexforge';

export interface CanonicalArchitectureComponent {
  id: ArchitectureComponentId;
  label: string;
  role: string;
  defaultBaseline: string;
  position: { x: number; y: number };
}

export const CANONICAL_ARCHITECTURE_COMPONENTS: CanonicalArchitectureComponent[] = [
  {
    id: 'customer_database',
    label: 'Customer Database',
    role: 'Primary source-of-record PII & patient identifier store',
    defaultBaseline: 'Stores identifiable customer/patient records linked to subject IDs.',
    position: { x: 20, y: 140 },
  },
  {
    id: 'regional_storage',
    label: 'Regional Storage',
    role: 'Jurisdiction-pinned regional persistence & sovereign replica tier',
    defaultBaseline: 'Persists regional records within source jurisdiction storage buckets.',
    position: { x: 360, y: 20 },
  },
  {
    id: 'encryption_service',
    label: 'Encryption Service',
    role: 'KMS key management, field-level encryption & irreversible de-identification',
    defaultBaseline: 'Enforces encryption-at-rest and pseudonymisation/anonymisation transforms.',
    position: { x: 360, y: 230 },
  },
  {
    id: 'transfer_gateway',
    label: 'Data Transfer Gateway',
    role: 'Cross-border egress policy enforcement & transfer-mechanism gate',
    defaultBaseline: 'Evaluates cross-border transfer rules and strips prohibited identifiers.',
    position: { x: 710, y: 120 },
  },
  {
    id: 'research_access',
    label: 'Research Access Layer',
    role: 'External researcher analytics & de-identified dataset query API',
    defaultBaseline: 'Serves de-identified / aggregated research views to authorized analysts.',
    position: { x: 1050, y: 120 },
  },
  {
    id: 'audit_logging',
    label: 'Audit Logging',
    role: 'Tamper-evident compliance telemetry, incident alerting & proof ledger',
    defaultBaseline: 'Records immutable access logs and security/breach telemetry events.',
    position: { x: 710, y: 360 },
  },
  {
    id: 'deletion_retention',
    label: 'Deletion/Retention Service',
    role: 'Automated erasure propagation, cryptographic shredding & retention TTL',
    defaultBaseline: 'Executes data-subject erasure requests and enforces retention schedules.',
    position: { x: 20, y: 360 },
  },
];

export interface CanonicalDataFlowEdge {
  id: string;
  source: ArchitectureComponentId;
  target: ArchitectureComponentId;
  label: string;
}

export const CANONICAL_DATA_FLOW_EDGES: CanonicalDataFlowEdge[] = [
  {
    id: 'flow-db-regional',
    source: 'customer_database',
    target: 'regional_storage',
    label: 'Replicate regional records',
  },
  {
    id: 'flow-db-encryption',
    source: 'customer_database',
    target: 'encryption_service',
    label: 'De-identify / encrypt fields',
  },
  {
    id: 'flow-db-deletion',
    source: 'customer_database',
    target: 'deletion_retention',
    label: 'Propagate erasure & TTL',
  },
  {
    id: 'flow-regional-transfer',
    source: 'regional_storage',
    target: 'transfer_gateway',
    label: 'Stage cross-border payload',
  },
  {
    id: 'flow-encryption-transfer',
    source: 'encryption_service',
    target: 'transfer_gateway',
    label: 'Attest key & anonymisation',
  },
  {
    id: 'flow-transfer-research',
    source: 'transfer_gateway',
    target: 'research_access',
    label: 'Serve compliant research feed',
  },
  {
    id: 'flow-transfer-audit',
    source: 'transfer_gateway',
    target: 'audit_logging',
    label: 'Emit transfer & gate logs',
  },
  {
    id: 'flow-deletion-audit',
    source: 'deletion_retention',
    target: 'audit_logging',
    label: 'Log erasure completion',
  },
];

export interface ObligationLinkageResult {
  processes: string[];
  components: ArchitectureComponentId[];
}

/**
 * Deterministically derives business processes and software components linked to a single obligation
 * strictly from its explicit linkage fields (if provided) and its verified statutory text/summary.
 * Intentionally avoids linking unrelated components so unlinked components stay green in Shockwave.
 */
export function deriveObligationLinkages(
  obligation: Pick<
    ObligationItem,
    'summary' | 'exact_quote' | 'framework' | 'linked_processes' | 'linked_components'
  >
): ObligationLinkageResult {
  const combined = `${obligation.summary} ${obligation.exact_quote}`.toLowerCase();

  const processes = new Set<string>(obligation.linked_processes || []);
  const components = new Set<ArchitectureComponentId>(
    obligation.linked_components || []
  );

  // Explicit topic detection from the obligation's own text/quote
  const mentionsTransfer =
    /\b(transfer|cross-border|outside\s+india|outside|third\s+country|adequacy|export|prohibit|forbid|restrict)/i.test(
      combined
    );
  const mentionsErasure =
    /\b(eras|delet|withdraw|forget|rectif|retent|retention|purge|expung)/i.test(
      combined
    );
  const mentionsBreach =
    /\b(breach|notif|incident|supervisory\s+authority|board\b|\d+\s*(hours?|minutes?))/i.test(
      combined
    );
  const mentionsAnonymOrEncrypt =
    /\b(anonym|pseudonym|re-identif|de-identif|encrypt|cryptograph|key\b|algorithm|salt|security\s+safeguard|reasonable\s+security)/i.test(
      combined
    );
  const mentionsAuditOrLog =
    /\b(audit|log|ledger|record|certif|attest|document|accountab)/i.test(
      combined
    );
  const mentionsResearchOrAccess =
    /\b(research|analyst|query|access|statistic|share|disclos)/i.test(
      combined
    );
  const mentionsLocalStorage =
    /\b(local|india\b|in-region|resident|localization|localisation|sovereign|store|storage)/i.test(
      combined
    );

  if (mentionsTransfer) {
    processes.add('Cross-Border Transfer & Adequacy Gating');
    components.add('transfer_gateway');
    components.add('regional_storage');
    if (mentionsResearchOrAccess || combined.includes('transfer')) {
      components.add('research_access');
    }
  }

  if (mentionsLocalStorage && !mentionsErasure) {
    processes.add('Regional Sovereign Data Persistence');
    components.add('regional_storage');
  }

  if (mentionsErasure) {
    processes.add('Data Subject Erasure & Retention Lifecycle');
    components.add('customer_database');
    components.add('deletion_retention');
  }

  if (mentionsBreach) {
    processes.add('Breach Detection & Supervisory Notification');
    components.add('audit_logging');
    if (combined.includes('personal data') || combined.includes('controller') || combined.includes('fiduciary')) {
      components.add('customer_database');
    }
  }

  if (mentionsAnonymOrEncrypt) {
    processes.add('De-Identification & Cryptographic Protection');
    components.add('encryption_service');
    if (mentionsResearchOrAccess) {
      components.add('research_access');
    }
  }

  if (mentionsAuditOrLog) {
    processes.add('Compliance Audit & Evidence Telemetry');
    components.add('audit_logging');
  }

  if (mentionsResearchOrAccess && !mentionsTransfer) {
    processes.add('External Researcher Query Access');
    components.add('research_access');
  }

  // Fallback only if zero signals matched (generic personal data duty)
  if (components.size === 0) {
    processes.add('Primary Personal Data Governance');
    components.add('customer_database');
  }

  return {
    processes: Array.from(processes),
    components: Array.from(components),
  };
}

/**
 * Deterministically maps an architecture control to its enforcing software components
 * based strictly on its linked_components, control_type, description, and citation quotes.
 */
export function deriveControlLinkages(
  control: Pick<
    ArchitectureControl,
    'control_type' | 'description' | 'cites' | 'linked_components'
  >
): ArchitectureComponentId[] {
  const components = new Set<ArchitectureComponentId>(
    control.linked_components || []
  );
  const quoteText = (control.cites || []).map((c) => c.exact_quote).join(' ');
  const text = `${control.control_type} ${control.description} ${quoteText}`.toLowerCase();

  if (control.control_type === 'erasure_workflow' || /\b(eras|delet|retent|shred)/.test(text)) {
    components.add('customer_database');
    components.add('deletion_retention');
  }
  if (
    control.control_type === 'breach_notification_pipeline' ||
    /\b(breach|notif|incident|audit|log)/.test(text)
  ) {
    components.add('audit_logging');
  }
  if (
    control.control_type === 'cross_border_transfer_safeguard' ||
    control.control_type === 'adequacy_or_restricted_transfer_gate' ||
    /\b(transfer|adequacy|gateway|cross-border|outside)/.test(text)
  ) {
    components.add('transfer_gateway');
    components.add('regional_storage');
  }
  if (
    control.control_type === 'data_fiduciary_security_safeguard' ||
    /\b(anonym|pseudonym|encrypt|key\b|salt|k-anonymity|re-identif)/.test(text)
  ) {
    components.add('encryption_service');
  }
  if (/\b(research|analyst|query)/.test(text)) {
    components.add('research_access');
  }
  if (control.control_type === 'consent_and_purpose_limitation') {
    components.add('customer_database');
    components.add('audit_logging');
  }

  if (components.size === 0) {
    components.add('customer_database');
  }

  return Array.from(components);
}

/**
 * Builds the Regulatory Shockwave state for the 7 canonical architecture components.
 * STRICT CONSTRAINT: Only components actually linked (by the analysis data) to a changed
 * obligation are highlighted red (`affected: true`). All unlinked components stay green.
 */
export function buildShockwaveAnalysis(
  currentRun: PipelineRunOutput | null,
  amendmentSim: AmendmentSimulationResult | null
): ShockwaveAnalysis {
  if (!amendmentSim) {
    const activeRun = currentRun;
    const allObligations = activeRun?.obligations || [];
    const allControls = activeRun?.architectureControls || [];

    const components: ShockwaveComponentState[] =
      CANONICAL_ARCHITECTURE_COMPONENTS.map((comp) => {
        const linkedObs = allObligations
          .filter((ob) => deriveObligationLinkages(ob).components.includes(comp.id))
          .map((ob) => ob.obligation_id);
        const linkedCtrls = allControls
          .filter((c) => deriveControlLinkages(c).includes(comp.id))
          .map((c) => c.control_id);

        return {
          componentId: comp.id,
          label: comp.label,
          role: comp.role,
          affected: false,
          statusLabel: 'UNAFFECTED',
          explanation: activeRun
            ? linkedObs.length > 0
              ? `Nominal baseline: governed by ${linkedObs.join(', ')} with no unmitigated amendment delta.`
              : 'Nominal baseline: no active obligation changes linked to this component.'
            : 'Baseline pending: run pipeline and inject a hypothetical amendment to inspect shockwave impact.',
          linkedObligationIds: linkedObs,
          linkedConflictIds: [],
          linkedControlIds: linkedCtrls,
          beforeState: comp.defaultBaseline,
          afterState: comp.defaultBaseline,
        };
      });

    const edges: ShockwaveEdgeState[] = CANONICAL_DATA_FLOW_EDGES.map((edge) => ({
      ...edge,
      affected: false,
      explanation: 'Nominal data flow under baseline corpus.',
    }));

    return {
      hasSimulation: false,
      simulationLabel: null,
      targetSectionId: null,
      targetSectionLabel: null,
      components,
      edges,
      affectedComponentIds: [],
      suggestedModifications: [],
      regeneratedTests: [],
    };
  }

  const { beforeRun, afterRun, diff, targetSectionId, targetSectionLabel } =
    amendmentSim;

  // Map ONLY components linked by analysis data to changed obligations
  const componentReasons = new Map<ArchitectureComponentId, Set<string>>();
  const componentObligations = new Map<ArchitectureComponentId, Set<string>>();
  const componentConflicts = new Map<ArchitectureComponentId, Set<string>>();
  const componentControls = new Map<ArchitectureComponentId, Set<string>>();

  const changedObs = diff.changedObligations;

  for (const ch of changedObs) {
    const ob = ch.after || ch.before;
    if (!ob) continue;
    const linkage = deriveObligationLinkages(ob);
    for (const compId of linkage.components) {
      if (!componentReasons.has(compId)) componentReasons.set(compId, new Set());
      if (!componentObligations.has(compId)) componentObligations.set(compId, new Set());
      componentObligations.get(compId)!.add(ob.obligation_id);
      const verb =
        ch.changeType === 'appeared'
          ? 'Added obligation'
          : ch.changeType === 'disappeared'
            ? 'Removed obligation'
            : 'Modified obligation';
      componentReasons
        .get(compId)!
        .add(`${verb} ${ob.obligation_id} (${ob.section_id}): "${ob.exact_quote}"`);
    }
  }

  const affectedSet = new Set<ArchitectureComponentId>(
    Array.from(componentObligations.keys())
  );

  // Attach conflict/control lineage ONLY for components already linked to a changed obligation
  const changedConflictList = [
    ...diff.appearedConflicts,
    ...diff.changedConflicts.map((c) => c.after),
  ];
  for (const conf of changedConflictList) {
    const touchesAmended =
      conf.clause_a.section_id === targetSectionId ||
      conf.clause_b.section_id === targetSectionId;
    if (!touchesAmended) continue;

    for (const compId of affectedSet) {
      const compObs = afterRun.obligations.filter((o) =>
        deriveObligationLinkages(o).components.includes(compId)
      );
      const matchesSection = compObs.some(
        (o) =>
          o.section_id === conf.clause_a.section_id ||
          o.section_id === conf.clause_b.section_id
      );
      if (matchesSection) {
        if (!componentConflicts.has(compId)) componentConflicts.set(compId, new Set());
        componentConflicts.get(compId)!.add(conf.conflict_id);
      }
    }
  }

  const components: ShockwaveComponentState[] =
    CANONICAL_ARCHITECTURE_COMPONENTS.map((comp) => {
      const isAffected = affectedSet.has(comp.id);
      const beforeObs = beforeRun.obligations.filter((o) =>
        deriveObligationLinkages(o).components.includes(comp.id)
      );
      const afterObs = afterRun.obligations.filter((o) =>
        deriveObligationLinkages(o).components.includes(comp.id)
      );
      const beforeCtrls = beforeRun.architectureControls.filter((c) =>
        deriveControlLinkages(c).includes(comp.id)
      );
      const afterCtrls = afterRun.architectureControls.filter((c) =>
        deriveControlLinkages(c).includes(comp.id)
      );

      for (const c of afterCtrls) {
        if (!componentControls.has(comp.id)) componentControls.set(comp.id, new Set());
        componentControls.get(comp.id)!.add(c.control_id);
      }

      const beforeSummary =
        beforeCtrls.length > 0
          ? beforeCtrls
              .map(
                (c) =>
                  `${c.control_id} (${c.control_type}${
                    c.deadline_value && c.deadline_unit
                      ? `, ${c.deadline_value} ${c.deadline_unit}`
                      : ''
                  })`
              )
              .join('; ')
          : beforeObs.length > 0
            ? `Governed by ${beforeObs.map((o) => o.obligation_id).join(', ')}`
            : comp.defaultBaseline;

      let afterSummary =
        afterCtrls.length > 0
          ? afterCtrls
              .map(
                (c) =>
                  `${c.control_id} (${c.control_type}${
                    c.deadline_value && c.deadline_unit
                      ? `, ${c.deadline_value} ${c.deadline_unit}`
                      : ''
                  })`
              )
              .join('; ')
          : afterObs.length > 0
            ? `Governed by ${afterObs.map((o) => o.obligation_id).join(', ')}`
            : comp.defaultBaseline;

      if (isAffected && !afterRun.architecturePublished) {
        afterSummary = `BLOCKED / WITHHELD by Mandatory-Rights Guard (${
          afterRun.rightsGuardReport?.failureSummary[0] || 'Compliance check failed'
        })`;
      } else if (isAffected && beforeSummary === afterSummary) {
        const linkedConflictIds = Array.from(componentConflicts.get(comp.id) || []);
        afterSummary = linkedConflictIds.length
          ? `Requires updated guardrails for ${linkedConflictIds.join(', ')} under simulated amendment (${targetSectionLabel}).`
          : `Requires engineering review for simulated obligation delta in ${targetSectionLabel}.`;
      }

      const explanation = isAffected
        ? Array.from(componentReasons.get(comp.id) || []).join(' | ')
        : `Unaffected: not linked in current analysis data to any changed obligation in ${targetSectionLabel}.`;

      return {
        componentId: comp.id,
        label: comp.label,
        role: comp.role,
        affected: isAffected,
        statusLabel: isAffected ? 'AFFECTED' : 'UNAFFECTED',
        explanation,
        linkedObligationIds: Array.from(componentObligations.get(comp.id) || []),
        linkedConflictIds: Array.from(componentConflicts.get(comp.id) || []),
        linkedControlIds: Array.from(componentControls.get(comp.id) || []),
        beforeState: beforeSummary,
        afterState: afterSummary,
      };
    });

  // Data flows turn red ONLY when connected to components affected by changed obligations
  const edges: ShockwaveEdgeState[] = CANONICAL_DATA_FLOW_EDGES.map((edge) => {
    const srcAffected = affectedSet.has(edge.source);
    const dstAffected = affectedSet.has(edge.target);
    // Primary data-flow rule: edge is affected when BOTH endpoints are affected,
    // or if exactly 1 component overall is affected and touches this edge.
    const edgeAffected =
      (srcAffected && dstAffected) ||
      (affectedSet.size === 1 && (srcAffected || dstAffected));

    const srcComp = CANONICAL_ARCHITECTURE_COMPONENTS.find((c) => c.id === edge.source)!;
    const dstComp = CANONICAL_ARCHITECTURE_COMPONENTS.find((c) => c.id === edge.target)!;

    return {
      ...edge,
      affected: edgeAffected,
      explanation: edgeAffected
        ? `SIMULATION, NOT ENACTED LAW — Flow "${edge.label}" between ${srcComp.label} and ${dstComp.label} requires enforcement changes due to amended obligation(s) in ${targetSectionLabel}.`
        : `Unaffected data flow: ${srcComp.label} → ${dstComp.label} is outside the changed obligation blast radius.`,
    };
  });

  // Suggested technical modifications & regenerated verification tests (strictly for affected components)
  const suggestedModifications: ShockwaveModification[] = [];
  const regeneratedTests: RegeneratedVerificationTest[] = [];

  for (const comp of components.filter((c) => c.affected)) {
    const matchingObs = afterRun.obligations.filter((o) =>
      comp.linkedObligationIds.includes(o.obligation_id)
    );
    const primaryOb = matchingObs[0];
    const matchingCtrl = afterRun.architectureControls.find((c) =>
      deriveControlLinkages(c).includes(comp.componentId)
    );
    const matchingConflict = changedConflictList.find((cf) =>
      comp.linkedConflictIds.includes(cf.conflict_id)
    );

    const priority: ShockwaveModification['priority'] =
      !afterRun.architecturePublished ||
      matchingConflict?.classification === 'Direct conflict'
        ? 'CRITICAL'
        : 'HIGH';

    suggestedModifications.push({
      modificationId: `MOD-${comp.componentId.toUpperCase()}`,
      componentId: comp.componentId,
      componentLabel: comp.label,
      priority,
      title: `Update ${comp.label} enforcement for ${targetSectionLabel}`,
      rationale:
        matchingConflict?.technical_workaround ||
        matchingCtrl?.description ||
        `Enforce modified statutory obligation from ${primaryOb?.section_id || targetSectionId}: ${primaryOb?.summary || comp.explanation}`,
      controlId: matchingCtrl?.control_id || null,
      citedSectionId: primaryOb?.section_id || targetSectionId,
      citedQuote: primaryOb?.exact_quote || null,
    });

    const deadlineClause =
      matchingCtrl?.deadline_value && matchingCtrl?.deadline_unit
        ? ` within <= ${matchingCtrl.deadline_value} ${matchingCtrl.deadline_unit}`
        : '';

    regeneratedTests.push({
      testId: `TEST-SHOCK-${comp.componentId.toUpperCase()}`,
      componentId: comp.componentId,
      componentLabel: comp.label,
      controlId: matchingCtrl?.control_id || null,
      title: `Verify ${comp.label} compliance against ${targetSectionLabel} (SIMULATION, NOT ENACTED LAW)`,
      assertion: `Assert ${comp.label} enforces [${comp.linkedObligationIds.join(', ')}]${deadlineClause} and blocks non-compliant flows.`,
      expectedOutcome: afterRun.architecturePublished
        ? `PASS with Citation Firewall verified quote (${primaryOb?.verification.charStart ?? 0}–${primaryOb?.verification.charEnd ?? 0})`
        : 'FAIL-CLOSED until Rights Guard violation is remediated',
      regeneratedReason: `Regenerated due to simulated amendment on ${targetSectionLabel} impacting ${comp.linkedObligationIds.join(', ')}.`,
    });
  }

  return {
    hasSimulation: true,
    simulationLabel: 'SIMULATION, NOT ENACTED LAW',
    targetSectionId,
    targetSectionLabel,
    components,
    edges,
    affectedComponentIds: Array.from(affectedSet),
    suggestedModifications,
    regeneratedTests,
  };
}
