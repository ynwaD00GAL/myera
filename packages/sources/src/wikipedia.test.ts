import { describe, expect, it } from "vitest";
import { findTeam } from "./teams.ts";
import {
  parseClubSeasonArticle,
  parseGoalTemplates,
  parseScorerCell,
  parseWikiDate,
  parseWikiQuery,
  seasonArticleTitles,
  stripNoise,
  wikiSeasonLabel,
} from "./wikipedia.ts";

describe("season titles", () => {
  it("uses en dashes and 1999–2000", () => {
    expect(wikiSeasonLabel(1996)).toBe("1996–97");
    expect(wikiSeasonLabel(1999)).toBe("1999–2000");
    expect(wikiSeasonLabel(2009)).toBe("2009–10");
    expect(seasonArticleTitles("leeds-united", 1996)).toEqual([
      "1996–97 Leeds United F.C. season",
      "1996–97 Leeds United A.F.C. season",
    ]);
  });
});

describe("parseWikiDate", () => {
  it.each([
    ["24 August 1996", "1996-08-24"],
    ["{{Start date|2024|8|17|df=y}}", "2024-08-17"],
    ["{{dts|1997|1|1}}", "1997-01-01"],
    ["August 17, 1996", "1996-08-17"],
    ["17 Aug", "1996-08-17"],
    ["11 May", "1997-05-11"],
    ["no date here", null],
  ])("%s", (text, expected) => {
    expect(parseWikiDate(text, 1996)).toBe(expected);
  });
});

describe("parseGoalTemplates", () => {
  it("reads names on either side, penalties, own goals and added time", () => {
    const g = parseGoalTemplates(
      "[[Mohamed Salah|Salah]] {{goal|23|pen.|67}}<br />{{goal|90+3}} [[Darwin Núñez|Núñez]]\n*[[John Smith (footballer)|Smith]] {{goal|12|o.g.}}",
    );
    expect(g).toEqual([
      { player: "Mohamed Salah", linked: true, minute: 23, addedTime: null, penalty: true, ownGoal: false },
      { player: "Mohamed Salah", linked: true, minute: 67, addedTime: null, penalty: false, ownGoal: false },
      { player: "Darwin Núñez", linked: true, minute: 90, addedTime: 3, penalty: false, ownGoal: false },
      { player: "John Smith (footballer)", linked: true, minute: 12, addedTime: null, penalty: false, ownGoal: true },
    ]);
  });

  it("keeps goals with unknown minutes", () => {
    expect(parseGoalTemplates("[[Ian Wright|Wright]] {{goal|?}}")).toEqual([
      { player: "Ian Wright", linked: true, minute: null, addedTime: null, penalty: false, ownGoal: false },
    ]);
  });
});

describe("parseScorerCell", () => {
  it("expands counts, minutes and own goals", () => {
    const g = parseScorerCell("[[Ian Wright (footballer)|Wright]] (2), [[Dennis Bergkamp|Bergkamp]] 23', 67', Smith (o.g.)");
    expect(g.map((x) => [x.player, x.minute, x.ownGoal, x.linked])).toEqual([
      ["Ian Wright (footballer)", null, false, true],
      ["Ian Wright (footballer)", null, false, true],
      ["Dennis Bergkamp", 23, false, true],
      ["Dennis Bergkamp", 67, false, true],
      ["Smith", null, true, false],
    ]);
  });

  it("counts penalties", () => {
    const g = parseScorerCell("[[Alan Shearer|Shearer]] (3, 1 pen)");
    expect(g).toHaveLength(3);
    expect(g.filter((x) => x.penalty)).toHaveLength(1);
  });

  it("treats an empty cell as no goals", () => {
    expect(parseScorerCell("")).toEqual([]);
  });
});

