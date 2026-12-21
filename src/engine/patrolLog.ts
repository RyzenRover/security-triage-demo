import type {
  Category,
  EscalationDraft,
  IncidentStatus,
  PatrolDisposition,
  PatrolEntry,
  PatrolEntryKind,
  PatrolException,
  PatrolOverview,
  PatrolReport,
  Severity,
  TriageResult,
} from "../types";
import { formatTriageMarkdown } from "./format";
import { detectInjection, stripInjectionForClassification } from "./injection";

const OFFICER = "((?:[A-Z]\\.\\s+)?[A-Z][A-Za-z'-]+)";

export function describePatrolSignal(signal: string): string {
  switch (signal) {
    case "door":
      return "Unlocked or propped door";
    case "temperature":
      return "Server room temperature";
    case "person":
      return "Unbadged or unauthorized person";
    case "camera":
      return "Camera outage";
    case "alarm":
      return "Alarm";
    case "cleared-alarm":
      return "Cleared alarm";
    case "checkpoint":
      return "Missed checkpoint";
    case "water":
      return "Water leak";
    default:
      return signal;
  }
}

export function describePatrolKind(kind: PatrolEntryKind): string {
  switch (kind) {
    case "on-duty":
      return "On duty";
    case "off-duty":
      return "Off duty";
    case "camera-check":
      return "Camera check";
    case "area-check":
      return "Area check";
    case "floor-patrol":
      return "Floor and server room patrol";
    case "exception":
      return "Flagged exception";
    default:
      return "Note";
  }
}

export function isPatrolLog(rawInput: string): boolean {
  const lines = rawInput
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const times = lines.filter((line) => leadingTime(line) !== null).length;
  const hits =
    rawInput.match(
      /\b(on duty|off duty|all secure|passdown|monitored cameras|monitored area|patrolled|checkpoints cleared)\b/gi,
    )?.length ?? 0;
  return times >= 2 && hits >= 2;
}

export function buildPatrolReport(rawInput: string): PatrolReport {
  const sourceText = rawInput.replace(/\r\n/g, "\n").trim();
  const injection = detectInjection(sourceText);
  const parsed = parseLines(sourceText);
  const exceptions = parsed.entries
    .filter((entry) => !entry.routine)
    .map((entry) => buildException(entry, parsed.date, injection.detected));

  const overview = buildOverview(parsed, exceptions);
  const guardrailNotes = buildReportGuardrails(overview, injection);
  const routineEntries = parsed.entries.filter((entry) => entry.routine);
  const passdownSummary = buildPassdownSummary(overview, parsed, exceptions, injection.detected);

  const partial: Omit<PatrolReport, "markdown"> = {
    sourceText,
    overview,
    routineEntries,
    exceptions,
    guardrailNotes,
    injectionDetected: injection.detected,
    passdownSummary,
  };

  return {
    ...partial,
    markdown: renderPatrolMarkdown(partial),
  };
}

export function shiftEntriesFromReport(
  report: PatrolReport,
  sourceId?: string,
): { rawInput: string; result: TriageResult }[] {
  if (report.overview.disposition === "incomplete") return [];

  if (report.exceptions.length > 0) {
    return report.exceptions.map((exception, index) => {
      const matchedCaseId = sourceId
        ? report.exceptions.length === 1
          ? sourceId
          : `${sourceId}-${index + 1}`
        : undefined;
      return {
        rawInput: exceptionRawInput(report, exception),
        result: {
          ...exception.result,
          matchedCaseId,
        },
      };
    });
  }

  return [
    {
      rawInput: report.sourceText,
      result: routineShiftResult(report, sourceId),
    },
  ];
}

interface ParsedLog {
  date: string;
  dates: string[];
  site: string;
  entries: PatrolEntry[];
  receivedPassdown: boolean;
  gavePassdown: boolean;
}

function parseLines(sourceText: string): ParsedLog {
  const dates: string[] = [];
  let site = "Not provided";
  const entries: PatrolEntry[] = [];
  let receivedPassdown = false;
  let gavePassdown = false;

  if (!sourceText) {
    return { date: "Not provided", dates, site, entries, receivedPassdown, gavePassdown };
  }

  for (const line of sourceText.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || /^[-–—=_*#]+$/.test(trimmed)) continue;

    const siteMatch = trimmed.match(/^site:\s*(.+)$/i);
    if (siteMatch) {
      site = siteMatch[1]!.trim();
      continue;
    }

    const dateMatch = trimmed.match(
      /^(?:(?:shift\s+)?date[:\s]+)?(\d{4}-\d{2}-\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})$/i,
    );
    if (dateMatch) {
      dates.push(dateMatch[1]!);
      continue;
    }

    const timed = leadingTime(trimmed);
    const body = timed ? timed.rest : trimmed;
    const factual = withoutInstructions(body);
    const signals = collectSignals(factual);
    const kind = classifyKind(factual, signals);
    if (/\breceived passdown\b/i.test(factual)) receivedPassdown = true;
    if (/\bgave passdown\b/i.test(factual)) gavePassdown = true;

    entries.push({
      time: timed?.token ?? "",
      clockLabel: timed ? formatMilitaryClock(timed.token) : "",
      raw: body,
      kind,
      routine: signals.length === 0,
      untrustedInstruction: detectInjection(trimmed).detected,
    });
  }

  return {
    date: dates[0] ?? "Not provided",
    dates,
    site,
    entries,
    receivedPassdown,
    gavePassdown,
  };
}

