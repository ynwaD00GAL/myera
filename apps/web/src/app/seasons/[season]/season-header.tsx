import { SeasonPicker } from "@/components/season-picker";
import { PageTitle, Tabs } from "@/components/ui";
import { getSeasons, type SeasonInfo } from "@/lib/data";

/** Title, season picker and tabs shared by a season's pages. */
export async function SeasonHeader({ season, tab }: { season: SeasonInfo; tab: "table" | "matches" }) {
  const seasons = await getSeasons();
  const base = `/seasons/${season.label}`;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle sub={season.status === "current" ? "In progress" : undefined}>Premier League {season.label}</PageTitle>
        <SeasonPicker seasons={seasons.map((s) => s.label)} current={season.label} suffix={tab === "matches" ? "/matches" : ""} />
      </div>
      <Tabs
        active={tab === "table" ? base : `${base}/matches`}
        items={[
          { href: base, label: "Table" },
          { href: `${base}/matches`, label: "Results & fixtures" },
          { href: `/goals?season=${season.label}`, label: "Goals" },
        ]}
      />
    </>
  );
}
