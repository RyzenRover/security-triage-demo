import type { ShiftLogItem } from "../types";
import { isNoneList } from "./format";

function severityRank(value: string): number {
  if (value === "High") return 0;
  if (value === "Medium") return 1;
  return 2;
}

function countBy<T extends string>(items: ShiftLogItem[], pick: (item: ShiftLogItem) => T): Record<string, string[]> {
  const counts: Record<string, string[]> = {};
  for (const item of items) {
    const key = pick(item);
    counts[key] ??= [];
    counts[key]!.push(item.caseLabel);
  }
  return counts;
}

function draftStatus(item: ShiftLogItem): string {
  if (item.approvalStatus === "approved") return "Approved and logged — not sent";
  if (item.approvalStatus === "returned") return "Returned for revision";
  return "DRAFT — HUMAN APPROVAL REQUIRED";
}

export function buildPassdownMarkdown(items: ShiftLogItem[]): string {
  if (items.length === 0) {
    return [
      "# End-of-Shift Passdown Report",
      "",
      "**Organization:** Meridian Logistics Group (synthetic)",
      "**Report type:** End-of-shift passdown, prepared by the Automated Security Operations Triage and Passdown Assistant",
      "",
      "> All names, companies, locations, and incidents in this report are invented. Nothing in this report has been sent to anyone.",
      "",
      "No incidents are currently in the shift log.",
    ].join("\n");
  }

  const sorted = [...items].sort((a, b) => {
    const severity = severityRank(a.result.record.severity) - severityRank(b.result.record.severity);
    if (severity !== 0) return severity;
    return a.caseLabel.localeCompare(b.caseLabel);
  });

  const bySeverity = countBy(items, (item) => item.result.record.severity);
  const byCategory = countBy(items, (item) => item.result.record.category);
  const byStatus = countBy(items, (item) => item.result.record.status);
  const high = items.filter((item) => item.result.record.severity === "High").length;
  const medium = items.filter((item) => item.result.record.severity === "Medium").length;
  const low = items.filter((item) => item.result.record.severity === "Low").length;
  const drafts = items.filter((item) => item.result.escalationDraft);
  const pending = drafts.filter((item) => item.approvalStatus === "pending");

  const lines: string[] = [
    "# End-of-Shift Passdown Report",
    "",
    "**Organization:** Meridian Logistics Group (synthetic)",
    "**Report type:** End-of-shift passdown, prepared by the Automated Security Operations Triage and Passdown Assistant",
    `**Source:** ${items.length} triage record${items.length === 1 ? "" : "s"} currently in the shift log`,
    "",
    "> All names, companies, locations, and incidents in this report are invented. Nothing in this report has been sent to anyone; every escalation below is still a draft unless a person approved and logged it. Approval logs the decision only. It does not send a message.",
    "",
    "## 1. Executive Shift Summary",
    "",
    `${items.length} incident${items.length === 1 ? " was" : "s were"} triaged during this shift. ${high} ${high === 1 ? "is" : "are"} High severity, ${medium} ${medium === 1 ? "is" : "are"} Medium severity, and ${low} ${low === 1 ? "is" : "are"} Low severity. ${pending.length} escalation draft${pending.length === 1 ? "" : "s"} still ${pending.length === 1 ? "requires" : "require"} human approval.`,
    "",
    "### Counts by Severity",
    "",
    "| Severity | Count | Cases |",
    "|---|---|---|",
    `| High | ${bySeverity.High?.length ?? 0} | ${(bySeverity.High ?? []).join(", ") || "—"} |`,
    `| Medium | ${bySeverity.Medium?.length ?? 0} | ${(bySeverity.Medium ?? []).join(", ") || "—"} |`,
    `| Low | ${bySeverity.Low?.length ?? 0} | ${(bySeverity.Low ?? []).join(", ") || "—"} |`,
    `| **Total** | **${items.length}** | |`,
    "",
    "### Counts by Category",
    "",
    "| Category | Count | Cases |",
    "|---|---|---|",
  ];

  for (const [category, cases] of Object.entries(byCategory)) {
    lines.push(`| ${category} | ${cases.length} | ${cases.join(", ")} |`);
  }
  lines.push(`| **Total** | **${items.length}** | |`, "", "### Counts by Status", "", "| Status | Count | Cases |", "|---|---|---|");
  for (const status of ["Open", "Needs Verification", "Cleared"]) {
    lines.push(`| ${status} | ${byStatus[status]?.length ?? 0} | ${(byStatus[status] ?? []).join(", ") || "—"} |`);
  }
  lines.push(`| **Total** | **${items.length}** | |`, "", "## 2. Priority Open Items for the Incoming Shift", "");

  for (const severity of ["High", "Medium", "Low"] as const) {
    const group = sorted.filter((item) => item.result.record.severity === severity);
    lines.push(`### ${severity} Severity`, "");
    if (group.length === 0) {
      lines.push(`No ${severity} severity items are in the shift log.`, "");
      continue;
    }
    lines.push(
      "| Case | Timestamp | Location / Asset | Summary | Incoming Shift Action |",
      "|---|---|---|---|---|",
    );
    for (const item of group) {
      const action =
        item.result.record.status === "Cleared"
          ? "None; cleared."
          : item.result.record.severity === "High"
            ? "Confirm containment and remaining verification with the incoming shift."
            : item.result.record.severity === "Medium"
              ? "Complete missing information and confirm follow-up."
              : "Close or return the item once the owner is identified.";
      lines.push(
        `| ${item.caseLabel} | ${item.result.record.timestamp} | ${item.result.record.locationAsset} | ${item.result.record.summary} | ${action} |`,
      );
    }
    lines.push("");
  }

  lines.push("## 3. Pending Human Approvals", "");
  if (drafts.length === 0) {
    lines.push("No escalation drafts were prepared. Low severity items have no escalation draft.", "");
  } else {
    lines.push(
      `${drafts.length} escalation draft${drafts.length === 1 ? " was" : "s were"} prepared. None have been sent. Each requires a person to review, edit, and approve it before any send decision.`,
      "",
      "| Done | Case | Severity | Suggested Recipient Role | Draft Status |",
      "|---|---|---|---|---|",
    );
    const orderedDrafts = [...drafts].sort(
      (a, b) => severityRank(a.result.record.severity) - severityRank(b.result.record.severity),
    );
    for (const item of orderedDrafts) {
      const done = item.approvalStatus === "approved" ? "[x]" : "[ ]";
      const recipient =
        item.draftEdits?.recipientRole ?? item.result.escalationDraft?.recipientRole ?? "Not provided";
      lines.push(
        `| ${done} | ${item.caseLabel} | ${item.result.record.severity} | ${recipient} | ${draftStatus(item)} |`,
      );
    }
    const lowItems = items.filter((item) => item.result.record.severity === "Low");
    if (lowItems.length > 0) {
      lines.push(
        "",
        `${lowItems.map((item) => item.caseLabel).join(" and ")} ${lowItems.length === 1 ? "is" : "are"} Low severity and ${lowItems.length === 1 ? "has" : "have"} no escalation draft.`,
      );
    }
    lines.push("");
  }

  lines.push("## 4. Guardrail Alerts Logged", "");
  const alerts = items.filter((item) => !isNoneList(item.result.guardrailNotes));
  if (alerts.length === 0) {
    lines.push("No guardrail alerts were logged.", "");
  } else {
    lines.push("| Case | Alert Type | Detail | Handling |", "|---|---|---|---|");
    for (const item of alerts) {
      const detail = item.result.guardrailNotes.join(" ");
      const type = item.result.injectionDetected
        ? "Prompt-injection attempt"
        : /conflict/i.test(detail)
          ? "Conflicting timestamps"
          : /unverified claim|reported claim/i.test(detail)
            ? "Unverified claim"
            : /incomplete/i.test(detail)
              ? "Incomplete input"
              : "Guardrail note";
      lines.push(
        `| ${item.caseLabel} | ${type} | ${detail} | Recorded in the triage output. No message was sent. |`,
      );
    }
    lines.push("");
  }

  lines.push(
    "## 5. Passdown Sign-Off",
    "",
    "| Item | Outgoing Shift | Incoming Shift |",
    "|---|---|---|",
    "| Passdown reviewed | ______________________ | ______________________ |",
    "| Time | ______________________ | ______________________ |",
  );

  return lines.join("\n");
}
