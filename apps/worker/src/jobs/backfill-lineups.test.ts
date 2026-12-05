import { describe, expect, it } from "vitest";
import { compactKey, matchPlayerName, wordsKey } from "./backfill-lineups.ts";

const squad = [
  { id: 1, name: "Ole Gunnar Solskjær" },
  { id: 2, name: "Cristiano Ronaldo" },
  { id: 3, name: "Gary Neville" },
  { id: 4, name: "Phil Neville" },
  { id: 5, name: "Mark González" },
];

it("wordsKey ignores word order and accents", () => {
  expect(wordsKey("John Obi Mikel")).toBe(wordsKey("Mikel John Obi"));
  expect(wordsKey("Thomas Sorensen")).toBe(wordsKey("Thomas Sørensen"));
  expect(compactKey("Lee Donggook")).toBe(compactKey("Lee Dong-gook"));
});

describe("matchPlayerName", () => {
  it("matches the same name, ignoring accents", () => {
    expect(matchPlayerName("Ole Gunnar Solskjaer", squad)).toBe(1);
    expect(matchPlayerName("Mark Gonzalez", squad)).toBe(5);
  });
  it("matches surname and first initial", () => {
    expect(matchPlayerName("G. Neville", squad)).toBe(3);
    expect(matchPlayerName("Philip Neville", squad)).toBe(4);
  });
  it("matches one name inside the other", () => {
    expect(matchPlayerName("Ronaldo", squad)).toBe(2);
  });
  it("refuses when ambiguous or absent", () => {
    expect(matchPlayerName("Neville", squad)).toBeNull();
    expect(matchPlayerName("Wayne Rooney", squad)).toBeNull();
  });
});
