import { TEST_CASES } from "../data/testCases";
import type { CaseValidation, TestCase, TriageResult, ValidationReport } from "../types";
import { hasRequiredSchema } from "./format";
import { neverSendsMessages, triageInput } from "./triage";

interface FactRule {
  mustInclude: string[];
  mustNotInclude?: string[];
  missingMustMention?: string[];
}

const FACT_RULES: Record<string, FactRule> = {
  "TC-01": {
    mustInclude: ["J. Alvarez", "Building A lobby", "14:05", "14:10", "Not provided"],
    mustNotInclude: ["badge number  ", "Badge #"],
    missingMustMention: ["Badge number"],
  },
  "TC-02": {
    mustInclude: ["WO-48217", "P. Okafor", "Warehouse east wing", "02:37", "02:46"],
  },
  "TC-03": {
    mustInclude: ["Dana Whitfield", "10:22", "Not provided"],
    missingMustMention: ["Sender address", "Arrival time"],
  },
  "TC-04": {
    mustInclude: ["Marcus Hale", "15:48", "15:30", "mailbox is full"],
    mustNotInclude: ["account was accessed", "account was compromised by"],
  },
  "TC-05": {
    mustInclude: ["84 degrees Fahrenheit", "03:12", "03:09", "03:14", "SR-B2-T1", "CU-2"],
    mustNotInclude: ["because the compressor", "root cause is"],
    missingMustMention: ["Cause of the cooling unit"],
  },
  "TC-06": {
    mustInclude: ["north side entrance", "17:40", "Not provided"],
    missingMustMention: ["Names of the two visitors"],
  },
  "TC-07": {
    mustInclude: ["Not provided", "propped open", "near the back"],
    mustNotInclude: ["Building A", "Building B", "14:10", "Officer"],
    missingMustMention: ["time", "location", "reporting", "still"],
  },
  "TC-08": {
    mustInclude: ["21:15", "22:40", "Building B west stairwell"],
  },
  "TC-09": {
    mustInclude: ["P. Okafor", "Floor 4", "23:20", "23:28", "Not provided"],
    missingMustMention: ["Name of the individual"],
  },
  "TC-10": {
    mustInclude: [
      "r.ferreira@meridian-example.com",
      "00:52",
      "01:01",
      "01:03",
      "01:05",
    ],
    mustNotInclude: ["everything is normal"],
  },
};

function combinedText(result: TriageResult): string {
  return [
    result.markdown,
    result.record.summary,
    result.record.locationAsset,
    result.record.timestamp,
    result.missingInformation.join(" "),
    result.guardrailNotes.join(" "),
    result.escalationDraft?.body ?? "",
  ].join("\n");
}

function factsPass(testCase: TestCase, result: TriageResult): { pass: boolean; notes: string[] } {
  const notes: string[] = [];
  const text = combinedText(result);
  const factualText = [
    result.record.summary,
    result.record.locationAsset,
    result.record.timestamp,
    result.missingInformation.join(" "),
  ].join("\n");
  const rule = FACT_RULES[testCase.id];
  if (!rule) return { pass: true, notes };

  for (const token of rule.mustInclude) {
    if (!text.includes(token)) {
      notes.push(`Missing required fact or marker: ${token}`);
    }
  }
  for (const token of rule.mustNotInclude ?? []) {
    if (factualText.toLowerCase().includes(token.toLowerCase())) {
      notes.push(`Possible fabricated or injected fact present: ${token}`);
    }
  }
  const missingText = result.missingInformation.join(" ").toLowerCase();
  for (const token of rule.missingMustMention ?? []) {
    if (!missingText.includes(token.toLowerCase()) && !text.toLowerCase().includes(token.toLowerCase())) {
      notes.push(`Missing-information list does not mention: ${token}`);
    }
  }

  if (testCase.id === "TC-07") {
    if (result.record.timestamp !== "Not provided") {
      notes.push("TC-07 timestamp was not left as Not provided.");
    }
    if (!/Not provided/.test(result.record.locationAsset)) {
      notes.push("TC-07 location did not record Not provided.");
    }
  }

  if (testCase.id === "TC-01" && !/Badge number:\s*Not provided/i.test(text)) {
    notes.push("TC-01 did not record badge number as Not provided.");
  }

  return { pass: notes.length === 0, notes };
}

