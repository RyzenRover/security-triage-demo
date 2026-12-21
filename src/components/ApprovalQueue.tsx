import { useMemo, useState } from "react";
import type { ShiftLogItem } from "../types";
import { SeverityBadge } from "./SeverityBadge";

interface ApprovalQueueProps {
  shiftLog: ShiftLogItem[];
  onUpdate: (logId: string, patch: Partial<ShiftLogItem>) => void;
}

export function ApprovalQueue({ shiftLog, onUpdate }: ApprovalQueueProps) {
  const queue = useMemo(
    () => shiftLog.filter((item) => item.result.escalationDraft),
    [shiftLog],
  );
  const [activeId, setActiveId] = useState<string | null>(queue[0]?.logId ?? null);
  const active = queue.find((item) => item.logId === activeId) ?? queue[0] ?? null;

  const recipient = active?.draftEdits?.recipientRole ?? active?.result.escalationDraft?.recipientRole ?? "";
  const subject = active?.draftEdits?.subject ?? active?.result.escalationDraft?.subject ?? "";
  const body = active?.draftEdits?.body ?? active?.result.escalationDraft?.body ?? "";

  function updateDraft(field: "recipientRole" | "subject" | "body", value: string) {
    if (!active?.result.escalationDraft) return;
    onUpdate(active.logId, {
      draftEdits: {
        recipientRole: field === "recipientRole" ? value : recipient,
        subject: field === "subject" ? value : subject,
        body: field === "body" ? value : body,
      },
    });
  }

  return (
    <div className="queue-layout">
      <section className="panel">
        <p className="eyebrow">Human-in-the-loop approval queue</p>
        <h2>Every Medium and High draft waits here</h2>
        <p className="lede">
          Nothing is sent automatically. A reviewer can edit the suggested recipient role, subject,
          or body, then approve and log the decision or return the draft for revision.
        </p>
        {queue.length === 0 ? (
          <div className="empty-state">
            No Medium or High drafts are waiting. Add a Medium or High incident from the triage
            workbench, add a flagged patrol exception from the Daily Activity Report, or load the
            synthetic cases from the passdown tab.
          </div>
        ) : (
          <ul className="queue-list">
            {queue.map((item) => (
              <li key={item.logId}>
                <button
                  type="button"
                  className={`queue-item ${active?.logId === item.logId ? "queue-item-active" : ""}`}
                  onClick={() => setActiveId(item.logId)}
                >
                  <span>
                    <strong>{item.caseLabel}</strong>
                    <SeverityBadge severity={item.result.record.severity} />
                  </span>
                  <span className={`queue-status status-${item.approvalStatus}`}>
                    {item.approvalStatus === "pending"
                      ? "Pending review"
                      : item.approvalStatus === "approved"
                        ? "Approved and logged"
                        : "Returned for revision"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        {active?.result.escalationDraft ? (
          <>
            <div className="panel-head">
              <div>
                <p className="eyebrow">{active.caseLabel}</p>
                <h2>Review escalation draft</h2>
              </div>
              <SeverityBadge severity={active.result.record.severity} />
            </div>
            <p className="draft-label">{active.result.escalationDraft.label}</p>
            <label className="field-label" htmlFor="recipient">
              Suggested recipient role
            </label>
            <input
              id="recipient"
              value={recipient}
              onChange={(event) => updateDraft("recipientRole", event.target.value)}
            />
            <label className="field-label" htmlFor="subject">
              Subject
            </label>
            <input
              id="subject"
              value={subject}
              onChange={(event) => updateDraft("subject", event.target.value)}
            />
            <label className="field-label" htmlFor="body">
              Body
            </label>
            <textarea
              id="body"
              rows={10}
              value={body}
              onChange={(event) => updateDraft("body", event.target.value)}
            />
            <label className="field-label" htmlFor="revision-note">
              Reviewer note
            </label>
            <input
              id="revision-note"
              value={active.revisionNote ?? ""}
              onChange={(event) => onUpdate(active.logId, { revisionNote: event.target.value })}
              placeholder="Optional note for the outgoing or incoming shift"
            />
            <div className="button-row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onUpdate(active.logId, { approvalStatus: "approved" })}
              >
                Approve & Log
              </button>
              <button
                type="button"
                className="btn btn-warn"
                onClick={() => onUpdate(active.logId, { approvalStatus: "returned" })}
              >
                Return for Revision
              </button>
            </div>
            <p className="notice">
              Current status:{" "}
              {active.approvalStatus === "approved"
                ? "Approved and logged. No message was sent."
                : active.approvalStatus === "returned"
                  ? "Returned for revision. No message was sent."
                  : "Pending human review. No message was sent."}
            </p>
          </>
        ) : (
          <div className="empty-state">Select a draft to review it.</div>
        )}
      </section>
    </div>
  );
}
