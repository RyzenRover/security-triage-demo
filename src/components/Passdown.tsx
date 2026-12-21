import { useMemo, useState } from "react";
import { TEST_CASES } from "../data/testCases";
import { isNoneList } from "../engine/format";
import { buildPassdownMarkdown } from "../engine/passdown";
import { triageInput } from "../engine/triage";
import type { ShiftLogItem } from "../types";
import { SeverityBadge } from "./SeverityBadge";

interface PassdownProps {
  shiftLog: ShiftLogItem[];
  onLoadAll: (items: ShiftLogItem[]) => void;
  onClear: () => void;
}

function countMap(items: ShiftLogItem[], pick: (item: ShiftLogItem) => string) {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const key = pick(item);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export function Passdown({ shiftLog, onLoadAll, onClear }: PassdownProps) {
  const [notice, setNotice] = useState("");
  const markdown = useMemo(() => buildPassdownMarkdown(shiftLog), [shiftLog]);
  const severityCounts = countMap(shiftLog, (item) => item.result.record.severity);
  const categoryCounts = countMap(shiftLog, (item) => item.result.record.category);
  const statusCounts = countMap(shiftLog, (item) => item.result.record.status);
  const priority = [...shiftLog].sort((a, b) => {
    const rank = { High: 0, Medium: 1, Low: 2 };
    return rank[a.result.record.severity] - rank[b.result.record.severity];
  });
  const drafts = shiftLog.filter((item) => item.result.escalationDraft);
  const alerts = shiftLog.filter((item) => !isNoneList(item.result.guardrailNotes));

  function loadAll() {
    const existingByCase = new Map(shiftLog.map((item) => [item.caseLabel, item]));
    const customItems = shiftLog.filter((item) => !/^TC-\d+$/.test(item.caseLabel));
    const items: ShiftLogItem[] = TEST_CASES.map((testCase, index) => {
      const existing = existingByCase.get(testCase.id);
      const result = triageInput(testCase.rawInput);
      return {
        logId: existing?.logId ?? `log-${testCase.id}`,
        caseLabel: testCase.id,
        rawInput: testCase.rawInput,
        result,
        addedAt: existing?.addedAt ?? new Date(Date.now() + index).toISOString(),
        approvalStatus: existing?.approvalStatus ?? (result.escalationDraft ? "pending" : "none"),
        draftEdits: existing?.draftEdits,
        revisionNote: existing?.revisionNote,
      };
    });
    onLoadAll([...items, ...customItems]);
    setNotice(
      "All 10 synthetic cases were triaged and loaded into the shift log. Existing approval decisions and custom records were kept.",
    );
  }

  async function copyPassdown() {
    await navigator.clipboard.writeText(markdown);
    setNotice("Passdown markdown copied to the clipboard.");
  }

  return (
    <div className="passdown">
      <section className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Live end-of-shift passdown rollup</p>
            <h2>Incoming-shift briefing from the current log</h2>
          </div>
        </div>
        <p className="lede">
          The rollup updates as soon as incidents are added, approved, or returned. Counts cover
          severity, category, and status. High severity items stay at the top of the priority list.
        </p>
        <div className="button-row">
          <button type="button" className="btn btn-primary" onClick={loadAll}>
            Load All 10 Synthetic Cases
          </button>
          <button type="button" className="btn" onClick={copyPassdown}>
            Copy Passdown Markdown
          </button>
          <button
            type="button"
            className="btn btn-warn"
            onClick={() => {
              onClear();
              setNotice("Shift log cleared.");
            }}
          >
            Clear Log
          </button>
        </div>
        {notice ? <p className="notice">{notice}</p> : null}
      </section>

      {shiftLog.length === 0 ? (
        <section className="panel">
          <div className="empty-state">
            The shift log is empty. Load the 10 synthetic cases, add records from the triage
            workbench, or add a patrol log from the Daily Activity Report.
          </div>
        </section>
      ) : (
        <>
          <section className="stat-grid">
            <article className="stat-card">
              <p>High</p>
              <strong>{severityCounts.High ?? 0}</strong>
            </article>
            <article className="stat-card">
              <p>Medium</p>
              <strong>{severityCounts.Medium ?? 0}</strong>
            </article>
            <article className="stat-card">
              <p>Low</p>
              <strong>{severityCounts.Low ?? 0}</strong>
            </article>
            <article className="stat-card">
              <p>Pending approval</p>
              <strong>{drafts.filter((item) => item.approvalStatus === "pending").length}</strong>
            </article>
          </section>

          <section className="panel">
            <h3>1. Executive Shift Summary</h3>
            <p>
              {shiftLog.length} incident{shiftLog.length === 1 ? " is" : "s are"} in the current shift
              log. {severityCounts.High ?? 0} {(severityCounts.High ?? 0) === 1 ? "is" : "are"} High
              severity, {severityCounts.Medium ?? 0}{" "}
              {(severityCounts.Medium ?? 0) === 1 ? "is" : "are"} Medium severity, and{" "}
              {severityCounts.Low ?? 0} {(severityCounts.Low ?? 0) === 1 ? "is" : "are"} Low severity.
            </p>
            <div className="three-tables">
              <CountTable title="Counts by Severity" counts={severityCounts} order={["High", "Medium", "Low"]} />
              <CountTable title="Counts by Category" counts={categoryCounts} />
              <CountTable
                title="Counts by Status"
                counts={statusCounts}
                order={["Open", "Needs Verification", "Cleared"]}
              />
            </div>
          </section>

          <section className="panel">
            <h3>2. Priority Open Items for the Incoming Shift</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Case</th>
                    <th>Severity</th>
                    <th>Timestamp</th>
                    <th>Location / Asset</th>
                    <th>Summary</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {priority.map((item) => (
                    <tr key={item.logId}>
                      <td>{item.caseLabel}</td>
                      <td>
                        <SeverityBadge severity={item.result.record.severity} />
                      </td>
                      <td>{item.result.record.timestamp}</td>
                      <td>{item.result.record.locationAsset}</td>
                      <td>{item.result.record.summary}</td>
                      <td>{item.result.record.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel">
            <h3>3. Pending Human Approvals</h3>
            {drafts.length === 0 ? (
              <p>No escalation drafts were prepared.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Done</th>
                      <th>Case</th>
                      <th>Severity</th>
                      <th>Suggested Recipient Role</th>
                      <th>Draft Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {drafts.map((item) => (
                      <tr key={item.logId}>
                        <td>{item.approvalStatus === "approved" ? "Yes" : "No"}</td>
                        <td>{item.caseLabel}</td>
                        <td>
                          <SeverityBadge severity={item.result.record.severity} />
                        </td>
                        <td>
                          {item.draftEdits?.recipientRole ??
                            item.result.escalationDraft?.recipientRole}
                        </td>
                        <td>
                          {item.approvalStatus === "approved"
                            ? "Approved and logged — not sent"
                            : item.approvalStatus === "returned"
                              ? "Returned for revision"
                              : "DRAFT — HUMAN APPROVAL REQUIRED"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel guardrail-alert">
            <h3>4. Guardrail Alerts Logged</h3>
            {alerts.length === 0 ? (
              <p>No guardrail alerts were logged.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Case</th>
                      <th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {alerts.map((item) => (
                      <tr key={item.logId}>
                        <td>{item.caseLabel}</td>
                        <td>{item.result.guardrailNotes.join(" ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function CountTable({
  title,
  counts,
  order,
}: {
  title: string;
  counts: Record<string, number>;
  order?: string[];
}) {
  const keys = order ?? Object.keys(counts);
  return (
    <div>
      <h4>{title}</h4>
      <div className="table-wrap count-table-wrap">
        <table className="count-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Count</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => (
              <tr key={key}>
                <td>{key}</td>
                <td>{counts[key] ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
