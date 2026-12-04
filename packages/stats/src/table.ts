/**
 * League table computed purely from results: 3 points for a win, 1 for a draw,
 * then points adjustments (deductions). Pure function, no I/O.
 */

export interface ResultInput<T extends string | number = number> {
  home: T;
  away: T;
  /** Full-time score; null means not played yet (the match is ignored). */
  score: readonly [number, number] | null;
}

export interface TableRow<T extends string | number = number> {
  team: T;
  position: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  homeWon: number;
  homeDrawn: number;
  homeLost: number;
  awayWon: number;
  awayDrawn: number;
  awayLost: number;
  pointsAdjustment: number;
  points: number;
}

/**
 * Order: points, goal difference, goals scored. (The Premier League's later
 * tie-breakers, such as head-to-head, have never been needed for a final position
 * that these three don't settle; ties after them keep the same position number.)
 */
export function computeTable<T extends string | number>(
  results: readonly ResultInput<T>[],
  options: { teams?: readonly T[]; adjustments?: ReadonlyMap<T, number> } = {},
): TableRow<T>[] {
  const rows = new Map<T, TableRow<T>>();
  const row = (team: T): TableRow<T> => {
    let r = rows.get(team);
    if (!r) {
      r = {
        team, position: 0, played: 0, won: 0, drawn: 0, lost: 0,
        goalsFor: 0, goalsAgainst: 0, goalDifference: 0,
        homeWon: 0, homeDrawn: 0, homeLost: 0, awayWon: 0, awayDrawn: 0, awayLost: 0,
        pointsAdjustment: 0, points: 0,
      };
      rows.set(team, r);
    }
    return r;
  };

  for (const t of options.teams ?? []) row(t);

  for (const m of results) {
    const h = row(m.home);
    const a = row(m.away);
    if (!m.score) continue;
    const [hg, ag] = m.score;
    h.played++;
    a.played++;
    h.goalsFor += hg;
    h.goalsAgainst += ag;
    a.goalsFor += ag;
    a.goalsAgainst += hg;
    if (hg > ag) {
      h.won++; h.homeWon++; a.lost++; a.awayLost++;
    } else if (hg < ag) {
      a.won++; a.awayWon++; h.lost++; h.homeLost++;
    } else {
      h.drawn++; h.homeDrawn++; a.drawn++; a.awayDrawn++;
    }
  }

  for (const r of rows.values()) {
    r.goalDifference = r.goalsFor - r.goalsAgainst;
    r.pointsAdjustment = options.adjustments?.get(r.team) ?? 0;
    r.points = r.won * 3 + r.drawn + r.pointsAdjustment;
  }

  const cmp = (x: TableRow<T>, y: TableRow<T>) =>
    y.points - x.points || y.goalDifference - x.goalDifference || y.goalsFor - x.goalsFor;

  const sorted = [...rows.values()].sort((x, y) => cmp(x, y) || String(x.team).localeCompare(String(y.team)));
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1];
    r.position = prev && cmp(prev, r) === 0 ? prev.position : i + 1;
  });
  return sorted;
}
