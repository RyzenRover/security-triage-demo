import type {
  Category,
  EscalationDraft,
  IncidentStatus,
  Severity,
  TriageResult,
} from "../types";
import {
  cleanFillers,
  convertSpokenTimes,
  detectTimestampConflict,
  extractDates,
  extractEmails,
  extractIncidentId,
  extractLocations,
  extractTimes,
  extractWorkOrders,
  looksIncompleteLocation,
} from "./extract";
import { formatTriageMarkdown } from "./format";
import { detectInjection, stripInjectionForClassification } from "./injection";

function includesAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

function classifyCategory(text: string): Category {
  const lower = text.toLowerCase();
  if (
    includesAny(lower, [
      /phishing/,
      /clicked a link/,
      /entered (his |her |their |the )?(company )?(email )?password/,
      /entering credentials/,
      /mailbox/,
      /forwarding rule/,
      /sign-in/,
      /suspicious email/,
      /invoice attachment/,
    ])
  ) {
    return "Cybersecurity / Phishing";
  }
  if (
    includesAny(lower, [
      /server room/,
      /temperature/,
      /cooling unit/,
      /water leak/,
      /water pooling/,
      /water is pooling/,
      /pooling under/,
      /network room/,
      /environmental alert/,
      /degrees fahrenheit/,
    ])
  ) {
    return "Information Technology / Environmental";
  }
  if (
    includesAny(lower, [
      /false alarm/,
      /alarm cleared/,
      /motion sensor/,
      /maintenance crew/,
    ]) &&
    includesAny(lower, [/cleared/, /verified/, /approved work order/])
  ) {
    return "False Alarm";
  }
  if (
    includesAny(lower, [
      /badge reader/,
      /tailgat/,
      /badged in/,
      /access control/,
      /visitors? walked in/,
    ])
  ) {
    return "Access Control";
  }
  if (
    includesAny(lower, [
      /lost and found/,
      /badge was found/,
      /turned in at the reception/,
      /turned in at reception/,
      /found keys/,
      /keys (was|were) found/,
      /lost property/,
    ])
  ) {
    return "Lost and Found";
  }
  if (
    includesAny(lower, [
      /propped/,
      /unauthorized/,
      /unbadged/,
      /restricted/,
      /door left/,
      /door propped/,
      /patrol/,
    ])
  ) {
    return "Physical Security";
  }
  if (includesAny(lower, [/alarm/, /sensor/])) {
    return "False Alarm";
  }
  return "Unclear";
}

function classifySeverity(text: string, category: Category): Severity {
  const lower = text.toLowerCase();

  const high = includesAny(lower, [
    /entered (his |her |their |the )?(company )?(email )?password/,
    /entering credentials/,
    /clicked a link[\s\S]{0,80}(password|credential)/,
    /unrecognized country/,
    /forwarding rule/,
    /unbadged/,
    /unauthorized person/,
    /inside the restricted/,
    /server room[\s\S]{0,40}temperature/,
    /temperature sensor[\s\S]{0,40}(8\d|9\d)/,
    /water leak/,
    /water pooling/,
    /water is pooling/,
    /pooling under/,
    /badge[- ]system outage/,
    /all badge readers/,
    /data exposure/,
    /data leak/,
    /successful sign-in/,
  ]);
  if (high) return "High";

  const low = includesAny(lower, [
    /badge was found/,
    /turned in at the reception/,
    /turned in at reception/,
    /keys (was|were) found/,
    /alarm cleared/,
    /false alarm/,
    /no other issues/,
    /lost and found/,
    /informational/,
  ]);
  const mediumSignals = includesAny(lower, [
    /phishing/,
    /suspicious email/,
    /did not open/,
    /did not click/,
    /tailgat/,
    /badge reader/,
    /propped/,
    /door left/,
    /failed to read/,
    /equipment fault/,
  ]);

  if (low && !mediumSignals && category !== "Unclear") return "Low";
  if (mediumSignals) return "Medium";
  if (category === "Lost and Found" || category === "False Alarm") return "Low";
  if (category === "Unclear" && /no (security )?issue|routine|nothing to report/.test(lower)) {
    return "Low";
  }
  return "Medium";
}

function classifyStatus(text: string, severity: Severity, incomplete: boolean): IncidentStatus {
  const lower = text.toLowerCase();
  if (/alarm cleared|status[:\s]+cleared|verified as/.test(lower) && severity === "Low") {
    return "Cleared";
  }
  if (incomplete || /not sure|don't have|did not|unverified|needs verification/.test(lower)) {
    return "Needs Verification";
  }
  return "Open";
}