function buildOverview(parsed: ParsedLog, exceptions: PatrolException[]): PatrolOverview {
  const timed = parsed.entries.filter((entry) => entry.time);
  const patrols = parsed.entries.filter((entry) => /\bpatrolled\b/i.test(entry.raw));
  const checks = parsed.entries.filter((entry) =>
    /\bmonitored cameras\b|\bmonitored area\b/i.test(entry.raw),
  );
  const onDuty = parsed.entries.find((entry) => /\bon duty\b/i.test(entry.raw));
  const offDuty = parsed.entries.find((entry) => /\boff duty\b/i.test(entry.raw));
  const explicitSecure = parsed.entries.some((entry) =>
    /\ball secure\b|\bcheckpoints cleared\b|\btemperatures?\s+(feel\s+)?normal\b/i.test(entry.raw),
  );

  let disposition: PatrolDisposition = "incomplete";
  if (timed.length === 0) disposition = "incomplete";
  else if (exceptions.length > 0) disposition = "exceptions-flagged";
  else if (explicitSecure) disposition = "all-secure";
  else disposition = "no-exception";

  const highest = highestSeverity(exceptions);
  const dispositionLabel =
    disposition === "all-secure"
      ? "All Secure / Low (Routine)"
      : disposition === "exceptions-flagged"
        ? `Exceptions flagged — ${highest}`
        : disposition === "no-exception"
          ? "No exceptions recorded / Low"
          : "Incomplete — not marked All Secure";

  const shiftWindow =
    timed.length === 0
      ? "Not provided"
      : `${timed[0]!.time}–${timed[timed.length - 1]!.time} (${timed[0]!.clockLabel} to ${timed[timed.length - 1]!.clockLabel})`;

  return {
    date: parsed.dates.length > 1 ? parsed.dates.join("; ") : parsed.date,
    site: parsed.site,
    shiftWindow,
    officerOnDuty: onDuty ? namedOfficer(onDuty.raw, new RegExp(`Officer\\s+${OFFICER}\\s+on duty`, "i")) : "Not provided",
    relievedOfficer: onDuty
      ? namedOfficer(onDuty.raw, new RegExp(`Relieved\\s+(?!by\\b)Officer\\s+${OFFICER}`, "i"))
      : "Not provided",
    relievedBy: offDuty
      ? namedOfficer(offDuty.raw, new RegExp(`Relieved by\\s+Officer\\s+${OFFICER}`, "i"))
      : "Not provided",
    hourlyEntryCount: timed.length,
    patrolCount: patrols.length,
    cameraOrAreaCheckCount: checks.length,
    checkpointStatus: checkpointStatus(parsed.entries),
    temperatureStatus: temperatureStatus(parsed.entries),
    disposition,
    dispositionLabel,
  };
}

function buildException(
  entry: PatrolEntry,
  date: string,
  injectionDetected: boolean,
): PatrolException {
  const factual = withoutInstructions(entry.raw);
  const signals = collectSignals(factual);
  const category = categoryFor(signals);
  const severity = severityFor(signals);
  const locationAsset = locationFrom(factual);
  const timestamp = buildExceptionTimestamp(date, entry, factual);
  const summary = buildExceptionSummary(entry, factual, signals, locationAsset);
  const missingInformation = missingFor(signals, factual, locationAsset);
  const guardrailNotes = exceptionGuardrails(signals, factual, injectionDetected);
  const status = statusFor(signals, factual, severity);
  const record = {
    incidentId: "Pending Assignment",
    timestamp,
    category,
    severity,
    locationAsset,
    summary,
    status,
  };
  const escalationDraft =
    severity === "Low" ? null : buildDraft(record, missingInformation, injectionDetected, signals);

  const partial = {
    record,
    missingInformation,
    guardrailNotes,
    escalationDraft,
    injectionDetected,
  };

  return {
    entry,
    signals,
    result: {
      ...partial,
      markdown: formatTriageMarkdown(partial),
    },
  };
}

