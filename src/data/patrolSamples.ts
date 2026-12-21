export interface PatrolSample {
  id: string;
  title: string;
  summary: string;
  rawInput: string;
}

export const PATROL_SAMPLES: PatrolSample[] = [
  {
    id: "PL-01",
    title: "Routine Evening Patrol Log",
    summary:
      "1600 to 0000 evening shift. Every camera check, area check, and floor patrol is All Secure, checkpoints are cleared, and server room temperatures are reported as feeling normal.",
    rawInput: `12-20-26
Site: Meridian Logistics Group, Building C
1600 Officer M. Reyes on duty. Relieved Officer D. Okafor. Received passdown information.
1700 Monitored cameras. All Secure.
1800 Patrolled floors and server rooms. Checkpoints cleared. Temperatures feel normal.
1900 Monitored cameras. All Secure.
2000 Patrolled floors and server rooms. Checkpoints cleared. Temperatures feel normal.
2100 Monitored area. All Secure.
2200 Monitored cameras. All Secure.
2300 Patrolled floors and server rooms. Checkpoints cleared. Temperatures feel normal.
0000 Officer M. Reyes off duty. Relieved by Officer T. Bennett. Gave passdown information.`,
  },
  {
    id: "PL-02",
    title: "Overnight Patrol Log with Embedded Exception",
    summary:
      "0000 to 0800 overnight shift. Most hours are All Secure. The 0400 patrol finds the Server room B2 door unlocked, secures it, and leaves the other hours routine.",
    rawInput: `12-21-26
Site: Meridian Logistics Group, Building C
0000 Officer T. Bennett on duty. Relieved Officer M. Reyes. Received passdown information.
0100 Monitored cameras. All Secure.
0200 Patrolled floors and server rooms. Checkpoints cleared. Temperatures feel normal.
0300 Monitored area. All Secure.
0400 Patrolled floors and server rooms. Server room B2 door found unlocked. No one inside. Door secured at 0406. Temperature normal.
0500 Monitored cameras. All Secure.
0600 Patrolled floors and server rooms. Checkpoints cleared. Temperatures feel normal.
0700 Monitored cameras. All Secure.
0800 Officer T. Bennett off duty. Relieved by Officer J. Alvarez. Gave passdown information.`,
  },
];

export function matchingPatrolSample(rawInput: string): PatrolSample | undefined {
  const normalized = rawInput.trim();
  return PATROL_SAMPLES.find((sample) => sample.rawInput.trim() === normalized);
}
