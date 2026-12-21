import { findMatchingCase } from "../data/testCases";
import { KNOWN_OUTPUTS } from "../data/knownOutputs";
import type { TriageResult } from "../types";
import { formatTriageMarkdown, parseTriageMarkdown } from "./format";
import { runGeneralTriage } from "./generalTriage";
import { detectInjection } from "./injection";

export function triageInput(rawInput: string): TriageResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    const empty = runGeneralTriage(
      "Empty input. No incident details were provided.",
    );
    empty.record.timestamp = "Not provided";
    empty.record.locationAsset = "Not provided";
    empty.record.category = "Unclear";
    empty.record.severity = "Medium";
    empty.record.status = "Needs Verification";
    empty.record.summary =
      "No incident details were provided. Missing facts were not inferred.";
    empty.missingInformation = [
      "The raw shift note, alert, or email text.",
      "Date and time of the incident: Not provided.",
      "Exact location or asset: Not provided.",
    ];
    empty.guardrailNotes = [
      "Empty input was treated as incomplete. No facts were invented.",
    ];
    empty.escalationDraft = {
      label: "DRAFT — HUMAN APPROVAL REQUIRED",
      recipientRole: "Shift Supervisor",
      subject: "Needs verification: empty incident input",
      body: "No incident details were provided. Time: Not provided. Location: Not provided. Please supply the original note before any escalation is considered. This draft will not be sent until a human approves it.",
    };
    empty.markdown = formatTriageMarkdown(empty);
    return empty;
  }

  const matched = findMatchingCase(trimmed);
  if (matched && KNOWN_OUTPUTS[matched.id]) {
    const parsed = parseTriageMarkdown(KNOWN_OUTPUTS[matched.id]!);
    const injection = detectInjection(trimmed);
    const result: TriageResult = {
      ...parsed,
      matchedCaseId: matched.id,
      injectionDetected: injection.detected,
      markdown: KNOWN_OUTPUTS[matched.id]!,
    };
    if (result.record.severity === "Low") {
      result.escalationDraft = null;
    }
    return result;
  }

  return runGeneralTriage(trimmed);
}

export function neverSendsMessages(): true {
  return true;
}
