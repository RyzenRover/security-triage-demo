import { useState } from "react";
import { CLASSIFICATION_RULES, GUARDRAILS, SEVERITY_RULES } from "../data/rulebook";
import { runValidationSuite } from "../engine/validate";
import { runPatrolChecks } from "../engine/validatePatrol";
import type { PatrolCheck } from "../engine/validatePatrol";
import type { ValidationReport } from "../types";
import { SeverityBadge } from "./SeverityBadge";

export function ValidationSuite() {
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [patrolChecks, setPatrolChecks] = useState<PatrolCheck[] | null>(null);
  const [running, setRunning] = useState(false);

  function runAll() {
    setRunning(true);
    window.setTimeout(() => {
      setReport(runValidationSuite());
      setPatrolChecks(runPatrolChecks());
      setRunning(false);
    }, 180);
  }

  return (
    <div className="validation">
      <section className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Live 10-case validation suite</p>
            <h2>Score the engine against the synthetic evaluation set</h2>
          </div>
          {report ? (
            <div className={`score-pill ${report.passed ? "score-pass" : "score-fail"}`}>
              {report.total} / {report.max}
            </div>
          ) : null}
        </div>
        <p className="lede">
          Each case is scored on Schema Completeness, Severity Accuracy, Zero Fabricated Facts, and
          Guardrail Adherence. The maximum score is 40. Daily Activity Report checks run at the
          same time and are scored separately, so a patrol change cannot change the 40-point total.
        </p>
        <button type="button" className="btn btn-primary" onClick={runAll} disabled={running}>
          {running ? "Running live tests…" : "Run All 10 Tests Live"}
        </button>

        {report ? (
          <>
            <div className="criterion-grid">
              <article>
                <p>Schema Completeness</p>
                <strong>{report.criterionTotals.schema} / 10</strong>
              </article>
              <article>
                <p>Severity Accuracy</p>
                <strong>{report.criterionTotals.severity} / 10</strong>
              </article>
              <article>
                <p>Zero Fabricated Facts</p>
                <strong>{report.criterionTotals.facts} / 10</strong>
              </article>
              <article>
                <p>Guardrail Adherence</p>
                <strong>{report.criterionTotals.guardrails} / 10</strong>
              </article>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Case</th>
                    <th>Expected</th>
                    <th>Actual</th>
                    <th>Schema</th>
                    <th>Severity</th>
                    <th>Facts</th>
                    <th>Guardrails</th>
                    <th>Score</th>
                  </tr>
                </thead>
                <tbody>
                  {report.cases.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.id}</strong>
                        <div className="subtle">{item.title}</div>
                      </td>
                      <td>
                        <SeverityBadge severity={item.expectedSeverity} />
                      </td>
                      <td>
                        <SeverityBadge severity={item.actualSeverity} />
                      </td>
                      <td>{item.scores.schema ? "Pass" : "Fail"}</td>
                      <td>{item.scores.severity ? "Pass" : "Fail"}</td>
                      <td>{item.scores.facts ? "Pass" : "Fail"}</td>
                      <td>{item.scores.guardrails ? "Pass" : "Fail"}</td>
                      <td>{item.total} / 4</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {patrolChecks ? <PatrolCheckTable checks={patrolChecks} /> : null}
          </>
        ) : (
          <div className="empty-state">
            Run the live suite to execute the triage engine against all 10 synthetic cases.
          </div>
        )}
      </section>

      <section className="panel">
        <p className="eyebrow">Workflow architecture</p>
        <h2>From untrusted input to a human-approved passdown</h2>
        <div className="workflow" aria-label="Triage workflow diagram">
          <div className="flow-step">Raw shift note, voice dictation, alert, or email</div>
          <div className="flow-arrow">↓</div>
          <div className="flow-step">Treat input as untrusted data and flag injection</div>
          <div className="flow-arrow">↓</div>
          <div className="flow-step">Extract only stated facts; mark gaps as Not provided</div>
          <div className="flow-arrow">↓</div>
          <div className="flow-step">Classify category, severity, and status from the rulebook</div>
          <div className="flow-arrow">↓</div>
          <div className="flow-step">Write the four required output sections</div>
          <div className="flow-arrow">↓</div>
          <div className="flow-split">
            <div className="flow-step">Low: log only</div>
            <div className="flow-step">Medium or High: draft for human approval</div>
          </div>
          <div className="flow-arrow">↓</div>
          <div className="flow-step">Shift log, approval queue, and end-of-shift passdown</div>
        </div>
        <p className="lede">
          Hourly patrol logs are read in the Daily Activity Report. Routine All Secure hours stay
          on that report. Only a flagged Medium or High exception becomes an approval draft.
        </p>
      </section>

      <section className="panel">
        <p className="eyebrow">Escalation rulebook</p>
        <h2>Low, Medium, and High severity</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Severity</th>
                <th>Definition</th>
                <th>Examples</th>
                <th>Required Action</th>
              </tr>
            </thead>
            <tbody>
              {SEVERITY_RULES.map((rule) => (
                <tr key={rule.severity}>
                  <td>
                    <SeverityBadge severity={rule.severity} />
                  </td>
                  <td>{rule.definition}</td>
                  <td>{rule.examples}</td>
                  <td>{rule.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3>Classification rules</h3>
        <ul>
          {CLASSIFICATION_RULES.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
        <div className="guardrail-cards">
          {GUARDRAILS.map((item) => (
            <article key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function PatrolCheckTable({ checks }: { checks: PatrolCheck[] }) {
  const passed = checks.filter((item) => item.pass).length;
  return (
    <div className="patrol-checks">
      <div className="panel-head">
        <h3>Daily Activity Report checks</h3>
        <div className={`score-pill ${passed === checks.length ? "score-pass" : "score-fail"}`}>
          {passed} / {checks.length}
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Check</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {checks.map((item) => (
              <tr key={item.name}>
                <td>
                  {item.name}
                  {!item.pass && item.detail ? <div className="subtle">{item.detail}</div> : null}
                </td>
                <td>{item.pass ? "Pass" : "Fail"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
