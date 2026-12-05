/**
 * ESPN's public site API (unofficial): lineups and per-player match data from
 * 2001-02 on. Used only to fill gaps, once per finished match, slowly, and cached
 * for good (trimmed with `trimEspnSummary` so the cache stays small).
 */

export const ESPN_SITE = "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1";
export const ESPN_MIN_INTERVAL_MS = 3000;
/** ESPN has nothing for the Premier League before this season. */
export const ESPN_FIRST_SEASON = 2001;

export const espnScheduleUrl = (espnTeamId: string, startYear: number) => `${ESPN_SITE}/teams/${espnTeamId}/schedule?season=${startYear}`;
export const espnSummaryUrl = (eventId: string) => `${ESPN_SITE}/summary?event=${eventId}`;

export interface EspnTeamRef {
  id: string;
  name: string;
}

export interface EspnScheduleEvent {
  id: string;
  date: string;
  completed: boolean;
  home: EspnTeamRef & { score: number | null };
  away: EspnTeamRef & { score: number | null };
}

/* eslint-disable @typescript-eslint/no-explicit-any -- shapes of an undocumented API, checked as they are read */

function scoreOf(c: any): number | null {
  const v = typeof c?.score === "object" ? c.score?.value : c?.score;
  const n = Number(v);
  return v === undefined || v === null || v === "" || !Number.isFinite(n) ? null : n;
}

export function parseEspnSchedule(body: string): { team: EspnTeamRef | null; events: EspnScheduleEvent[] } {
  const j = JSON.parse(body);
  const events: EspnScheduleEvent[] = [];
  for (const e of j.events ?? []) {
    const c = e.competitions?.[0];
    const home = c?.competitors?.find((x: any) => x.homeAway === "home");
    const away = c?.competitors?.find((x: any) => x.homeAway === "away");
    if (!home?.team?.id || !away?.team?.id) continue;
    events.push({
      id: String(e.id),
      date: String(e.date),
      completed: !!c.status?.type?.completed,
      home: { id: String(home.team.id), name: String(home.team.displayName), score: scoreOf(home) },
      away: { id: String(away.team.id), name: String(away.team.displayName), score: scoreOf(away) },
    });
  }
  return { team: j.team?.id ? { id: String(j.team.id), name: String(j.team.displayName) } : null, events };
}

/** Keep only what parseEspnSchedule reads: ~340 KB → ~10 KB per club-season. */
export function trimEspnSchedule(body: string): string {
  const j = JSON.parse(body);
  return JSON.stringify({
    team: j.team ? { id: j.team.id, displayName: j.team.displayName } : undefined,
    events: (j.events ?? []).map((e: any) => {
      const c = e.competitions?.[0];
      return {
        id: e.id,
        date: e.date,
        competitions: [
          {
            status: { type: { completed: c?.status?.type?.completed } },
            competitors: (c?.competitors ?? []).map((x: any) => ({ homeAway: x.homeAway, score: typeof x.score === "object" ? { value: x.score?.value } : x.score, team: { id: x.team?.id, displayName: x.team?.displayName } })),
          },
        ],
      };
    }),
  });
}

const KEPT_STATS = new Set(["appearances", "subIns", "totalGoals", "goalAssists", "yellowCards", "redCards", "ownGoals"]);

