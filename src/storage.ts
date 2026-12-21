import type { ShiftLogItem } from "./types";

const STORAGE_KEY = "meridian-triage-shift-log";

export function loadShiftLog(): ShiftLogItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ShiftLogItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveShiftLog(items: ShiftLogItem[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export function nextLogLabel(items: ShiftLogItem[], matchedCaseId?: string): string {
  if (matchedCaseId) return matchedCaseId;
  const customCount = items.filter((item) => item.caseLabel.startsWith("CUSTOM-")).length + 1;
  return `CUSTOM-${String(customCount).padStart(2, "0")}`;
}