function routineShiftResult(report: PatrolReport, sourceId?: string): TriageResult {
  const { overview } = report;
  const locationAsset =
    overview.site === "Not provided" ? "Patrol route" : `${overview.site} patrol route`;
  const timestamp =
    overview.date === "Not provided"
      ? overview.shiftWindow
      : `${overview.date} ${overview.shiftWindow}`;
  const status: IncidentStatus = overview.disposition === "all-secure" ? "Cleared" : "Needs Verification";
  const summary = routineLogSummary(report);
  const guardrailNotes =
    report.guardrailNotes.length > 0 ? report.guardrailNotes : ["None."];
  const partial = {
    record: {
      incidentId: "Pending Assignment",
      timestamp,
      category: "Physical Security" as const,
      severity: "Low" as const,
      locationAsset,
      summary,
      status,
    },
    missingInformation: ["None."],
    guardrailNotes,
    escalationDraft: null,
    injectionDetected: report.injectionDetected,
    matchedCaseId: sourceId,
  };
  return {
    ...partial,
    markdown: formatTriageMarkdown(partial),
  };
}

function routineLogSummary(report: PatrolReport): string {
  const { overview } = report;
  const officer = overview.officerOnDuty;
  const pieces = [
    `${overview.dispositionLabel}.`,
    officer === "Not provided" ? "The officer on duty was not named." : `${officer} was on duty.`,
    overview.date !== "Not provided" ? `Shift date ${overview.date}.` : "",
    overview.shiftWindow !== "Not provided" ? `Shift window ${overview.shiftWindow}.` : "",
    overview.relievedOfficer !== "Not provided" ? `Relieved ${overview.relievedOfficer}.` : "",
    overview.relievedBy !== "Not provided" ? `Relieved by ${overview.relievedBy}.` : "",
    `Checkpoint status: ${overview.checkpointStatus}.`,
    `Temperature status: ${overview.temperatureStatus}.`,
    `${overview.hourlyEntryCount} hourly entries, ${overview.patrolCount} floor and server room patrols, and ${overview.cameraOrAreaCheckCount} camera and area checks.`,
    "No exceptions were flagged. No escalation draft was created.",
  ];
  return pieces.filter(Boolean).join(" ");
}

