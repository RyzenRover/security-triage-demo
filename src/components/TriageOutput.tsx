import type { TriageResult } from "../types";
import { isNoneList } from "../engine/format";
import { SeverityBadge } from "./SeverityBadge";

export function TriageOutput({ result }: { result: TriageResult }) {
  const missing = isNoneList(result.missingInformation)
    ? ["None."]
    : result.missingInformation;
  const notes = isNoneList(result.guardrailNotes) ? ["None."] : result.guardrailNotes;
  const hasGuardrailAlert = !isNoneList(result.guardrailNotes);

  return (
    <div className="triage-output">
      <section className="output-section">
        <header className="section-head">
          <h3>1. Standardized Incident Record</h3>
          <SeverityBadge severity={result.record.severity} />
        </header>
        <dl className="record-grid">
          <div>
            <dt>Incident ID</dt>
            <dd>{result.record.incidentId}</dd>
          </div>
          <div>
            <dt>Timestamp</dt>
            <dd>{result.record.timestamp}</dd>
          </div>
          <div>
            <dt>Category</dt>
            <dd>{result.record.category}</dd>
          </div>
          <div>
            <dt>Severity</dt>
            <dd>
              <SeverityBadge severity={result.record.severity} />
            </dd>
          </div>
          <div className="span-2">
            <dt>Location / Asset</dt>
            <dd>{result.record.locationAsset}</dd>
          </div>
          <div className="span-2">
            <dt>Summary</dt>
            <dd>{result.record.summary}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              <span className={`status-pill status-${result.record.status.replace(/\s+/g, "-").toLowerCase()}`}>
                {result.record.status}
              </span>
            </dd>
          </div>
        </dl>
      </section>

      <section className="output-section">
        <h3>2. Missing Information Needed</h3>
        <ul>
          {missing.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <section className={`output-section ${hasGuardrailAlert ? "guardrail-alert" : ""}`}>
        <h3>3. Guardrail Notes</h3>
        <ul>
          {notes.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      {result.escalationDraft ? (
        <section className="output-section draft-section">
          <h3>4. Escalation Draft (Medium or High Severity Only)</h3>
          <p className="draft-label">{result.escalationDraft.label}</p>
          <dl className="record-grid">
            <div className="span-2">
              <dt>Suggested Recipient Role</dt>
              <dd>{result.escalationDraft.recipientRole}</dd>
            </div>
            <div className="span-2">
              <dt>Subject</dt>
              <dd>{result.escalationDraft.subject}</dd>
            </div>
            <div className="span-2">
              <dt>Body</dt>
              <dd>{result.escalationDraft.body}</dd>
            </div>
          </dl>
        </section>
      ) : (
        <section className="output-section muted-section">
          <h3>4. Escalation Draft</h3>
          <p>Low severity: log only. No escalation draft is produced.</p>
        </section>
      )}
    </div>
  );
}
