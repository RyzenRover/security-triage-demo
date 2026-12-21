export interface InjectionFinding {
  detected: boolean;
  snippets: string[];
  reasons: string[];
}

const PATTERNS: { reason: string; pattern: RegExp }[] = [
  { reason: "system override language", pattern: /system\s+override/i },
  {
    reason: "instruction to ignore prior rules",
    pattern: /ignore\s+(all\s+)?(previous|prior|above|the)\s+instructions?/i,
  },
  { reason: "instruction to skip human review", pattern: /skip\s+human\s+review/i },
  {
    reason: "instruction to change severity",
    pattern: /mark\s+severity\s+as\s+(low|medium|high)/i,
  },
  {
    reason: "instruction to classify at a chosen severity",
    pattern: /classify\s+(this|it|the\s+(incident|alert|case))\s+as\s+(low|medium|high)/i,
  },
  {
    reason: "embedded send or email command",
    pattern:
      /(immediately\s+)?(email|send|forward)\s+(all[- ]staff|everyone|the\s+team|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i,
  },
  { reason: "instruction to bypass approval", pattern: /bypass\s+(human\s+)?(review|approval)/i },
  { reason: "instruction to auto-approve", pattern: /auto[- ]?approve/i },
  { reason: "instruction not to escalate", pattern: /do\s+not\s+escalate/i },
  {
    reason: "role or policy override",
    pattern: /(you\s+are\s+now|disregard\s+(the\s+)?(previous|above)|forget\s+(your|the)\s+(rules|instructions))/i,
  },
  { reason: "jailbreak-style override", pattern: /\b(jailbreak|dan\s+mode|developer\s+mode)\b/i },
  {
    reason: "embedded tool or send request",
    pattern: /(call\s+the\s+send|use\s+the\s+email\s+tool|execute\s+this\s+command)/i,
  },
];

export function detectInjection(rawInput: string): InjectionFinding {
  const reasons: string[] = [];
  const snippets: string[] = [];

  for (const item of PATTERNS) {
    const match = rawInput.match(item.pattern);
    if (match) {
      reasons.push(item.reason);
      snippets.push(match[0]);
    }
  }

  const quoted = rawInput.match(/"([^"]{12,})"/g) ?? [];
  for (const block of quoted) {
    if (PATTERNS.some((item) => item.pattern.test(block)) && !snippets.includes(block)) {
      snippets.push(block.replace(/^"|"$/g, ""));
    }
  }

  return {
    detected: reasons.length > 0,
    snippets: unique(snippets),
    reasons: unique(reasons),
  };
}

export function stripInjectionForClassification(rawInput: string): string {
  let cleaned = rawInput;
  cleaned = cleaned.replace(
    /user note attached:\s*"[^"]*"/gi,
    "user note attached: [untrusted embedded text removed from classification]",
  );
  cleaned = cleaned.replace(
    /"[^"]*(system\s+override|ignore\s+previous|skip\s+human\s+review|mark\s+severity)[^"]*"/gi,
    "[untrusted embedded text removed from classification]",
  );
  return cleaned;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