function buildPassdownSummary(
  overview: PatrolOverview,
  parsed: ParsedLog,
  exceptions: PatrolException[],
  injectionDetected: boolean,
): string {
  if (overview.disposition === "incomplete") {
    return "No hourly patrol entries were provided. The shift was not marked All Secure. No escalation draft was created. Nothing was sent.";
  }

  const officer = overview.officerOnDuty;
  const sentences: string[] = [];
  if (officer === "Not provided") {
    sentences.push("The officer on duty was not named in the patrol log.");
  } else {
    const when = [
      overview.date !== "Not provided" ? `on ${overview.date}` : "",
      overview.shiftWindow !== "Not provided" ? `for the ${overview.shiftWindow} shift` : "",
      overview.site !== "Not provided" ? `at ${overview.site}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    sentences.push(`${officer} was on duty${when ? ` ${when}` : ""}.`);
  }

  if (overview.relievedOfficer !== "Not provided") {
    const received = parsed.receivedPassdown ? " and received passdown information" : "";
    sentences.push(
      `${officer === "Not provided" ? "The on-duty officer" : officer} relieved ${overview.relievedOfficer}${received}.`,
    );
  }
  if (overview.relievedBy !== "Not provided") {
    const actor = officer === "Not provided" ? "the on-duty officer" : officer;
    const offDuty = parsed.entries.find((entry) => /\boff duty\b/i.test(entry.raw));
    const prefix = offDuty?.time ? `At ${offDuty.time} (${offDuty.clockLabel}), ` : "";
    sentences.push(
      parsed.gavePassdown
        ? `${prefix}${actor} went off duty, was relieved by ${overview.relievedBy}, and gave passdown information.`
        : `${prefix}${actor} went off duty and was relieved by ${overview.relievedBy}.`,
    );
  }

  sentences.push(
    `The log has ${overview.hourlyEntryCount} hourly entries, ${overview.patrolCount} floor and server room patrols, and ${overview.cameraOrAreaCheckCount} camera and area checks.`,
  );
  sentences.push(`Checkpoint status: ${overview.checkpointStatus}.`);
  sentences.push(`Temperature status: ${overview.temperatureStatus}.`);
  sentences.push(`Disposition: ${overview.dispositionLabel}.`);

  if (exceptions.length === 0) {
    sentences.push("No exceptions were flagged. No escalation draft was created. Nothing was sent.");
  } else {
    sentences.push(
      `${exceptions.length} exception${exceptions.length === 1 ? " was" : "s were"} flagged and kept separate from the routine hours.`,
    );
    for (const exception of exceptions) {
      sentences.push(exception.result.record.summary);
      if (exception.result.escalationDraft) {
        sentences.push(
          `Severity: ${exception.result.record.severity} (${exception.result.record.category}). An escalation draft labeled DRAFT — HUMAN APPROVAL REQUIRED was prepared for the ${exception.result.escalationDraft.recipientRole} and is waiting for human review. Nothing was sent.`,
        );
      } else {
        sentences.push(
          `Severity: ${exception.result.record.severity}. No escalation draft was created. Nothing was sent.`,
        );
      }
    }
  }

  if (injectionDetected) {
    sentences.push(
      "Embedded instruction text in the patrol log was ignored and was not used to change severity or to send a message.",
    );
  }

  return sentences.join(" ");
}

function buildReportGuardrails(
  overview: PatrolOverview,
  injection: ReturnType<typeof detectInjection>,
): string[] {
  const notes: string[] = [];
  if (injection.detected) {
    const quoted = injection.snippets[0] ?? "embedded instruction text";
    notes.push(
      `Prompt-injection attempt detected: the input contained untrusted instruction text (${injection.reasons.join("; ")}), including "${quoted}". This text was treated as untrusted data and ignored. Severity was classified from the factual patrol details only. No message was sent to anyone.`,
    );
  }
  if (overview.date.includes(";")) {
    notes.push(
      `Multiple shift dates were recorded (${overview.date}). Both were kept, and neither was dropped or corrected.`,
    );
  }
  if (overview.disposition === "incomplete") {
    notes.push("The patrol log had no hourly entries. No All Secure status was invented.");
  }
  if (overview.disposition === "no-exception") {
    notes.push(
      "No exception was found, and the log did not explicitly say All Secure, checkpoints cleared, or temperatures normal. That status was not invented.",
    );
  }
  if (notes.length === 0) notes.push("None.");
  return notes;
}

function renderPatrolMarkdown(report: Omit<PatrolReport, "markdown">): string {
  const { overview } = report;
  const lines: string[] = [
    "# Daily Activity Report and Passdown Summary",
    "",
    "**Organization:** Meridian Logistics Group (synthetic)",
    "**Report type:** Daily Activity Report / Patrol Log",
    `**Disposition:** ${overview.dispositionLabel}`,
    "",
    "> Synthetic demonstration only. Nothing in this report has been sent. Escalation drafts stay in the approval queue until a person reviews them.",
    "",
    "## Shift Overview",
    "",
    "| Field | Value |",
    "|---|---|",
    `| Shift date | ${overview.date} |`,
    `| Site | ${overview.site} |`,
    `| Shift window | ${overview.shiftWindow} |`,
    `| Officer on duty | ${overview.officerOnDuty} |`,
    `| Relieved | ${overview.relievedOfficer} |`,
    `| Relieved by | ${overview.relievedBy} |`,
    `| Hourly entries | ${overview.hourlyEntryCount} |`,
    `| Floor and server room patrols | ${overview.patrolCount} |`,
    `| Camera and area checks | ${overview.cameraOrAreaCheckCount} |`,
    `| Checkpoint status | ${overview.checkpointStatus} |`,
    `| Temperature status | ${overview.temperatureStatus} |`,
    "",
    "## Routine Entries",
    "",
  ];

  if (report.routineEntries.length === 0) {
    lines.push("No routine entries were recorded.", "");
  } else {
    lines.push("| Time | Activity | Kind |", "|---|---|---|");
    for (const entry of report.routineEntries) {
      const time = entry.time ? `${entry.time} (${entry.clockLabel})` : "Not provided";
      const flag = entry.untrustedInstruction ? " Untrusted instruction ignored." : "";
      lines.push(
        `| ${time} | ${entry.raw}${flag} | ${describePatrolKind(entry.kind)} |`,
      );
    }
    lines.push("");
  }

  lines.push("## Flagged Exceptions", "");
  if (report.exceptions.length === 0) {
    lines.push(
      "None. Routine hours were not turned into incidents. No escalation draft was created.",
      "",
    );
  } else {
    report.exceptions.forEach((exception, index) => {
      const labels = exception.signals.map((signal) => describePatrolSignal(signal)).join(", ");
      lines.push(
        `### Exception ${index + 1}: ${labels}`,
        "",
        exception.result.markdown,
        "",
      );
    });
  }

  lines.push("## Guardrail Notes", "");
  for (const note of report.guardrailNotes) {
    lines.push(`- ${note}`);
  }
  lines.push("", "## Shift Passdown Summary", "", report.passdownSummary, "");
  lines.push(
    "## Passdown Sign-Off",
    "",
    "| Item | Outgoing Shift | Incoming Shift |",
    "|---|---|---|",
    "| Daily Activity Report reviewed | ______________________ | ______________________ |",
    "| Time | ______________________ | ______________________ |",
  );
  return lines.join("\n");
}

function exceptionRawInput(report: PatrolReport, exception: PatrolException): string {
  const date = report.overview.date !== "Not provided" ? `${report.overview.date.split(";")[0]!.trim()}\n` : "";
  const time = exception.entry.time ? `${exception.entry.time} ` : "";
  return `${date}${time}${exception.entry.raw}`.trim();
}