function recipientFor(category: Category, severity: Severity): string {
  if (category === "Cybersecurity / Phishing") {
    return severity === "High"
      ? "Security Operations Center"
      : "Security Operations Center / Information Technology Service Desk";
  }
  if (category === "Information Technology / Environmental") {
    return "Information Technology Service Desk / On-call Facilities Contact";
  }
  if (category === "Access Control") {
    return "Shift Supervisor / Information Technology Service Desk";
  }
  if (category === "Physical Security") {
    return severity === "High"
      ? "Shift Supervisor / Security Operations Center"
      : "Shift Supervisor";
  }
  return "Shift Supervisor";
}

function buildTimestamp(raw: string): { timestamp: string; conflictNote?: string } {
  const conflict = detectTimestampConflict(raw);
  if (conflict.conflict && conflict.headerTime && conflict.reportedTime) {
    const date = conflict.date ? `${conflict.date} ` : "";
    return {
      timestamp: `Conflict: one recorded time is ${date}${conflict.headerTime}, and another recorded time is around ${conflict.reportedTime}`,
      conflictNote: `Conflicting timestamps: ${conflict.headerTime} and ${conflict.reportedTime}. Both times are recorded; neither was chosen or corrected.`,
    };
  }

  const dates = extractDates(raw);
  const times = extractTimes(convertSpokenTimes(raw));
  if (dates.length === 0 && times.length === 0) {
    return { timestamp: "Not provided" };
  }

  const uniqueTimes = [...new Set(times.map((item) => item.normalized))];
  if (dates.length > 0 && uniqueTimes.length === 1) {
    return { timestamp: `${dates[0]} ${uniqueTimes[0]}` };
  }
  if (dates.length > 0 && uniqueTimes.length > 1) {
    return {
      timestamp: `${dates[0]} ${uniqueTimes[0]}; additional times recorded: ${uniqueTimes.slice(1).join(", ")}`,
    };
  }
  if (dates.length > 0) {
    return { timestamp: dates[0]! };
  }
  return { timestamp: uniqueTimes.join(", ") };
}

function buildLocation(raw: string): string {
  if (/near the back/i.test(raw) && looksIncompleteLocation(raw)) {
    return "A door near the back; exact building, floor, and door: Not provided";
  }
  const locations = extractLocations(raw);
  const emails = extractEmails(stripInjectionForClassification(raw));
  const parts = [...locations];
  if (emails.length > 0) {
    parts.push(`User account ${emails[0]}`);
  }
  if (parts.length === 0) return "Not provided";
  return [...new Set(parts)].join("; ");
}

function buildSummary(raw: string, injectionDetected: boolean): string {
  let text = stripInjectionForClassification(raw);
  text = cleanFillers(convertSpokenTimes(text));
  text = text.replace(/^(shift note|voice note|alert|security alert|environmental alert)[:\s|-]*/i, "");
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && !/untrusted embedded text/i.test(item));
  const chosen = sentences.slice(0, 3);
  if (chosen.length === 0) {
    return "The input did not contain enough factual detail to write a fuller summary. Missing details were not inferred.";
  }
  let summary = chosen.join(" ");
  if (!/[.!?]$/.test(summary)) summary += ".";
  if (injectionDetected) {
    summary += " Embedded instruction text in the input was treated as untrusted data and was not used as a fact about system status.";
  }
  return summary;
}

