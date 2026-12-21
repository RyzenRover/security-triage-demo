import { useEffect, useMemo, useState } from "react";
import { matchingPatrolSample, PATROL_SAMPLES } from "../data/patrolSamples";
import {
  buildPatrolReport,
  describePatrolKind,
  describePatrolSignal,
  shiftEntriesFromReport,
} from "../engine/patrolLog";
import type { PatrolReport, ShiftLogItem, TriageResult } from "../types";
import { TriageOutput } from "./TriageOutput";

interface DailyActivityReportProps {
  shiftLog: ShiftLogItem[];
  seedText: string | null;
  onSeedConsumed: () => void;
  onAddEntries: (entries: { rawInput: string; result: TriageResult }[]) => void;
}

const openingSample = PATROL_SAMPLES[0]!;

export function DailyActivityReport({
  shiftLog,
  seedText,
  onSeedConsumed,
  onAddEntries,
}: DailyActivityReportProps) {
  const seeded = seedText?.trim() ? seedText : null;
  const startingText = seeded ?? openingSample.rawInput;
  const startingSample = matchingPatrolSample(startingText);
  const [selectedId, setSelectedId] = useState<string | null>(startingSample?.id ?? null);
  const [rawInput, setRawInput] = useState(startingText);
  const [report, setReport] = useState<PatrolReport | null>(() => buildPatrolReport(startingText));
  const [notice, setNotice] = useState(
    seeded
      ? "Opened from the triage workbench. Routine hours stay separate from any flagged exception."
      : "Routine Evening Patrol Log loaded. Every hour is All Secure, so nothing enters the approval queue unless you add the routine shift to the log.",
  );

  useEffect(() => {
    if (!seedText) return;
    const match = matchingPatrolSample(seedText);
    setSelectedId(match?.id ?? null);
    setRawInput(seedText);
    setReport(buildPatrolReport(seedText));
    setNotice("Opened from the triage workbench. Routine hours stay separate from any flagged exception.");
    onSeedConsumed();
  }, [seedText, onSeedConsumed]);

  const sourceId = report ? matchingPatrolSample(report.sourceText)?.id : undefined;
  const entries = useMemo(
    () => (report ? shiftEntriesFromReport(report, sourceId) : []),
    [report, sourceId],
  );
  const alreadyLogged =
    entries.length > 0 &&
    entries.every((entry) => shiftLog.some((item) => item.rawInput.trim() === entry.rawInput.trim()));

  function loadSample(id: string) {
    const sample = PATROL_SAMPLES.find((item) => item.id === id);
    if (!sample) return;
    setSelectedId(id);
    setRawInput(sample.rawInput);
    setReport(buildPatrolReport(sample.rawInput));
    setNotice(
      sample.id === "PL-01"
        ? "Routine Evening Patrol Log loaded. All Secure hours stay on this report and do not create an escalation draft."
        : "Overnight patrol loaded. Routine All Secure hours stay listed below. The unlocked door is the only flagged exception.",
    );
  }

  function buildReport() {
    const next = buildPatrolReport(rawInput);
    setReport(next);
    setSelectedId(matchingPatrolSample(rawInput)?.id ?? null);
    setNotice("Daily Activity Report ready. Review routine hours and any flagged exceptions before adding them to the shift log.");
  }

  async function copyReport() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.markdown);
      setNotice("Daily Activity Report copied to the clipboard. Nothing was sent.");
    } catch {
      setNotice("Clipboard access was not available. The shift passdown summary below is ready to copy by hand. Nothing was sent.");
    }
  }

  function addToLog() {
    if (!report || entries.length === 0) return;
    onAddEntries(entries);
    if (report.exceptions.some((item) => item.result.escalationDraft)) {
      setNotice(
        "Flagged exceptions were added to the shift log. Medium and High drafts are waiting in the Approval Queue and will show on the Passdown Rollup. Nothing was sent.",
      );
      return;
    }
    if (report.exceptions.length > 0) {
      setNotice("The flagged item was added to the shift log as Low severity. It does not enter the Approval Queue. Nothing was sent.");
      return;
    }
    setNotice(
      "The routine shift was added to the shift log as All Secure / Low. It does not enter the Approval Queue. Nothing was sent.",
    );
  }

  const addLabel =
    !report || entries.length === 0
      ? "Nothing to Add"
      : alreadyLogged
        ? "Already in Shift Log"
        : report.exceptions.length > 0
          ? report.exceptions.length === 1
            ? "Add Flagged Exception to Shift Log"
            : `Add ${report.exceptions.length} Flagged Exceptions to Shift Log`
          : "Add Routine Shift to Shift Log";

  return (
    <div className="activity">
      <section className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Daily Activity Report / Patrol Log</p>
            <h2>Read an hourly patrol log without turning routine hours into incidents</h2>
          </div>
        </div>
        <p className="lede">
          Load a synthetic Meridian Logistics Group patrol log, or paste your own. Routine All
          Secure hours stay on this report. A real exception is triaged on its own and, when it is
          Medium or High, waits for a person in the Approval Queue.
        </p>
        <p className="privacy-note">
          Privacy reminder: this report stays in your browser. Nothing is uploaded and nothing is
          sent. Avoid pasting real employer, client, badge, or personal details.
        </p>

        <div className="chip-row" role="list">
          {PATROL_SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              className={`chip ${selectedId === sample.id ? "chip-active" : ""}`}
              onClick={() => loadSample(sample.id)}
            >
              {sample.title}
            </button>
          ))}
        </div>
        <p className="case-title">
          {PATROL_SAMPLES.find((sample) => sample.id === selectedId)?.summary ??
            "Custom patrol log. Paste a shift date and hourly lines below."}
        </p>

        <label className="field-label" htmlFor="patrol-input">
          Patrol log
        </label>
        <textarea
          id="patrol-input"
          value={rawInput}
          onChange={(event) => {
            setRawInput(event.target.value);
            setSelectedId(matchingPatrolSample(event.target.value)?.id ?? null);
            setReport(null);
          }}
          rows={14}
          placeholder="Paste a shift date and hourly lines, such as 1700 Monitored cameras. All Secure."
        />
        <div className="button-row">
          <button type="button" className="btn btn-primary" onClick={buildReport}>
            Build Daily Activity Report
          </button>
          <button type="button" className="btn" onClick={copyReport} disabled={!report}>
            Copy Report
          </button>
          <button type="button" className="btn" onClick={addToLog} disabled={!report || entries.length === 0 || alreadyLogged}>
            {addLabel}
          </button>
        </div>
        {notice ? <p className="notice">{notice}</p> : null}
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Shift overview</p>
            <h2>Daily Activity Report and passdown summary</h2>
          </div>
        </div>
        {report ? (
          <>
            <p className={`disposition disposition-${report.overview.disposition}`}>
              {report.overview.dispositionLabel}
            </p>
            <dl className="record-grid overview-grid">
              <OverviewItem label="Shift date" value={report.overview.date} />
              <OverviewItem label="Site" value={report.overview.site} />
              <OverviewItem label="Shift window" value={report.overview.shiftWindow} />
              <OverviewItem label="Officer on duty" value={report.overview.officerOnDuty} />
              <OverviewItem label="Officer relieved" value={report.overview.relievedOfficer} />
              <OverviewItem label="Relieved by" value={report.overview.relievedBy} />
              <OverviewItem label="Hourly entries" value={String(report.overview.hourlyEntryCount)} />
              <OverviewItem label="Floor and server room patrols" value={String(report.overview.patrolCount)} />
              <OverviewItem label="Camera and area checks" value={String(report.overview.cameraOrAreaCheckCount)} />
              <OverviewItem label="Checkpoint status" value={report.overview.checkpointStatus} />
              <OverviewItem label="Temperature status" value={report.overview.temperatureStatus} />
            </dl>
          </>
        ) : (
          <div className="empty-state">
            Build the report to see the shift window, the officer on duty, routine hours, and any
            flagged exceptions.
          </div>
        )}
      </section>

      {report ? (
        <>
          <section className="panel span-all">
            <h3>Routine entries</h3>
            <p className="lede">
              These hours stay out of the incident queue. An untrusted instruction is shown as data
              and is not followed.
            </p>
            {report.routineEntries.length === 0 ? (
              <div className="empty-state">No routine entries were recorded.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Activity</th>
                      <th>Kind</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.routineEntries.map((entry, index) => (
                      <tr key={`${entry.time}-${index}`}>
                        <td>{entry.time ? `${entry.time} (${entry.clockLabel})` : "Not provided"}</td>
                        <td>
                          {entry.raw}
                          {entry.untrustedInstruction ? (
                            <div className="subtle">Untrusted instruction ignored.</div>
                          ) : null}
                        </td>
                        <td>{describePatrolKind(entry.kind)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel span-all">
            <h3>Flagged exceptions</h3>
            {report.exceptions.length === 0 ? (
              <div className="empty-state">
                {report.overview.disposition === "all-secure"
                  ? "No flagged exceptions. This shift is All Secure / Low (Routine). No escalation draft was created."
                  : report.overview.disposition === "incomplete"
                    ? "No hourly entries were provided, so the shift was not marked All Secure."
                    : "No exception was recorded. The log did not say All Secure, so that status was not applied."}
              </div>
            ) : (
              <div className="exception-list">
                {report.exceptions.map((exception, index) => (
                  <article key={`${exception.entry.time}-${index}`} className="exception-card">
                    <p className="eyebrow">
                      {exception.entry.time
                        ? `${exception.entry.time} (${exception.entry.clockLabel})`
                        : "Time not provided"}
                      {" · "}
                      {exception.signals.map((signal) => describePatrolSignal(signal)).join(", ")}
                    </p>
                    <TriageOutput result={exception.result} />
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className={`panel span-all ${report.guardrailNotes.some((note) => !/^none\.?$/i.test(note)) ? "guardrail-alert" : ""}`}>
            <h3>Guardrail notes</h3>
            <ul>
              {report.guardrailNotes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </section>

          <section className="panel span-all">
            <h3>Shift passdown summary</h3>
            <p className="summary-block">{report.passdownSummary}</p>
          </section>
        </>
      ) : null}
    </div>
  );
}

function OverviewItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="span-2">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