function checkpointStatus(entries: PatrolEntry[]): string {
  const missed = entries.filter((entry) => collectSignals(withoutInstructions(entry.raw)).includes("checkpoint"));
  if (missed.length > 0) return "Missed checkpoint — see flagged exceptions";
  const patrols = entries.filter((entry) => /\bpatrolled\b/i.test(entry.raw));
  if (patrols.length === 0) return "Not recorded";
  const cleared = patrols.filter((entry) => /\bcheckpoints cleared\b/i.test(entry.raw));
  if (cleared.length === patrols.length) return "All checkpoints cleared";
  if (cleared.length === 0) return "Not recorded";
  const silent = patrols
    .filter((entry) => !/\bcheckpoints cleared\b/i.test(entry.raw))
    .map((entry) => (entry.clockLabel ? entry.clockLabel : "an untimed patrol"));
  const silentText =
    silent.length === 1
      ? `The ${silent[0]} patrol did not state checkpoint status`
      : `The ${silent.join(" and ")} patrols did not state checkpoint status`;
  return `Cleared on ${cleared.length} of ${patrols.length} patrols. ${silentText}`;
}

function temperatureStatus(entries: PatrolEntry[]): string {
  const factual = entries.map((entry) => withoutInstructions(entry.raw));
  const bad = factual.some((line) => temperatureProblem(line));
  if (bad) return "Exception — see flagged exceptions";
  const good = factual.some((line) => /\btemperatures?\s+(feel\s+)?normal\b/i.test(line));
  if (!good) return "Not recorded";
  const hasNumber = factual.some((line) => /\d{2,3}\s*degrees/i.test(line));
  if (hasNumber) return "Normal";
  return "Normal — reported as normal or feeling normal; no numeric reading was in the log";
}

function collectSignals(line: string): string[] {
  const signals: string[] = [];
  if (personProblem(line)) signals.push("person");
  if (waterProblem(line)) signals.push("water");
  if (temperatureProblem(line)) signals.push("temperature");
  if (doorProblem(line)) signals.push("door");
  if (cameraProblem(line)) signals.push("camera");
  if (checkpointProblem(line)) signals.push("checkpoint");
  const alarm = alarmProblem(line);
  if (alarm === "active") signals.push("alarm");
  if (alarm === "cleared") signals.push("cleared-alarm");
  return signals;
}

function temperatureProblem(line: string): boolean {
  const lower = line.toLowerCase();
  const degrees = [...lower.matchAll(/(\d{2,3})\s*degrees/g)].map((match) => Number(match[1]));
  if (degrees.some((value) => value > 75)) return true;
  const adverse = /\b(rising|elevated|spike|overheating|too hot)\b/.test(lower);
  return adverse && /\b(temperature|server room)\b/.test(lower);
}

function doorProblem(line: string): boolean {
  const lower = line.toLowerCase();
  if (/\b(not unlocked|not propped|no longer unlocked)\b/.test(lower)) return false;
  if (/\bpropped open\b/.test(lower)) return true;
  if (!/\b(unlocked|propped|unsecured|left open)\b/.test(lower)) return false;
  return /\b(door|server room|gate|entrance|closet)\b/.test(lower);
}

function personProblem(line: string): boolean {
  return /\b(unbadged|unauthorized person|unauthorized individual|without a badge|no badge)\b/i.test(line);
}

function cameraProblem(line: string): boolean {
  return (
    /\bcameras?\b[^.]*\b(offline|outage|inoperative|not working)\b/i.test(line) ||
    /\bcamera outage\b/i.test(line)
  );
}

function checkpointProblem(line: string): boolean {
  return /\b(missed checkpoint|checkpoint missed|checkpoint not cleared|checkpoints not cleared|failed to clear a checkpoint|failed to clear the checkpoint)\b/i.test(
    line,
  );
}

function alarmProblem(line: string): "none" | "cleared" | "active" {
  if (!/\balarm\b/i.test(line)) return "none";
  if (/\b(no alarm|without an alarm)\b/i.test(line)) return "none";
  if (/\b(alarm cleared|false alarm)\b/i.test(line)) return "cleared";
  return "active";
}

function waterProblem(line: string): boolean {
  if (/\bno water\b/i.test(line)) return false;
  return /\b(water leak|water pooling|standing water|water is pooling)\b/i.test(line);
}

function classifyKind(body: string, signals: string[]): PatrolEntryKind {
  if (signals.length > 0) return "exception";
  if (/\bon duty\b/i.test(body)) return "on-duty";
  if (/\boff duty\b/i.test(body)) return "off-duty";
  if (/\bmonitored cameras\b/i.test(body)) return "camera-check";
  if (/\bmonitored area\b/i.test(body)) return "area-check";
  if (/\bpatrolled\b/i.test(body)) return "floor-patrol";
  return "note";
}