describe("parseClubSeasonArticle", () => {
  const isLiverpool = (n: string) => findTeam(n)?.slug === "liverpool";

  it("reads football boxes from the club's point of view", () => {
    const wt = `{{Football box collapsible
|date = {{Start date|2024|8|17}}
|team1 = [[Ipswich Town F.C.|Ipswich Town]]
|score = 0–2
|team2 = Liverpool
|goals1 =
|goals2 = [[Diogo Jota|Jota]] {{goal|60}}<br>[[Mohamed Salah|Salah]] {{goal|65}}
}}`;
    const [m] = parseClubSeasonArticle(wt, 2024, isLiverpool);
    expect(m).toMatchObject({ layout: "footballbox", opponent: "Ipswich Town F.C.", date: "2024-08-17", clubIsHome: false, score: [0, 2] });
    expect(m!.clubScorers.map((g) => g.player)).toEqual(["Diogo Jota", "Mohamed Salah"]);
    expect(m!.oppScorers).toEqual([]);
  });

  it("reads results tables (one cell per line or || cells)", () => {
    const wt = `{| class="wikitable"
!Date!!Opponent!!Venue!!Result!!Scorers!!Attendance
|-
|17 August 1996||[[Middlesbrough F.C.|Middlesbrough]]||A||3–3||[[Robbie Fowler|Fowler]] (2), [[Stan Collymore|Collymore]]||30,039
|- style="background:#cfc"
|19 August
|[[Arsenal F.C.|Arsenal]]
|H
|2–0
|[[Steve McManaman|McManaman]] (2)
|38,103
|}`;
    const ms = parseClubSeasonArticle(wt, 1996, isLiverpool);
    expect(ms.map((m) => [m.opponent, m.date, m.clubIsHome, m.score, m.clubScorers.length])).toEqual([
      ["Middlesbrough F.C.", "1996-08-17", false, [3, 3], 3],
      ["Arsenal F.C.", "1996-08-19", true, [2, 0], 2],
    ]);
  });
});

describe("parseWikiQuery", () => {
  it("follows normalization and redirects and reports missing pages", () => {
    const body = JSON.stringify({
      query: {
        normalized: [{ from: "a_b", to: "A b" }],
        redirects: [{ from: "A b", to: "A c" }],
        pages: [
          { title: "A c", revisions: [{ slots: { main: { content: "text" } } }] },
          { title: "Nope", missing: true },
        ],
      },
    });
    const r = parseWikiQuery(body, ["a_b", "Nope"]);
    expect(r.finalTitle.get("a_b")).toBe("A c");
    expect(r.content.get("A c")).toBe("text");
    expect(r.missing.has("Nope")).toBe(true);
  });
});

describe("stripNoise", () => {
  it("drops external-link URLs but keeps their text", () => {
    expect(stripNoise("[http://www.manutd.com/x?id=BE53-94EC 2–2]<br />(1–4)")).toBe("2–2<br />(1–4)");
  });
});

describe("parseClubSeasonArticle: more layouts", () => {
  it("reads row-header dates, prefers Score over Result, and linked venues", () => {
    const wt = `{| class="wikitable"
|-
!scope="col"|Date
!scope="col"|Opponents
!scope="col"|Venue
!scope="col"|Result
!scope="col"|Score<br />F–A
!scope="col"|Scorers
|-
!scope="row"|{{dts|format=dmy|2009|8|15}}
|align="left"|[[Stoke City F.C.|Stoke City]]||[[Britannia Stadium|A]]
|bgcolor="#ffcccc"|L||0–2||align="left"|
|}`;
    const [m] = parseClubSeasonArticle(wt, 2009, (n) => findTeam(n)?.slug === "burnley");
    expect(m).toMatchObject({ opponent: "Stoke City F.C.", date: "2009-08-15", clubIsHome: false, score: [0, 2], clubScorers: [] });
  });

  it("reads {{Fb match2}}", () => {
    const wt = `{{Fb match2
|home=[[Sunderland A.F.C.|Sunderland]] {{flagicon|ENG}}
|away={{flagicon|ENG}} Liverpool
|score=0–1
|date=2008-08-16 17:30
|home-score=
|away-score=[[Fernando Torres|Torres]] {{goal|83}}
}}`;
    const [m] = parseClubSeasonArticle(wt, 2008, (n) => findTeam(n)?.slug === "liverpool");
    expect(m).toMatchObject({ opponent: "Sunderland A.F.C.", date: "2008-08-16", clubIsHome: false, score: [0, 1] });
    expect(m!.clubScorers.map((g) => [g.player, g.minute])).toEqual([["Fernando Torres", 83]]);
  });
});
