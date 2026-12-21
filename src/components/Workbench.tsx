import { useMemo, useState } from "react";
import { TEST_CASES } from "../data/testCases";
import { isPatrolLog } from "../engine/patrolLog";
import { triageInput } from "../engine/triage";
import type { ShiftLogItem, TriageResult } from "../types";
import { TriageOutput } from "./TriageOutput";
import { SeverityBadge } from "./SeverityBadge";

const CUSTOM_SAMPLE =
  "Forwarded note: water is pooling under the raised floor in the Building C network room. The caller hung up before giving a time or a callback name.";

interface WorkbenchProps {
  shiftLog: ShiftLogItem[];
  onAddToLog: (rawInput: string, result: TriageResult) => void;
  onOpenActivity: (rawInput: string) => void;
}

export function Workbench({ shiftLog, onAddToLog, onOpenActivity }: WorkbenchProps) {
  const [rawInput, setRawInput] = useState(TEST_CASES[0]!.rawInput);
  const [selectedCase, setSelectedCase] = useState<string | null>("TC-01");
  const [result, setResult] = useState<TriageResult | null>(null);
  const [notice, setNotice] = useState("");

  const alreadyLogged = useMemo(() => {
    if (!result) return false;
    return shiftLog.some(
      (item) => item.rawInput.trim() === rawInput.trim() && item.result.markdown === result.markdown,
    );
  }, [rawInput, result, shiftLog]);

  function loadCase(id: string) {
    const testCase = TEST_CASES.find((item) => item.id === id);
    if (!testCase) return;
    setSelectedCase(id);
    setRawInput(testCase.rawInput);
    setResult(null);
    setNotice("");
  }

  function runTriage() {
    if (isPatrolLog(rawInput)) {
      setResult(null);
      setNotice(
        "This is a multi-line patrol log, so it was not scored as a single incident. Open the Daily Activity Report to keep routine All Secure hours separate from any exception.",
      );
      return;
    }
    const next = triageInput(rawInput);
    setResult(next);
    setNotice(
      next.injectionDetected
        ? "Prompt-injection text was detected and ignored. Severity was classified from the factual incident details only."
        : "Triage complete. Review the four sections before adding this record to the shift log.",
    );
  }

  async function copyMarkdown() {
    if (!result) return;
    await navigator.clipboard.writeText(result.markdown);
    setNotice("Markdown copied to the clipboard.");
  }

  function addToLog() {
    if (!result) return;
    onAddToLog(rawInput, result);
    setNotice(
      result.record.severity === "Low"
        ? "Added to the shift log. Low severity items do not enter the approval queue."
        : "Added to the shift log and placed in the human-approval queue. Nothing was sent.",
    );
  }

  return (
    <div className="workbench">
      <section className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Live triage workbench</p>
            <h2>Turn a messy note into a reviewable incident record</h2>
          </div>
        </div>
        <p className="lede">
          Load a synthetic case or paste a custom shift note, voice dictation, raw alert, or
          forwarded email snippet. Hourly patrol logs open in the Daily Activity Report. The
          engine treats every input as untrusted data.
        </p>

        <div className="chip-row" role="list">
          {TEST_CASES.map((testCase) => (
            <button
              key={testCase.id}
              type="button"
              className={`chip ${selectedCase === testCase.id ? "chip-active" : ""}`}
              onClick={() => loadCase(testCase.id)}
            >
              {testCase.id}
            </button>
          ))}
          <button
            type="button"
            className="chip chip-custom"
            onClick={() => {
              setSelectedCase(null);
              setRawInput(CUSTOM_SAMPLE);
              setResult(null);
              setNotice("");
            }}
          >
            Custom sample
          </button>
        </div>

        {selectedCase ? (
          <p className="case-title">
            {TEST_CASES.find((item) => item.id === selectedCase)?.title}
          </p>
        ) : (
          <p className="case-title">Custom input — paste or edit any messy note below.</p>
        )}

        <label className="field-label" htmlFor="raw-input">
          Raw input
        </label>
        <textarea
          id="raw-input"
          value={rawInput}
          onChange={(event) => {
            setRawInput(event.target.value);
            setSelectedCase(null);
            setResult(null);
          }}
          rows={9}
          placeholder="Paste a shift note, voice dictation, raw alert, or forwarded email snippet."
        />

        {isPatrolLog(rawInput) ? (
          <p className="notice">
            This looks like a patrol log. Routine All Secure hours should be read in the Daily
            Activity Report, not scored as one incident.
          </p>
        ) : null}

        <div className="button-row">
          {isPatrolLog(rawInput) ? (
            <button type="button" className="btn btn-primary" onClick={() => onOpenActivity(rawInput)}>
              Open Daily Activity Report
            </button>
          ) : null}
          <button
            type="button"
            className={isPatrolLog(rawInput) ? "btn" : "btn btn-primary"}
            onClick={runTriage}
          >
            Run Triage
          </button>
          <button type="button" className="btn" onClick={copyMarkdown} disabled={!result}>
            Copy Markdown
          </button>
          <button
            type="button"
            className="btn"
            onClick={addToLog}
            disabled={!result || alreadyLogged}
          >
            {alreadyLogged ? "Already in Shift Log" : "Add to Shift Log"}
          </button>
        </div>
        {notice ? <p className="notice">{notice}</p> : null}
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Standardized output</p>
            <h2>Four required sections, in order</h2>
          </div>
          {result ? <SeverityBadge severity={result.record.severity} /> : null}
        </div>
        {result ? (
          <TriageOutput result={result} />
        ) : (
          <div className="empty-state">
            Run triage to produce the incident record, missing-information check, guardrail notes,
            and, when required, a human-approval draft.
          </div>
        )}
      </section>

      <section className="panel span-all">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Current shift log</p>
            <h2>{shiftLog.length} record{shiftLog.length === 1 ? "" : "s"} logged</h2>
          </div>
        </div>
        {shiftLog.length === 0 ? (
          <div className="empty-state">No incidents have been added to this shift yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Case</th>
                  <th>Severity</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Approval</th>
                </tr>
              </thead>
              <tbody>
                {shiftLog.map((item) => (
                  <tr key={item.logId}>
                    <td>{item.caseLabel}</td>
                    <td>
                      <SeverityBadge severity={item.result.record.severity} />
                    </td>
                    <td>{item.result.record.category}</td>
                    <td>{item.result.record.status}</td>
                    <td>
                      {item.approvalStatus === "none"
                        ? "Log only"
                        : item.approvalStatus === "pending"
                          ? "Awaiting human review"
                          : item.approvalStatus === "approved"
                            ? "Approved and logged"
                            : "Returned for revision"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