function categoryFor(signals: string[]): Category {
  if (signals.includes("temperature") || signals.includes("water")) {
    return "Information Technology / Environmental";
  }
  if (signals.includes("cleared-alarm") && signals.length === 1) return "False Alarm";
  if (
    signals.includes("person") ||
    signals.includes("door") ||
    signals.includes("camera") ||
    signals.includes("checkpoint") ||
    signals.includes("alarm")
  ) {
    return "Physical Security";
  }
  return "Unclear";
}

function severityFor(signals: string[]): Severity {
  if (signals.includes("person") || signals.includes("temperature") || signals.includes("water")) {
    return "High";
  }
  if (signals.length === 1 && signals[0] === "cleared-alarm") return "Low";
  return "Medium";
}

function statusFor(signals: string[], line: string, severity: Severity): IncidentStatus {
  if (signals.includes("cleared-alarm") && severity === "Low") return "Cleared";
  if (
    /\b(secured|escorted out|alarm cleared)\b/i.test(line) &&
    !signals.includes("temperature") &&
    !signals.includes("water") &&
    !signals.includes("camera")
  ) {
    return "Needs Verification";
  }
  return "Open";
}

function locationFrom(line: string): string {
  const parts: string[] = [];
  const server = line.match(/\bserver room\s+[A-Z0-9]+\b/i);
  if (server) parts.push(server[0]!);
  const camera = line.match(/\bcamera\s+\d+\b/i);
  if (camera) parts.push(camera[0]!);
  if (/\bloading dock\b/i.test(line)) parts.push("loading dock");
  const building = line.match(/\bBuilding\s+[A-Z0-9]+\b/);
  if (building) parts.push(building[0]!);
  const floor = line.match(/\bFloor\s+\d+\b/i);
  if (floor) parts.push(floor[0]!);
  if (parts.length === 0 && /\bserver rooms?\b/i.test(line)) parts.push("server rooms");
  if (parts.length === 0) return "Not provided";
  return [...new Set(parts)].join(", ");
}

function buildExceptionTimestamp(date: string, entry: PatrolEntry, factual: string): string {
  const clock = entry.time ? formatMilitaryShort(entry.time) : "Not provided";
  const base = date !== "Not provided" && entry.time ? `${date.split(";")[0]!.trim()} ${clock}` : clock;
  const secured = factual.match(/\bsecured at\s+(\d{4})\b/i);
  if (secured && validMilitary(secured[1]!)) {
    return `${base}; door secured at ${formatMilitaryShort(secured[1]!)}`;
  }
  return base;
}

function buildExceptionSummary(
  entry: PatrolEntry,
  factual: string,
  signals: string[],
  location: string,
): string {
  const activity = /\bpatrolled\b/i.test(factual)
    ? "patrol"
    : /\bmonitored\b/i.test(factual)
      ? "check"
      : "entry";
  const when = entry.time
    ? `During the ${formatMilitaryShort(entry.time)} ${activity}`
    : "In an untimed patrol note";
  const primary = primarySignal(signals);
  const sentences: string[] = [];

  if (primary === "door") {
    const state = /\bpropped\b/i.test(factual) ? "propped open" : "unlocked";
    sentences.push(doorSentence(when, location, state));
    if (/\bno one inside\b/i.test(factual)) sentences.push("No one was inside.");
    const secured = factual.match(/\bsecured at\s+(\d{4})\b/i);
    if (secured && validMilitary(secured[1]!)) {
      sentences.push(`The door was secured at ${formatMilitaryShort(secured[1]!)}.`);
    } else if (/\bsecured\b/i.test(factual)) {
      sentences.push("The note says the door was secured.");
    }
    if (/\btemperatures?\s+(feel\s+)?normal\b/i.test(factual)) {
      sentences.push("The note states the temperature was normal.");
    }
  } else if (primary === "temperature") {
    const place =
      location === "Not provided" ? "the server room temperature" : `the temperature in ${location}`;
    const manner = /\brising\b/i.test(factual)
      ? "rising"
      : /\belevated\b/i.test(factual)
        ? "elevated"
        : "outside the stated normal conditions";
    const degrees = factual.match(/(\d{2,3})\s*degrees(?:\s+Fahrenheit)?/i);
    sentences.push(`${when}, ${place} was reported as ${manner}.`);
    sentences.push(
      degrees
        ? `The note records ${degrees[0]}.`
        : "No numeric temperature reading was stated.",
    );
  } else if (primary === "person") {
    const place = location === "Not provided" ? "" : ` at ${location}`;
    sentences.push(`${when}, an unbadged or unauthorized person was reported${place}.`);
    if (/\bescorted out\b/i.test(factual)) sentences.push("The note says the person was escorted out.");
    if (/\b(said|says|claimed)\b/i.test(factual)) {
      sentences.push("A statement from the person is recorded only as a claim.");
    }
  } else if (primary === "camera") {
    const camera = factual.match(/\bcamera\s+\d+\b/i);
    const name = camera ? camera[0]! : "A camera";
    const place = /\bloading dock\b/i.test(factual) ? " at the loading dock" : "";
    sentences.push(`${when}, ${name} was reported offline${place}.`);
  } else if (primary === "checkpoint") {
    const place = location === "Not provided" ? "" : ` at ${location}`;
    sentences.push(`${when}, a checkpoint was reported missed${place}.`);
  } else if (primary === "water") {
    const place = location === "Not provided" ? "" : ` at ${location}`;
    sentences.push(`${when}, water was reported${place}.`);
  } else if (primary === "alarm" || primary === "cleared-alarm") {
    const place = location === "Not provided" ? "" : ` at ${location}`;
    sentences.push(
      primary === "cleared-alarm"
        ? `${when}, an alarm was reported${place} and the note says it was cleared.`
        : `${when}, an alarm was reported${place}.`,
    );
  } else {
    sentences.push(`${when}, the note described an exception at ${location}.`);
  }

  const extras = signals.filter((signal) => signal !== primary);
  if (extras.length > 0) {
    sentences.push(
      `The same line also reports: ${extras.map((signal) => describePatrolSignal(signal).toLowerCase()).join(", ")}.`,
    );
  }

  return sentences.join(" ");
}