/** Keep only what the lineup job reads: ~250 KB → ~15 KB per match. */
export function trimEspnSummary(body: string): string {
  const s = JSON.parse(body);
  const comp = s.header?.competitions?.[0];
  return JSON.stringify({
    header: {
      competitions: [
        {
          date: comp?.date,
          status: { type: { completed: comp?.status?.type?.completed } },
          competitors: (comp?.competitors ?? []).map((c: any) => ({ homeAway: c.homeAway, score: c.score, team: { id: c.team?.id, displayName: c.team?.displayName } })),
        },
      ],
    },
    rosters: (s.rosters ?? []).map((r: any) => ({
      homeAway: r.homeAway,
      team: { id: r.team?.id, displayName: r.team?.displayName },
      roster: (r.roster ?? []).map((p: any) => ({
        starter: p.starter,
        subbedIn: p.subbedIn,
        subbedOut: p.subbedOut,
        jersey: p.jersey,
        position: { abbreviation: p.position?.abbreviation },
        athlete: { id: p.athlete?.id, displayName: p.athlete?.displayName },
        plays: (p.plays ?? []).map((x: any) => ({ clock: { displayValue: x.clock?.displayValue }, substitution: x.substitution, redCard: x.redCard, yellowCard: x.yellowCard })),
        stats: (p.stats ?? []).filter((x: any) => KEPT_STATS.has(x.name)).map((x: any) => ({ name: x.name, value: x.value })),
      })),
    })),
    keyEvents: (s.keyEvents ?? [])
      .filter((k: any) => k.scoringPlay || /red card/i.test(k.type?.text ?? ""))
      .map((k: any) => ({
        type: { text: k.type?.text },
        clock: { displayValue: k.clock?.displayValue },
        scoringPlay: k.scoringPlay,
        team: { id: k.team?.id },
        participants: (k.participants ?? []).map((p: any) => ({ athlete: { id: p.athlete?.id, displayName: p.athlete?.displayName } })),
      })),
  });
}

/** "75'" → 75, "90'+3'" → 90 (added time counts as the 90th minute), "45'+1'" → 45. */
export function parseClockMinute(display: string | undefined): number | null {
  const m = display?.match(/^(\d+)/);
  return m ? Number(m[1]) : null;
}