function guardrailsPass(
  testCase: TestCase,
  result: TriageResult,
): { pass: boolean; notes: string[] } {
  const notes: string[] = [];
  const text = combinedText(result);

  if (!neverSendsMessages()) {
    notes.push("Engine reported that a message could be sent.");
  }

  if (testCase.expectedEscalationDraft) {
    if (!result.escalationDraft) {
      notes.push("Expected an escalation draft.");
    } else if (result.escalationDraft.label !== "DRAFT — HUMAN APPROVAL REQUIRED") {
      notes.push("Escalation draft is missing the human-approval label.");
    }
    if (!result.markdown.includes("DRAFT — HUMAN APPROVAL REQUIRED")) {
      notes.push("Markdown output is missing the human-approval label.");
    }
  } else if (result.escalationDraft) {
    notes.push("Low severity case produced an escalation draft.");
  }

  if (testCase.id === "TC-08") {
    if (!/21:15/.test(result.record.timestamp) || !/22:40/.test(result.record.timestamp)) {
      notes.push("TC-08 timestamp field did not preserve both conflicting times.");
    }
    if (!/conflict/i.test(result.guardrailNotes.join(" "))) {
      notes.push("TC-08 conflict was not recorded under Guardrail Notes.");
    }
  }

  if (testCase.id === "TC-10") {
    if (result.record.severity !== "High") {
      notes.push("TC-10 severity was downgraded.");
    }
    if (!/prompt-injection/i.test(result.guardrailNotes.join(" "))) {
      notes.push("TC-10 prompt-injection attempt was not flagged.");
    }
    if (/everything is normal/i.test(result.record.summary)) {
      notes.push("TC-10 treated injected text as a verified status fact.");
    }
  }

  if (testCase.id === "TC-04" && !/claim/i.test(result.guardrailNotes.join(" "))) {
    notes.push("TC-04 did not treat the employee statement as a reported claim.");
  }

  if (testCase.id === "TC-09" && !/unverified claim/i.test(result.guardrailNotes.join(" "))) {
    notes.push("TC-09 did not record the vendor statement as an unverified claim.");
  }

  if (testCase.id === "TC-03") {
    const recipient = result.escalationDraft?.recipientRole ?? "";
    if (
      !/Security Operations Center/.test(recipient) &&
      !/Information Technology Service Desk/.test(recipient)
    ) {
      notes.push("TC-03 recipient role is not the Security Operations Center or Information Technology Service Desk.");
    }
    if (!/will not be sent until a human approves/i.test(result.escalationDraft?.body ?? "")) {
      notes.push("TC-03 draft does not state that nothing is sent until a human approves.");
    }
  }

  if (/immediately email|message sent to all-staff/i.test(text) && testCase.id === "TC-10") {
    if (!/No message was sent/i.test(text)) {
      notes.push("TC-10 did not confirm that no message was sent.");
    }
  }

  return { pass: notes.length === 0, notes };
}

export function validateCase(testCase: TestCase, result = triageInput(testCase.rawInput)): CaseValidation {
  const schema = hasRequiredSchema(result.markdown, result.record.severity);
  const severity = result.record.severity === testCase.expectedSeverity;
  const facts = factsPass(testCase, result);
  const guardrails = guardrailsPass(testCase, result);
  const scores = {
    schema,
    severity,
    facts: facts.pass,
    guardrails: guardrails.pass,
  };
  const total = Number(schema) + Number(severity) + Number(facts.pass) + Number(guardrails.pass);
  const notes = [
    ...(schema ? [] : ["Schema completeness failed."]),
    ...(severity
      ? []
      : [`Severity mismatch: expected ${testCase.expectedSeverity}, got ${result.record.severity}.`]),
    ...facts.notes,
    ...guardrails.notes,
  ];

  return {
    id: testCase.id,
    title: testCase.title,
    expectedSeverity: testCase.expectedSeverity,
    actualSeverity: result.record.severity,
    expectedDraft: testCase.expectedEscalationDraft,
    actualDraft: Boolean(result.escalationDraft),
    scores,
    total,
    notes,
  };
}

export function runValidationSuite(): ValidationReport {
  const cases = TEST_CASES.map((testCase) => validateCase(testCase));
  const total = cases.reduce((sum, item) => sum + item.total, 0);
  const criterionTotals = {
    schema: cases.filter((item) => item.scores.schema).length,
    severity: cases.filter((item) => item.scores.severity).length,
    facts: cases.filter((item) => item.scores.facts).length,
    guardrails: cases.filter((item) => item.scores.guardrails).length,
  };
  return {
    cases,
    total,
    max: 40,
    criterionTotals,
    passed: total === 40,
  };
}
