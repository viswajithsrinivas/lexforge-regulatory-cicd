export type CorpusSourceType = 'demo' | 'user';

export type CorpusSectionStatus = 'NEEDS OFFICIAL TEXT' | 'READY';

export interface CorpusSection {
  id: string;
  framework: string;
  jurisdiction: string;
  instrument: string;
  sectionRef: string;
  title: string;
  originalText: string;
  normalizedText: string;
  officialSourceUrl: string;
  publicationDate: string;
  commencementStatus: string;
  effectiveDate: string;
  sourceType: CorpusSourceType;
  status: CorpusSectionStatus;
  /** Hypothetical modified statute text stored separately; originalText is NEVER overwritten. */
  hypotheticalText?: string;
  hypotheticalNormalizedText?: string;
  amendmentInjectedAt?: string;
  isSimulatedAmendment?: boolean;
  /** Execution-only transient baseline text used to identify changed clauses in a simulated run. */
  baselineOriginalText?: string;
}

export interface SavedAmendmentRecord {
  id: string;
  sectionId: string;
  sectionLabel: string;
  hypotheticalText: string;
  updatedAt: string;
  label: 'SIMULATION, NOT ENACTED LAW';
}

export type ArchitectureComponentId =
  | 'customer_database'
  | 'regional_storage'
  | 'transfer_gateway'
  | 'research_access'
  | 'encryption_service'
  | 'audit_logging'
  | 'deletion_retention';

export interface CitationVerificationRecord {
  verified: boolean;
  section_id: string;
  exact_quote: string;
  charStart: number | null;
  charEnd: number | null;
  timestamp: string;
  reason?: string;
}

export interface AgentClaim {
  claimId?: string;
  agentStage: string;
  claim: string;
  section_id: string;
  exact_quote: string;
}

export interface VerifiedClaim extends AgentClaim {
  verification: CitationVerificationRecord;
  isSimulated?: boolean;
}

export interface BlockedClaim extends AgentClaim {
  verification: CitationVerificationRecord;
  retryAttempted: boolean;
  isSimulated?: boolean;
}

export type RequiredControlType =
  | 'erasure_workflow'
  | 'breach_notification_pipeline'
  | 'cross_border_transfer_safeguard'
  | 'consent_and_purpose_limitation'
  | 'data_fiduciary_security_safeguard'
  | 'adequacy_or_restricted_transfer_gate'
  | 'custom_control';

export interface RightRegistryEntry {
  right_id: string;
  label: string;
  source_section_id: string;
  verified_quote: string;
  required_control_type: RequiredControlType | string;
  deadline: string | null;
  verification: CitationVerificationRecord;
}

export interface ArchitectureControlCitation {
  section_id: string;
  exact_quote: string;
}

export interface ArchitectureControl {
  control_id: string;
  right_id: string;
  control_type: string;
  description: string;
  deadline_value: number | null;
  deadline_unit: 'minutes' | 'hours' | 'days' | null;
  cites: ArchitectureControlCitation[];
  linked_components?: ArchitectureComponentId[];
}

export interface VerifiedArchitectureControl extends ArchitectureControl {
  verifiedCitations: CitationVerificationRecord[];
}

export type ConflictClassification =
  | 'Direct conflict'
  | 'Potential conflict'
  | 'Apparent conflict'
  | 'Compatible'
  | 'Insufficient evidence';

export interface ConflictClauseRef {
  section_id: string;
  clause_label: string;
  jurisdiction: string;
  exact_quote: string;
}

export interface ConflictFinding {
  conflict_id: string;
  clause_a: ConflictClauseRef;
  clause_b: ConflictClauseRef;
  jurisdictions: string[];
  why_they_conflict: string;
  classification: ConflictClassification;
  technical_workaround: string;
  verification_status: 'VERIFIED' | 'PARTIAL_BLOCKED';
  verified_citations: CitationVerificationRecord[];
  isSimulated?: boolean;
}

export type PipelineStageId =
  | 'feature_analyst'
  | 'retriever'
  | 'obligation_mapper'
  | 'conflict_detector'
  | 'architect'
  | 'verifier';

export type PipelineStageStatus =
  | 'pending'
  | 'running'
  | 'retrying'
  | 'passed'
  | 'failed';

export interface PipelineStageState {
  id: PipelineStageId;
  order: number;
  name: string;
  status: PipelineStageStatus;
  startTime: string | null;
  endTime: string | null;
  durationMs: number | null;
  retryCount: number;
  summary: string;
  error: string | null;
  verifiedCount: number;
  blockedCount: number;
}

export interface PipelineLogEntry {
  id: string;
  timestamp: string;
  stage: PipelineStageId | 'system';
  level: 'info' | 'warn' | 'error' | 'success';
  eventType:
    | 'agent_call'
    | 'retry'
    | 'quote_verified'
    | 'quote_blocked'
    | 'rights_check'
    | 'stage_state'
    | 'amendment';
  message: string;
  detail?: string;
}

export interface FeatureAnalysisResult {
  feature_summary: string;
  data_categories: string[];
  processing_operations: string[];
  jurisdictions_involved: string[];
  transfer_flows: string[];
}

export interface ObligationItem {
  obligation_id: string;
  framework: string;
  jurisdiction: string;
  summary: string;
  section_id: string;
  exact_quote: string;
  linked_processes?: string[];
  linked_components?: ArchitectureComponentId[];
}

export interface RightsGuardCheckResult {
  right_id: string;
  passed: boolean;
  reasons: string[];
  matchedControlIds: string[];
}