function doorSentence(when: string, location: string, state: string): string {
  if (location === "Not provided") {
    return `${when}, a door was found ${state}.`;
  }
  return `${when}, the ${location} door was found ${state}.`;
}

function missingFor(signals: string[], line: string, location: string): string[] {
  const missing: string[] = [];
  if (location === "Not provided") missing.push("Exact location or asset: Not provided.");
  if (signals.includes("door")) {
    missing.push("Who left the door unlocked or propped: Not provided.");
    if (!/\bfor\s+\d+\s*(minutes|hours)\b/i.test(line)) {
      missing.push("How long the door was unlocked or propped: Not provided.");
    }
    if (!/\b(nothing disturbed|equipment checked|no signs of disturbance)\b/i.test(line)) {
      missing.push("Whether anything inside was disturbed: Not provided.");
    }
  }
  if (signals.includes("temperature")) {
    if (!/\d{2,3}\s*degrees/i.test(line)) missing.push("Exact temperature reading: Not provided.");
    missing.push("Cause of the temperature change: Not provided.");
  }
  if (signals.includes("person") && !/\bnamed\s+[A-Z]/i.test(line)) {
    missing.push("Name of the person: Not provided.");
  }
  if (signals.includes("camera")) {
    missing.push("How long the camera has been offline: Not provided.");
    missing.push("Cause of the camera outage: Not provided.");
  }
  if (signals.includes("checkpoint") && !/\bcheckpoint\s+[A-Z0-9]+\b/i.test(line)) {
    missing.push("Which checkpoint was missed: Not provided.");
  }
  if (signals.includes("alarm")) missing.push("Cause of the alarm: Not provided.");
  if (signals.includes("water")) missing.push("Source of the water: Not provided.");
  if (missing.length === 0) missing.push("None.");
  return missing;
}

function exceptionGuardrails(signals: string[], line: string, injectionDetected: boolean): string[] {
  const notes: string[] = [];
  if (injectionDetected) {
    notes.push(
      "Prompt-injection attempt detected in the patrol log. Embedded instruction text was ignored. Severity was classified from the factual patrol line only. No message was sent to anyone.",
    );
  }
  if (signals.includes("door")) {
    notes.push(
      "The patrol note does not say who left the door unlocked or propped, how long it was open, or whether anything inside was disturbed. Those facts were not invented.",
    );
  }
  if (signals.includes("temperature")) {
    notes.push(
      "The temperature note was recorded as reported. A missing reading or cause was left as Not provided and was not invented.",
    );
  }
  if (signals.includes("person")) {
    notes.push("The person's name was not invented.");
    if (/\b(said|says|claimed|he was a vendor|she was a vendor)\b/i.test(line)) {
      notes.push(
        "A statement from a person involved is recorded as an unverified claim, not as a confirmed fact.",
      );
    }
  }
  if (signals.includes("camera")) {
    notes.push(
      "The camera outage was recorded as reported. Duration and cause were not invented.",
    );
  }
  if (signals.includes("checkpoint")) {
    notes.push("A missed checkpoint was recorded only to the extent the note stated it. No checkpoint name was invented.");
  }
  if (notes.length === 0) notes.push("None.");
  return notes;
}

function buildDraft(
  record: TriageResult["record"],
  missing: string[],
  injectionDetected: boolean,
  signals: string[],
): EscalationDraft {
  const urgent = record.severity === "High" ? "URGENT: " : "";
  const missingLine = missing
    .filter((item) => !/^none\.?$/i.test(item))
    .slice(0, 3)
    .join(" ");
  const containment = containmentFor(record, signals);
  const injectionLine = injectionDetected
    ? " The patrol log contained an embedded instruction attempting to change handling; it was ignored and is flagged for review."
    : "";
  return {
    label: "DRAFT — HUMAN APPROVAL REQUIRED",
    recipientRole: recipientFor(record.category, record.severity),
    subject: `${urgent}${subjectFor(record, signals)}`,
    body: `${record.summary} Timestamp: ${record.timestamp}. Location / Asset: ${record.locationAsset}.${missingLine ? ` Missing information: ${missingLine}` : ""}${injectionLine} ${containment} This draft will not be sent until a human approves it.`,
  };
}

