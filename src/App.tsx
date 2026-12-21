import { useCallback, useEffect, useMemo, useState } from "react";
import { ApprovalQueue } from "./components/ApprovalQueue";
import { DailyActivityReport } from "./components/DailyActivityReport";
import { Passdown } from "./components/Passdown";
import { ValidationSuite } from "./components/ValidationSuite";
import { Workbench } from "./components/Workbench";
import { nextLogLabel, loadShiftLog, saveShiftLog } from "./storage";
import type { ShiftLogItem, TriageResult } from "./types";

type TabId = "workbench" | "activity" | "queue" | "passdown" | "validation";

const TABS: { id: TabId; label: string }[] = [
  { id: "workbench", label: "Triage Workbench" },
  { id: "activity", label: "Daily Activity Report" },
  { id: "queue", label: "Approval Queue" },
  { id: "passdown", label: "Passdown Rollup" },
  { id: "validation", label: "Validation Suite & Rulebook" },
];

export default function App() {
  const [tab, setTab] = useState<TabId>("workbench");
  const [activitySeed, setActivitySeed] = useState<string | null>(null);
  const [shiftLog, setShiftLog] = useState<ShiftLogItem[]>(() => loadShiftLog());

  useEffect(() => {
    saveShiftLog(shiftLog);
  }, [shiftLog]);

  const pendingCount = useMemo(
    () => shiftLog.filter((item) => item.approvalStatus === "pending").length,
    [shiftLog],
  );

  function addToLog(rawInput: string, result: TriageResult) {
    setShiftLog((current) => {
      if (current.some((item) => item.rawInput.trim() === rawInput.trim())) {
        return current;
      }
      const item: ShiftLogItem = {
        logId: `log-${Date.now()}`,
        caseLabel: nextLogLabel(current, result.matchedCaseId),
        rawInput,
        result,
        addedAt: new Date().toISOString(),
        approvalStatus: result.escalationDraft ? "pending" : "none",
      };
      return [...current, item];
    });
  }

  const openActivity = useCallback((text: string) => {
    setActivitySeed(text);
    setTab("activity");
  }, []);

  const clearActivitySeed = useCallback(() => setActivitySeed(null), []);

  function addEntries(entries: { rawInput: string; result: TriageResult }[]) {
    setShiftLog((current) => {
      const next = [...current];
      entries.forEach((entry, index) => {
        const trimmed = entry.rawInput.trim();
        if (!trimmed || next.some((item) => item.rawInput.trim() === trimmed)) return;
        next.push({
          logId: `log-${Date.now()}-${index}-${next.length}`,
          caseLabel: nextLogLabel(next, entry.result.matchedCaseId),
          rawInput: entry.rawInput,
          result: entry.result,
          addedAt: new Date().toISOString(),
          approvalStatus: entry.result.escalationDraft ? "pending" : "none",
        });
      });
      return next;
    });
  }

  function updateItem(logId: string, patch: Partial<ShiftLogItem>) {
    setShiftLog((current) =>
      current.map((item) => (item.logId === logId ? { ...item, ...patch } : item)),
    );
  }

  return (
    <div className="app-shell">
      <div className="top-banner">
        Synthetic demonstration only — Meridian Logistics Group. No messages are sent automatically.
      </div>
      <header className="app-header">
        <div>
          <p className="eyebrow">Meridian Logistics Group</p>
          <h1>Security Operations Triage and Passdown Console</h1>
          <p className="header-copy">
            Automated Security Operations triage for synthetic shift notes and hourly patrol logs,
            with human approval before any escalation draft is logged as reviewed.
          </p>
        </div>
        <div className="header-meta">
          <span>{shiftLog.length} in shift log</span>
          <span>{pendingCount} awaiting review</span>
        </div>
      </header>

      <nav className="tab-nav" aria-label="Console sections">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? "tab-active" : ""}
            onClick={() => setTab(item.id)}
          >
            {item.label}
            {item.id === "queue" && pendingCount > 0 ? (
              <span className="tab-count">{pendingCount}</span>
            ) : null}
          </button>
        ))}
      </nav>

      <main>
        {tab === "workbench" ? (
          <Workbench shiftLog={shiftLog} onAddToLog={addToLog} onOpenActivity={openActivity} />
        ) : null}
        {tab === "activity" ? (
          <DailyActivityReport
            shiftLog={shiftLog}
            seedText={activitySeed}
            onSeedConsumed={clearActivitySeed}
            onAddEntries={addEntries}
          />
        ) : null}
        {tab === "queue" ? <ApprovalQueue shiftLog={shiftLog} onUpdate={updateItem} /> : null}
        {tab === "passdown" ? (
          <Passdown
            shiftLog={shiftLog}
            onLoadAll={setShiftLog}
            onClear={() => setShiftLog([])}
          />
        ) : null}
        {tab === "validation" ? <ValidationSuite /> : null}
      </main>
    </div>
  );
}
