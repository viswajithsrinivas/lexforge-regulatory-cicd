import { PERMANENT_DISCLAIMER } from '../data/demoCorpus';
import type { CorpusSection, PipelineRunOutput } from '../types/lexforge';

export function generateMarkdownExport(
  run: PipelineRunOutput,
  corpus: CorpusSection[]
): string {
  const lines: string[] = [];

  lines.push(`# LexForge Regulatory Conflict & Architecture Report`);
  lines.push('');
  lines.push(`> **PERMANENT DISCLAIMER:** ${PERMANENT_DISCLAIMER}`);
  lines.push('');
  if (run.isAmendmentSimulation) {
    lines.push(
      `> **HYPOTHETICAL AMENDMENT WARNING — SIMULATION, NOT ENACTED LAW:** This run evaluated a user-supplied hypothetical text amendment (${(run.amendedSectionIds || []).join(', ') || 'amended section'}). Original corpus text remains strictly unmodified.`
    );
    lines.push('');
  }
  if (run.isSimulated || run.mode === 'demo') {
    lines.push(
      `> **SIMULATION NOTICE:** SIMULATED (deterministic demo). Scripted scenario outputs verified by deterministic Citation Firewall and Mandatory-Rights Guard against user-provided corpus text. Not AI research or independent formal legal verification.`
    );
    lines.push('');
  }

  lines.push(`## 1. Run Summary & Citation Firewall Telemetry`);
  lines.push('');
  lines.push(`- **Run ID:** \`${run.runId}\``);
  lines.push(`- **Mode:** ${run.mode === 'demo' ? 'SIMULATED (deterministic demo)' : 'Live Gemini Mode'}`);
  lines.push(`- **Completed At:** ${run.completedAt}`);
  lines.push(
    `- **Citation Firewall Counters:** Verified: ${run.verifiedClaims.length} | Blocked: ${run.blockedClaims.length} | Retries: ${run.totalRetries}`
  );
  lines.push(`- **Architecture Publication Status:** ${run.architecturePublished ? 'PUBLISHED (Rights Guard Passed)' : 'WITHHELD (Rights Guard Failed / Incomplete)'}`);
  lines.push('');
  lines.push(`### Proposed Product Feature`);
  lines.push('');
  lines.push(run.featureDescription);
  lines.push('');

  lines.push(`## 2. Formal Cross-Jurisdictional Conflict Matrix`);
  lines.push('');
  if (run.conflicts.length === 0) {
    lines.push('_No verified conflict findings were produced._');
  } else {
    lines.push(
      '| Clause A | Clause B | Jurisdictions | Exact Verified Quotes | Why They Conflict | Classification | Technical Workaround | Verification Status |'
    );
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const c of run.conflicts) {
      const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n+/g, ' ');
      const quotes = `A: "${esc(c.clause_a.exact_quote)}" / B: "${esc(c.clause_b.exact_quote)}"`;
      lines.push(
        `| ${esc(c.clause_a.clause_label)} | ${esc(c.clause_b.clause_label)} | ${esc(c.jurisdictions.join(' vs '))} | ${quotes} | ${esc(c.why_they_conflict)} | ${esc(c.classification)} | ${esc(c.technical_workaround)} | ${c.verification_status} |`
      );
    }
  }
  lines.push('');

  lines.push(`## 3. Compliant Architecture & Policy Specification`);
  lines.push('');
  if (!run.architecturePublished) {
    lines.push(
      `**WITHHELD:** No compliant architecture specification was published because the deterministic Mandatory-Rights Guard rejected the proposed controls.`
    );
    if (run.rightsGuardReport?.failureSummary.length) {
      lines.push('');
      for (const reason of run.rightsGuardReport.failureSummary) {
        lines.push(`- ${reason}`);
      }
    }
  } else if (run.architectureControls.length === 0) {
    lines.push('_No controls published._');
  } else {
    for (const ctrl of run.architectureControls) {
      const deadlineStr =
        ctrl.deadline_value && ctrl.deadline_unit
          ? `${ctrl.deadline_value} ${ctrl.deadline_unit}`
          : 'None specified';
      lines.push(`### Control \`${ctrl.control_id}\` — ${ctrl.control_type}`);
      lines.push(`- **Enforces Mandatory Right:** \`${ctrl.right_id}\``);
      lines.push(`- **Deadline:** ${deadlineStr}`);
      lines.push(`- **Specification:** ${ctrl.description}`);
      lines.push(`- **Verified Statutory Citations:**`);
      for (const cite of ctrl.verifiedCitations) {
        lines.push(
          `  - \`${cite.section_id}\` (chars ${cite.charStart}–${cite.charEnd}): "${cite.exact_quote}"`
        );
      }
      lines.push('');
    }
  }

  lines.push(`## 4. Official Source URLs & Corpus Provenance`);
  lines.push('');
  const usedIds = new Set<string>([
    ...run.retrievedSectionIds,
    ...run.verifiedClaims.map((v) => v.section_id),
    ...run.conflicts.flatMap((c) => [c.clause_a.section_id, c.clause_b.section_id]),
  ]);
  const relevantSections = corpus.filter((s) => usedIds.has(s.id) || s.status === 'READY');
  if (relevantSections.length === 0) {
    lines.push('_No populated corpus sections recorded._');
  } else {
    lines.push(
      '| Section ID | Framework | Section Ref | Source Type | Publication Date | Commencement Status | Effective Date | Official Source URL |'
    );
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const sec of relevantSections) {
      lines.push(
        `| \`${sec.id}\` | ${sec.framework} | ${sec.sectionRef} | ${sec.sourceType === 'demo' ? 'Demo Corpus' : 'User Corpus'} | ${sec.publicationDate} | ${sec.commencementStatus} | ${sec.effectiveDate} | ${sec.officialSourceUrl} |`
      );
    }
  }
  lines.push('');
  lines.push('---');
  lines.push(`*${PERMANENT_DISCLAIMER}*`);

  return lines.join('\n');
}