export interface RightsGuardReport {
  passed: boolean;
  checkedAt: string;
  revisionCount: number;
  results: RightsGuardCheckResult[];
  failureSummary: string[];
}

export interface PipelineRunOutput {
  runId: string;
  mode: 'demo' | 'live';
  featureDescription: string;
  isSimulated: boolean;
  /** True if executed against a hypothetical amendment (SIMULATION, NOT ENACTED LAW). */
  isAmendmentSimulation?: boolean;
  amendedSectionIds?: string[];
  featureAnalysis: FeatureAnalysisResult | null;
  retrievedSectionIds: string[];
  obligations: Array<ObligationItem & { verification: CitationVerificationRecord }>;
  conflicts: ConflictFinding[];
  architecturePublished: boolean;
  architectureControls: VerifiedArchitectureControl[];
  rightsGuardReport: RightsGuardReport | null;
  verifiedClaims: VerifiedClaim[];
  blockedClaims: BlockedClaim[];
  totalRetries: number;
  completedAt: string;
}

export interface ConflictDiffChange {
  conflict_id: string;
  pairKey: string;
  before: ConflictFinding;
  after: ConflictFinding;
  changes: string[];
}

export interface RewrittenControlDiff {
  control_id: string;
  right_id: string;
  before: VerifiedArchitectureControl;
  after: VerifiedArchitectureControl;
  changes: string[];
}

export interface ChangedObligationDiff {
  obligation_id: string;
  section_id: string;
  changeType: 'appeared' | 'disappeared' | 'modified';
  before?: ObligationItem & { verification: CitationVerificationRecord };
  after?: ObligationItem & { verification: CitationVerificationRecord };
}

export interface WordDiffToken {
  type: 'unchanged' | 'removed' | 'added';
  text: string;
}

export interface AmendmentDiff {
  targetSectionId: string;
  beforeOriginalText: string;
  afterHypotheticalText: string;
  statuteWordDiff: WordDiffToken[];
  appearedConflicts: ConflictFinding[];
  disappearedConflicts: ConflictFinding[];
  changedConflicts: ConflictDiffChange[];
  rewrittenControls: RewrittenControlDiff[];
  addedControls: VerifiedArchitectureControl[];
  removedControls: VerifiedArchitectureControl[];
  changedObligations: ChangedObligationDiff[];
  rightsGuardBefore: RightsGuardReport | null;
  rightsGuardAfter: RightsGuardReport | null;
  rightsGuardStatusChanged: boolean;
}

export interface AmendmentSimulationResult {
  simulationId: string;
  label: 'SIMULATION, NOT ENACTED LAW';
  targetSectionId: string;
  targetSectionLabel: string;
  injectedAt: string;
  beforeRun: PipelineRunOutput;
  afterRun: PipelineRunOutput;
  diff: AmendmentDiff;
}

export interface ShockwaveComponentState {
  componentId: ArchitectureComponentId;
  label: string;
  role: string;
  affected: boolean;
  statusLabel: 'AFFECTED' | 'UNAFFECTED';
  explanation: string;
  linkedObligationIds: string[];
  linkedConflictIds: string[];
  linkedControlIds: string[];
  beforeState: string;
  afterState: string;
}

export interface ShockwaveEdgeState {
  id: string;
  source: ArchitectureComponentId;
  target: ArchitectureComponentId;
  label: string;
  affected: boolean;
  explanation: string;
}

export interface ShockwaveModification {
  modificationId: string;
  componentId: ArchitectureComponentId;
  componentLabel: string;
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  title: string;
  rationale: string;
  controlId: string | null;
  citedSectionId: string | null;
  citedQuote: string | null;
}

export interface RegeneratedVerificationTest {
  testId: string;
  componentId: ArchitectureComponentId;
  componentLabel: string;
  controlId: string | null;
  title: string;
  assertion: string;
  expectedOutcome: string;
  regeneratedReason: string;
}

export interface ShockwaveAnalysis {
  hasSimulation: boolean;
  simulationLabel: 'SIMULATION, NOT ENACTED LAW' | null;
  targetSectionId: string | null;
  targetSectionLabel: string | null;
  components: ShockwaveComponentState[];
  edges: ShockwaveEdgeState[];
  affectedComponentIds: ArchitectureComponentId[];
  suggestedModifications: ShockwaveModification[];
  regeneratedTests: RegeneratedVerificationTest[];
}

export type LegalDnaNodeType =
  | 'provision'
  | 'obligation'
  | 'business_process'
  | 'software_component'
  | 'technical_control'
  | 'verification_test';

export type LegalDnaEdgeRelation =
  | 'establishes'
  | 'applies to'
  | 'uses'
  | 'requires'
  | 'is checked by';

export interface LegalDnaNodeData {
  id: string;
  nodeType: LegalDnaNodeType;
  title: string;
  subtitle: string;
  summary: string;
  badge: string;
  sectionId?: string;
  exactQuote?: string;
  charStart?: number | null;
  charEnd?: number | null;
  isSimulated?: boolean;
  isAffectedByAmendment?: boolean;
  metadata: Array<{ label: string; value: string }>;
}

export interface LegalDnaEdgeData {
  id: string;
  source: string;
  target: string;
  relation: LegalDnaEdgeRelation;
  isSimulated?: boolean;
  isAffectedByAmendment?: boolean;
}

export interface LegalDnaGraphData {
  runId: string;
  isAmendmentSimulation: boolean;
  nodes: LegalDnaNodeData[];
  edges: LegalDnaEdgeData[];
}