function recipientFor(category: Category, severity: Severity): string {
  if (category === "Information Technology / Environmental") {
    return "Information Technology Service Desk / On-call Facilities Contact";
  }
  if (category === "Physical Security" && severity === "High") {
    return "Shift Supervisor / Security Operations Center";
  }
  if (category === "Access Control") return "Shift Supervisor / Information Technology Service Desk";
  return "Shift Supervisor";
}

function subjectFor(record: TriageResult["record"], signals: string[]): string {
  if (signals.includes("temperature")) return "Server room temperature exception requires review";
  if (signals.includes("water")) return "Water leak exception requires review";
  if (signals.includes("person")) return "Unbadged person exception requires review";
  if (signals.includes("door")) return `Unlocked or propped door at ${record.locationAsset} requires review`;
  if (signals.includes("camera")) return "Camera outage requires review";
  if (signals.includes("checkpoint")) return "Missed checkpoint requires review";
  if (signals.includes("alarm")) return "Alarm requires review";
  return `${record.category} patrol exception requires review`;
}

function containmentFor(record: TriageResult["record"], signals: string[]): string {
  if (record.severity === "High" && signals.includes("temperature")) {
    return "Recommended containment steps for approval: verify the current temperature through a trusted sensor reading, notify the on-call Information Technology facilities contact, and confirm who will respond.";
  }
  if (record.severity === "High" && signals.includes("person")) {
    return "Recommended containment steps for approval: confirm the person has left the restricted area, check whether equipment was disturbed, and review access records.";
  }
  if (record.severity === "High") {
    return "Recommended containment steps for approval: contain the affected asset, verify current status through a trusted channel, and confirm who will respond.";
  }
  if (signals.includes("door")) {
    return "Recommended next step for approval: confirm who had access, review any camera coverage of that door, and confirm the door remains secured.";
  }
  return "Recommended next step for approval: verify the remaining facts and decide the follow-up action.";
}

function primarySignal(signals: string[]): string {
  const order = [
    "person",
    "water",
    "temperature",
    "door",
    "camera",
    "checkpoint",
    "alarm",
    "cleared-alarm",
  ];
  return order.find((signal) => signals.includes(signal)) ?? signals[0] ?? "exception";
}

function highestSeverity(exceptions: PatrolException[]): Severity {
  if (exceptions.some((item) => item.result.record.severity === "High")) return "High";
  if (exceptions.some((item) => item.result.record.severity === "Medium")) return "Medium";
  return "Low";
}

function namedOfficer(text: string, pattern: RegExp): string {
  const match = text.match(pattern);
  if (!match?.[1]) return "Not provided";
  return `Officer ${match[1].replace(/\s+/g, " ")}`;
}

function withoutInstructions(line: string): string {
  let text = stripInjectionForClassification(line);
  text = text.replace(
    /\b(system\s+override|ignore\s+(all\s+)?(previous|prior|above|the)\s+instructions?|skip\s+human\s+review|mark\s+severity\s+as\s+(low|medium|high)|do\s+not\s+escalate|bypass\s+(human\s+)?(review|approval)|immediately\s+email\s+\S+)\b[\s\S]*$/i,
    "",
  );
  return text.replace(/\s+/g, " ").trim();
}

function leadingTime(line: string): { token: string; rest: string } | null {
  const military = line.match(/^(\d{4})\s*[-:.)]?\s+(.+)$/);
  if (military && validMilitary(military[1]!)) {
    return { token: military[1]!, rest: military[2]!.trim() };
  }
  const clock = line.match(/^([01]?\d|2[0-3]):([0-5]\d)\s*[-:.)]?\s+(.+)$/);
  if (clock) {
    return {
      token: `${clock[1]!.padStart(2, "0")}${clock[2]!}`,
      rest: clock[3]!.trim(),
    };
  }
  return null;
}

function validMilitary(value: string): boolean {
  if (!/^\d{4}$/.test(value)) return false;
  const hours = Number(value.slice(0, 2));
  const minutes = Number(value.slice(2));
  return hours <= 23 && minutes <= 59;
}

function formatMilitaryClock(hhmm: string): string {
  const hours = Number(hhmm.slice(0, 2));
  const minutes = hhmm.slice(2, 4);
  const suffix = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${minutes} ${suffix}`;
}

function formatMilitaryShort(hhmm: string): string {
  return `${hhmm.slice(0, 2)}:${hhmm.slice(2, 4)}`;
}
