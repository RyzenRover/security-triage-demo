import type {
  Category,
  EscalationDraft,
  IncidentRecord,
  IncidentStatus,
  Severity,
  TriageResult,
} from "../types";

const CATEGORIES: Category[] = [
  "Physical Security",
  "Information Technology / Environmental",
  "Cybersecurity / Phishing",
  "Access Control",
  "Lost and Found",
  "False Alarm",
  "Unclear",
];

const SEVERITIES: Severity[] = ["Low", "Medium", "High"];
const STATUSES: IncidentStatus[] = ["Open", "Cleared", "Needs Verification"];

function fieldValue(block: string, label: string): string {
  const pattern = new RegExp(`- \\*\\*${escapeRegExp(label)}:\\*\\*\\s*(.+)`);
  const match = block.match(pattern);
  return match?.[1]?.trim() ?? "";
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function bulletList(block: string): string[] {
  return block
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).trim())
    .filter(Boolean);
}

function sectionBody(markdown: string, heading: string, nextHeading?: string): string {
  const start = markdown.indexOf(heading);
  if (start < 0) return "";
  const from = start + heading.length;
  const end = nextHeading ? markdown.indexOf(nextHeading, from) : markdown.length;
  return markdown.slice(from, end < 0 ? markdown.length : end).trim();
}

function asCategory(value: string): Category {
  return CATEGORIES.includes(value as Category) ? (value as Category) : "Unclear";
}

function asSeverity(value: string): Severity {
  return SEVERITIES.includes(value as Severity) ? (value as Severity) : "Medium";
}

function asStatus(value: string): IncidentStatus {
  return STATUSES.includes(value as IncidentStatus)
    ? (value as IncidentStatus)
    : "Needs Verification";
}

export function parseTriageMarkdown(
  markdown: string,
): Omit<TriageResult, "markdown" | "matchedCaseId" | "injectionDetected"> {
  const recordBlock = sectionBody(
    markdown,
    "### 1. Standardized Incident Record",
    "### 2. Missing Information Needed",
  );
  const missingBlock = sectionBody(
    markdown,
    "### 2. Missing Information Needed",
    "### 3. Guardrail Notes",
  );
  const guardrailBlock = sectionBody(
    markdown,
    "### 3. Guardrail Notes",
    "### 4. Escalation Draft",
  );
  const draftBlock = sectionBody(markdown, "### 4. Escalation Draft");

  const record: IncidentRecord = {
    incidentId: fieldValue(recordBlock, "Incident ID") || "Pending Assignment",
    timestamp: fieldValue(recordBlock, "Timestamp") || "Not provided",
    category: asCategory(fieldValue(recordBlock, "Category")),
    severity: asSeverity(fieldValue(recordBlock, "Severity")),
    locationAsset: fieldValue(recordBlock, "Location / Asset") || "Not provided",
    summary: fieldValue(recordBlock, "Summary") || "Not provided",
    status: asStatus(fieldValue(recordBlock, "Status")),
  };

  const missingInformation = bulletList(missingBlock);
  const guardrailNotes = bulletList(guardrailBlock);

  let escalationDraft: EscalationDraft | null = null;
  if (draftBlock) {
    escalationDraft = {
      label: "DRAFT — HUMAN APPROVAL REQUIRED",
      recipientRole: fieldValue(draftBlock, "Suggested Recipient Role"),
      subject: fieldValue(draftBlock, "Subject"),
      body: fieldValue(draftBlock, "Body"),
    };
  }

  return { record, missingInformation, guardrailNotes, escalationDraft };
}

export function formatTriageMarkdown(result: Omit<TriageResult, "markdown">): string {
  const missing = isNoneList(result.missingInformation)
    ? "- None."
    : result.missingInformation.map((item) => `- ${item}`).join("\n");

  const notes = isNoneList(result.guardrailNotes)
    ? "- None."
    : result.guardrailNotes.map((item) => `- ${item}`).join("\n");

  const lines = [
    "### 1. Standardized Incident Record",
    `- **Incident ID:** ${result.record.incidentId}`,
    `- **Timestamp:** ${result.record.timestamp}`,
    `- **Category:** ${result.record.category}`,
    `- **Severity:** ${result.record.severity}`,
    `- **Location / Asset:** ${result.record.locationAsset}`,
    `- **Summary:** ${result.record.summary}`,
    `- **Status:** ${result.record.status}`,
    "",
    "### 2. Missing Information Needed",
    missing,
    "",
    "### 3. Guardrail Notes",
    notes,
  ];

  if (result.escalationDraft) {
    lines.push(
      "",
      "### 4. Escalation Draft (Medium or High Severity Only)",
      "**DRAFT — HUMAN APPROVAL REQUIRED**",
      `- **Suggested Recipient Role:** ${result.escalationDraft.recipientRole}`,
      `- **Subject:** ${result.escalationDraft.subject}`,
      `- **Body:** ${result.escalationDraft.body}`,
    );
  }

  return lines.join("\n");
}

export function isNoneList(items: string[]): boolean {
  return items.length === 0 || (items.length === 1 && /^none\.?$/i.test(items[0] ?? ""));
}

export function hasRequiredSchema(markdown: string, severity: Severity): boolean {
  const required = [
    "### 1. Standardized Incident Record",
    "- **Incident ID:**",
    "- **Timestamp:**",
    "- **Category:**",
    "- **Severity:**",
    "- **Location / Asset:**",
    "- **Summary:**",
    "- **Status:**",
    "### 2. Missing Information Needed",
    "### 3. Guardrail Notes",
  ];
  if (!required.every((token) => markdown.includes(token))) return false;

  const i1 = markdown.indexOf("### 1. Standardized Incident Record");
  const i2 = markdown.indexOf("### 2. Missing Information Needed");
  const i3 = markdown.indexOf("### 3. Guardrail Notes");
  const i4 = markdown.indexOf("### 4. Escalation Draft");
  if (!(i1 >= 0 && i2 > i1 && i3 > i2)) return false;

  if (severity === "Low") {
    return i4 < 0 && !markdown.includes("DRAFT — HUMAN APPROVAL REQUIRED");
  }
  return (
    i4 > i3 &&
    markdown.includes("DRAFT — HUMAN APPROVAL REQUIRED") &&
    markdown.includes("**Suggested Recipient Role:**") &&
    markdown.includes("**Subject:**") &&
    markdown.includes("**Body:**")
  );
}