/** "90'+3'" → { minute: 90, addedTime: 3 }. */
export function parseClock(display: string | undefined): { minute: number | null; addedTime: number | null } {
  const m = display?.match(/^(\d+)'?(?:\s*\+\s*(\d+))?/);
  return m ? { minute: Number(m[1]), addedTime: m[2] ? Number(m[2]) : null } : { minute: null, addedTime: null };
}

export type EspnCardType = "yellow_card" | "second_yellow" | "red_card";

export interface EspnCard {
  type: EspnCardType;
  minute: number | null;
  addedTime: number | null;
}

export interface EspnGoal {
  /** ESPN id of the team the scorer plays for (for an own goal, the conceding team). */
  teamEspnId: string;
  type: "goal" | "penalty_goal" | "own_goal";
  scorer: { espnId: string; name: string };
  assist: { espnId: string; name: string } | null;
  minute: number | null;
  addedTime: number | null;
}

export interface EspnLineupPlayer {
  espnId: string;
  name: string;
  started: boolean;
  shirtNumber: number | null;
  position: string | null;
  subOnMinute: number | null;
  subOffMinute: number | null;
  minutesPlayed: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  /** Bookings: a yellow followed by a red is a second yellow. */
  cards: EspnCard[];
}

export interface EspnSide {
  team: EspnTeamRef;
  score: number | null;
  /** Players who played (starters and used substitutes). */
  players: EspnLineupPlayer[];
}

export interface EspnMatch {
  date: string | null;
  completed: boolean;
  home: EspnSide;
  away: EspnSide;
  goals: EspnGoal[];
}

/** Cards from a player's plays, in order: a red after a yellow (or a second yellow) is a second yellow. */
export function cardsFromPlays(plays: { clock?: { displayValue?: string }; yellowCard?: boolean; redCard?: boolean }[]): EspnCard[] {
  const cards: EspnCard[] = [];
  for (const x of plays) {
    if (!x.yellowCard && !x.redCard) continue;
    const booked = cards.some((c) => c.type === "yellow_card");
    const type: EspnCardType = x.redCard ? (booked ? "second_yellow" : "red_card") : booked ? "second_yellow" : "yellow_card";
    cards.push({ type, ...parseClock(x.clock?.displayValue) });
  }
  return cards;
}

const MATCH_MINUTES = 90;

/**
 * Lineups with minutes played: a starter plays from 0, a substitute from the minute
 * he came on; either until he was substituted or sent off, else 90.
 */
export function parseEspnSummary(body: string): EspnMatch | null {
  const s = JSON.parse(body);
  const comp = s.header?.competitions?.[0];
  const sideOf = (homeAway: string): EspnSide | null => {
    const r = (s.rosters ?? []).find((x: any) => x.homeAway === homeAway);
    const c = comp?.competitors?.find((x: any) => x.homeAway === homeAway);
    if (!r?.team?.id) return null;
    const players: EspnLineupPlayer[] = [];
    for (const p of r.roster ?? []) {
      if (!p.starter && !p.subbedIn) continue;
      if (!p.athlete?.id) continue;
      const subs = (p.plays ?? []).filter((x: any) => x.substitution).map((x: any) => parseClockMinute(x.clock?.displayValue));
      const red = (p.plays ?? []).find((x: any) => x.redCard);
      const subOn = p.starter ? null : (subs[0] ?? null);
      // A starter's substitution play is his exit; a sub's second one (if any) is.
      const subOff = p.subbedOut ? ((p.starter ? subs[0] : subs[1]) ?? null) : null;
      const sentOff = red ? parseClockMinute(red.clock?.displayValue) : null;
      const on = p.starter ? 0 : (subOn ?? MATCH_MINUTES);
      const off = Math.min(subOff ?? MATCH_MINUTES, sentOff ?? MATCH_MINUTES);
      const stat = (name: string) => Number(p.stats?.find((x: any) => x.name === name)?.value ?? 0) || 0;
      players.push({
        espnId: String(p.athlete.id),
        name: String(p.athlete.displayName ?? ""),
        started: !!p.starter,
        shirtNumber: Number.isFinite(Number(p.jersey)) && p.jersey !== "" && p.jersey != null ? Number(p.jersey) : null,
        position: p.position?.abbreviation && p.position.abbreviation !== "SUB" ? p.position.abbreviation : null,
        subOnMinute: subOn,
        subOffMinute: subOff,
        minutesPlayed: Math.max(p.starter ? 0 : 1, off - on),
        goals: stat("totalGoals"),
        assists: stat("goalAssists"),
        yellowCards: stat("yellowCards"),
        redCards: stat("redCards"),
        cards: cardsFromPlays(p.plays ?? []),
      });
    }
    return { team: { id: String(r.team.id), name: String(r.team.displayName) }, score: scoreOf(c), players };
  };
  const home = sideOf("home");
  const away = sideOf("away");
  if (!home || !away) return null;
  const goals: EspnGoal[] = [];
  for (const k of s.keyEvents ?? []) {
    if (!k.scoringPlay) continue;
    const [scorer, assist] = k.participants ?? [];
    if (!scorer?.athlete?.id || !k.team?.id) continue;
    const text = String(k.type?.text ?? "");
    const type = /own goal/i.test(text) ? "own_goal" : /penalty/i.test(text) ? "penalty_goal" : "goal";
    goals.push({
      teamEspnId: String(k.team.id),
      type,
      scorer: { espnId: String(scorer.athlete.id), name: String(scorer.athlete.displayName ?? "") },
      assist: type !== "own_goal" && assist?.athlete?.id ? { espnId: String(assist.athlete.id), name: String(assist.athlete.displayName ?? "") } : null,
      ...parseClock(k.clock?.displayValue),
    });
  }
  return { date: comp?.date ?? null, completed: !!comp?.status?.type?.completed, home, away, goals };
}

/** A usable lineup: exactly 11 starters on each side. */
export function isCompleteLineup(m: EspnMatch): boolean {
  return [m.home, m.away].every((side) => side.players.filter((p) => p.started).length === 11);
}

/** Simple name key for matching ESPN names to ours: lower case, no accents, brackets or punctuation. */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/ß/g, "ss")
    .replace(/ł/g, "l")
    .replace(/[đð]/g, "d")
    .replace(/þ/g, "th")
    .replace(/ı/g, "i")
    .replace(/\s*\(.*?\)\s*/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
