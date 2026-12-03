// League table computed purely from results (3 pts win / 1 draw), before any points deductions.
export interface Result {
  home: string;
  away: string;
  ft: [number, number] | null;
}

export interface Row {
  team: string; p: number; w: number; d: number; l: number; gf: number; ga: number; pts: number;
}

export function computeTable(matches: Result[]): Row[] {
  const rows = new Map<string, Row>();
  const row = (t: string) => {
    let r = rows.get(t);
    if (!r) rows.set(t, (r = { team: t, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }));
    return r;
  };
  for (const m of matches) {
    const h = row(m.home);
    const a = row(m.away);
    if (!m.ft) continue;
    const [hg, ag] = m.ft;
    h.p++; a.p++;
    h.gf += hg; h.ga += ag; a.gf += ag; a.ga += hg;
    if (hg > ag) { h.w++; a.l++; h.pts += 3; }
    else if (hg < ag) { a.w++; h.l++; a.pts += 3; }
    else { h.d++; a.d++; h.pts++; a.pts++; }
  }
  return [...rows.values()].sort(
    (x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf,
  );
}
