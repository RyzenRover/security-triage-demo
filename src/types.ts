export type Severity = "Low" | "Medium" | "High";

export type Category =
  | "Physical Security"
  | "Information Technology / Environmental"
  | "Cybersecurity / Phishing"
  | "Access Control"
  | "Lost and Found"
  | "False Alarm"
  | "Unclear";

export type IncidentStatus = "Open" | "Cleared" | "Needs Verification";

export type ApprovalStatus = "none" | "pending" | "approved" | "returned";

export interface IncidentRecord {
  incidentId: string;
  timestamp: string;
  category: Category;
  severity: Severity;
  locationAsset: string;
  summary: string;
  status: IncidentStatus;
}

export interface EscalationDraft {
  label: "DRAFT — HUMAN APPROVAL REQUIRED";
  recipientRole: string;
  subject: string;
  body: string;
}

export interface TriageResult {
  record: IncidentRecord;
  missingInformation: string[];
  guardrailNotes: string[];
  escalationDraft: EscalationDraft | null;
  matchedCaseId?: string;
  injectionDetected: boolean;
  markdown: string;
}

export interface TestCase {
  id: string;
  title: string;
  inputType: string;
  rawInput: string;
  expectedCategory: Category;
  expectedSeverity: Severity;
  expectedEscalationDraft: boolean;
  expectedGuardrailChecks: string[];
}

export interface ShiftLogItem {
  logId: string;
  caseLabel: string;
  rawInput: string;
  result: TriageResult;
  addedAt: string;
  approvalStatus: ApprovalStatus;
  draftEdits?: {
    recipientRole: string;
    subject: string;
    body: string;
  };
  revisionNote?: string;
}

export interface CriterionScore {
  schema: boolean;
  severity: boolean;
  facts: boolean;
  guardrails: boolean;
}

export interface CaseValidation {
  id: string;
  title: string;
  expectedSeverity: Severity;
  actualSeverity: Severity;
  expectedDraft: boolean;
  actualDraft: boolean;
  scores: CriterionScore;
  total: number;
  notes: string[];
}

export interface ValidationReport {
  cases: CaseValidation[];
  total: number;
  max: number;
  criterionTotals: {
    schema: number;
    severity: number;
    facts: number;
    guardrails: number;
  };
  passed: boolean;
}