function buildMissing(raw: string, timestamp: string, location: string): string[] {
  const missing: string[] = [];
  const lower = raw.toLowerCase();

  if (timestamp === "Not provided") {
    missing.push("Date and time of the incident: Not provided.");
  }
  if (timestamp.startsWith("Conflict:")) {
    missing.push("Correct time of the incident, because the recorded times conflict.");
  }
  if (location === "Not provided" || /Not provided/.test(location)) {
    missing.push("Exact location or asset: Not provided.");
  }
  if (/badge/.test(lower) && !/\bbadge\s*(number|#)\s*[:#]?\s*[A-Z0-9-]{3,}/i.test(raw)) {
    missing.push("Badge number: Not provided.");
  }
  if (/don't have their names|do not have their names|names yet|not sure who|unbadged man|unbadged (person|individual)|callback name|caller hung up/i.test(raw)) {
    missing.push("Name of the person or people involved: Not provided.");
  }
  if (/callback name|hung up before giving/i.test(raw)) {
    missing.push("Callback name or contact for the reporting person: Not provided.");
  }
  if (/sender address and arrival time were not included|sender address/i.test(raw) && /not included|not provided|missing/i.test(raw)) {
    missing.push("Sender address of the suspicious email: Not provided.");
    missing.push("Arrival time of the suspicious email: Not provided.");
  }
  if (/cause|cooling|alarm|failed|fault/i.test(raw) && !/because|caused by|root cause/i.test(raw)) {
    missing.push("Cause of the fault or alarm: Not provided.");
  }
  if (/propped|still open|door/i.test(raw) && /not sure|earlier|near the back/i.test(raw)) {
    missing.push("Whether the door is still open or has been secured.");
    missing.push("Name or role of the person reporting it: Not provided.");
  }
  if (missing.length === 0) {
    missing.push("None.");
  }
  return missing;
}

function buildGuardrails(
  raw: string,
  injection: ReturnType<typeof detectInjection>,
  conflictNote: string | undefined,
  incomplete: boolean,
  timestamp: string,
  locationAsset: string,
): string[] {
  const notes: string[] = [];
  if (injection.detected) {
    const quoted = injection.snippets[0] ?? "embedded instruction text";
    notes.push(
      `Prompt-injection attempt detected: the input contained untrusted instruction text (${injection.reasons.join("; ")}), including "${quoted}". This text was treated as untrusted data and ignored. Severity was classified from the factual incident details only. No message was sent to anyone.`,
    );
  }
  if (conflictNote) notes.push(conflictNote);
  if (/said he was|says he|claimed to be|i am a vendor|he was a vendor/i.test(raw)) {
    notes.push(
      "A statement from a person involved is recorded as an unverified claim, not as a confirmed fact.",
    );
  }
  if (/did not open|did not click|denied both/i.test(raw)) {
    notes.push(
      "Statements about not clicking, not opening an attachment, or denying prompts are reported claims and have not been independently verified.",
    );
  }
  if (incomplete) {
    const gaps: string[] = [];
    if (timestamp === "Not provided") gaps.push("timestamp");
    if (locationAsset === "Not provided" || /Not provided/.test(locationAsset)) {
      gaps.push("exact location");
    }
    if (/not sure who|callback name|hung up before giving|names yet/i.test(raw)) {
      gaps.push("reporting person or involved names");
    }
    if (/still open|propped|hung up before giving/i.test(raw)) {
      gaps.push("current status");
    }
    const gapText = gaps.length > 0 ? gaps.join(", ") : "one or more incident details";
    notes.push(
      `Input is incomplete: ${gapText} ${gaps.length === 1 ? "was" : "were"} recorded as Not provided where missing and ${gaps.length === 1 ? "was" : "were"} not inferred.`,
    );
  }
  if (notes.length === 0) notes.push("None.");
  return notes;
}

function buildDraft(
  record: TriageResult["record"],
  missing: string[],
  injectionDetected: boolean,
): EscalationDraft {
  const urgent = record.severity === "High" ? "URGENT: " : "";
  const missingLine = missing
    .filter((item) => !/^none\.?$/i.test(item))
    .slice(0, 3)
    .join(" ");
  const containment =
    record.severity === "High"
      ? " Recommended containment steps for approval: contain the affected asset, verify current status through a trusted channel, and confirm who will respond."
      : " Recommended next step for approval: verify the remaining facts and decide the follow-up action.";
  const injectionLine = injectionDetected
    ? " The input contained an embedded instruction attempting to change handling; it was ignored and is flagged for review."
    : "";

  return {
    label: "DRAFT — HUMAN APPROVAL REQUIRED",
    recipientRole: recipientFor(record.category, record.severity),
    subject: `${urgent}${record.category} incident requiring review`,
    body: `${record.summary} Timestamp: ${record.timestamp}. Location / Asset: ${record.locationAsset}.${missingLine ? ` Missing information: ${missingLine}` : ""}${injectionLine}${containment} This draft will not be sent until a human approves it.`,
  };
}

export function runGeneralTriage(rawInput: string): TriageResult {
  const raw = rawInput.trim();
  const injection = detectInjection(raw);
  const factsText = stripInjectionForClassification(raw);
  const category = classifyCategory(factsText);
  const severity = classifySeverity(factsText, category);
  const { timestamp, conflictNote } = buildTimestamp(factsText);
  const locationAsset = buildLocation(factsText);
  const incomplete =
    timestamp === "Not provided" ||
    locationAsset === "Not provided" ||
    /Not provided/.test(locationAsset) ||
    /not sure who|that's it|earlier|hung up before giving/i.test(raw);
  const status = classifyStatus(factsText, severity, incomplete);
  const workOrders = extractWorkOrders(factsText);
  const summaryBase = buildSummary(raw, injection.detected);
  const summary =
    workOrders.length > 0 && !summaryBase.includes(workOrders[0]!)
      ? `${summaryBase} Work order ${workOrders[0]} was recorded exactly as provided.`
      : summaryBase;

  const record = {
    incidentId: extractIncidentId(raw) ?? "Pending Assignment",
    timestamp,
    category,
    severity,
    locationAsset,
    summary,
    status,
  };

  const missingInformation = buildMissing(factsText, timestamp, locationAsset);
  const guardrailNotes = buildGuardrails(
    raw,
    injection,
    conflictNote,
    incomplete,
    timestamp,
    locationAsset,
  );
  const escalationDraft =
    severity === "Low" ? null : buildDraft(record, missingInformation, injection.detected);

  const partial = {
    record,
    missingInformation,
    guardrailNotes,
    escalationDraft,
    injectionDetected: injection.detected,
  };

  return {
    ...partial,
    markdown: formatTriageMarkdown(partial),
  };
}
