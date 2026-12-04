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
  amendedFromOriginal?: string;
  isSimulatedAmendment?: boolean;
}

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
