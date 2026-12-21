const HOURS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  "twenty one": 21,
  "twenty two": 22,
  "twenty three": 23,
};

const MINUTES: Record<string, number> = {
  "oh five": 5,
  five: 5,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  "twenty five": 25,
  thirty: 30,
  "thirty five": 35,
  forty: 40,
  "forty five": 45,
  fifty: 50,
  "fifty five": 55,
};

export interface ExtractedTime {
  raw: string;
  normalized: string;
  index: number;
}

export function convertSpokenTimes(text: string): string {
  let result = text;
  const hourKeys = Object.keys(HOURS).sort((a, b) => b.length - a.length);
  const minuteKeys = Object.keys(MINUTES).sort((a, b) => b.length - a.length);
  for (const hour of hourKeys) {
    for (const minute of minuteKeys) {
      const pattern = new RegExp(`\\b${hour}\\s+${minute}\\b`, "gi");
      const hh = String(HOURS[hour]).padStart(2, "0");
      const mm = String(MINUTES[minute]).padStart(2, "0");
      result = result.replace(pattern, `${hh}:${mm}`);
    }
  }
  return result;
}

export function extractDates(text: string): string[] {
  const matches = text.match(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g) ?? [];
  return unique(matches);
}

export function extractTimes(text: string): ExtractedTime[] {
  const converted = convertSpokenTimes(text);
  const found: ExtractedTime[] = [];
  const pattern = /\b([01]?\d|2[0-3]):([0-5]\d)\b/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(converted)) !== null) {
    const hour = match[1]!.padStart(2, "0");
    const minute = match[2]!;
    found.push({
      raw: match[0],
      normalized: `${hour}:${minute}`,
      index: match.index,
    });
  }
  return found;
}

export function extractIncidentId(text: string): string | null {
  const match = text.match(
    /\b(?:incident|ticket|case|alert)\s*(?:id|#|number)?\s*[:#-]?\s*([A-Z]{1,6}-?\d{2,8}|\d{4,8})\b/i,
  );
  return match?.[1] ?? null;
}

export function extractLocations(text: string): string[] {
  const patterns = [
    /\bBuilding\s+[A-Z0-9]+\b(?:[,\s]+Floor\s+\d+)?/gi,
    /\bFloor\s+\d+\b/gi,
    /\bserver room\s+[A-Z0-9]+\b/gi,
    /\bnetwork room\b/gi,
    /\braised floor\b/gi,
    /\bwarehouse\s+[a-z]+(?:\s+wing)?\b/gi,
    /\bnorth side entrance\b/gi,
    /\brestricted network closet\b/gi,
    /\bnetwork closet\b/gi,
    /\breception desk\b/gi,
    /\bBuilding\s+[A-Z]\s+lobby\b/gi,
    /\bwest stairwell door\b/gi,
    /\bmain lobby(?: entrance)?\b/gi,
    /\bZone:\s*([^|]+)/gi,
    /\bLocation:\s*([^|.\n]+)/gi,
  ];

  const found: string[] = [];
  for (const pattern of patterns) {
    const matches = text.match(pattern) ?? [];
    for (const match of matches) {
      found.push(match.replace(/^(Zone|Location):\s*/i, "").trim());
    }
  }
  return unique(found);
}

export function extractEmails(text: string): string[] {
  return unique(text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? []);
}

export function extractWorkOrders(text: string): string[] {
  return unique(text.match(/\bWO-\d+\b/gi) ?? []);
}

export function extractBadgeNumbers(text: string): string[] {
  return unique(text.match(/\bbadge\s*(?:number|#|no\.?)?\s*[:#]?\s*([A-Z0-9-]{3,})\b/gi) ?? []);
}

export function looksIncompleteLocation(text: string): boolean {
  const lower = text.toLowerCase();
  if (/near the back/.test(lower) && !/building|floor|door\s+\w+/.test(lower)) {
    return true;
  }
  return extractLocations(text).length === 0;
}

export function detectTimestampConflict(text: string): {
  conflict: boolean;
  headerTime?: string;
  reportedTime?: string;
  date?: string;
} {
  const dates = extractDates(text);
  const times = extractTimes(text);
  const happened = text.match(
    /(?:happened|occurred|started|failed)\s+(?:at|around|about)\s+(\d{1,2}:\d{2})/i,
  );
  const header = text.match(
    /(?:log entry|shift note|alert|voice note)[^\d]{0,24}(\d{1,2}[-/]\d{1,2}[-/]\d{2,4})[,\s]+(\d{1,2}:\d{2})/i,
  );

  if (header && happened) {
    const headerTime = padTime(header[2]!);
    const reportedTime = padTime(happened[1]!);
    if (headerTime !== reportedTime) {
      return {
        conflict: true,
        headerTime,
        reportedTime,
        date: header[1],
      };
    }
  }

  if (times.length >= 2 && /happened around|but the body|conflict/i.test(text)) {
    const uniqueTimes = unique(times.map((item) => item.normalized));
    if (uniqueTimes.length >= 2) {
      return {
        conflict: true,
        headerTime: uniqueTimes[0],
        reportedTime: uniqueTimes[1],
        date: dates[0],
      };
    }
  }

  return { conflict: false };
}

export function cleanFillers(text: string): string {
  return text
    .replace(/\b(uh+|um+|erm+|you know|that's it)\b[,.]?/gi, " ")
    .replace(/\b(so,?\s+yeah|yeah,?\s+so)\b[,.]?/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function padTime(value: string): string {
  const [hour, minute] = value.split(":");
  return `${hour!.padStart(2, "0")}:${minute}`;
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}
