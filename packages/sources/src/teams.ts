/**
 * Every club that has played in the Premier League, with the name variants
 * sources use for it. Resolving is strict: an unknown name is an error, never a
 * silently created duplicate team.
 */
export interface TeamDef {
  slug: string;
  name: string;
  shortName: string;
  tla: string;
  /** Extra spellings beyond what normalizeTeamName already handles. */
  aliases?: string[];
}

export const PL_TEAMS: readonly TeamDef[] = [
  { slug: "arsenal", name: "Arsenal", shortName: "Arsenal", tla: "ARS" },
  { slug: "aston-villa", name: "Aston Villa", shortName: "Aston Villa", tla: "AVL" },
  { slug: "barnsley", name: "Barnsley", shortName: "Barnsley", tla: "BAR" },
  { slug: "birmingham-city", name: "Birmingham City", shortName: "Birmingham", tla: "BIR", aliases: ["Birmingham"] },
  { slug: "blackburn-rovers", name: "Blackburn Rovers", shortName: "Blackburn", tla: "BLB", aliases: ["Blackburn"] },
  { slug: "blackpool", name: "Blackpool", shortName: "Blackpool", tla: "BLP" },
  { slug: "bolton-wanderers", name: "Bolton Wanderers", shortName: "Bolton", tla: "BOL", aliases: ["Bolton"] },
  { slug: "bournemouth", name: "AFC Bournemouth", shortName: "Bournemouth", tla: "BOU", aliases: ["Bournemouth"] },
  { slug: "bradford-city", name: "Bradford City", shortName: "Bradford", tla: "BRA", aliases: ["Bradford"] },
  { slug: "brentford", name: "Brentford", shortName: "Brentford", tla: "BRE" },
  { slug: "brighton", name: "Brighton & Hove Albion", shortName: "Brighton", tla: "BHA", aliases: ["Brighton"] },
  { slug: "burnley", name: "Burnley", shortName: "Burnley", tla: "BUR" },
  { slug: "cardiff-city", name: "Cardiff City", shortName: "Cardiff", tla: "CAR", aliases: ["Cardiff"] },
  { slug: "charlton-athletic", name: "Charlton Athletic", shortName: "Charlton", tla: "CHA", aliases: ["Charlton"] },
  { slug: "chelsea", name: "Chelsea", shortName: "Chelsea", tla: "CHE" },
  { slug: "coventry-city", name: "Coventry City", shortName: "Coventry", tla: "COV", aliases: ["Coventry"] },
  { slug: "crystal-palace", name: "Crystal Palace", shortName: "Crystal Palace", tla: "CRY", aliases: ["Palace"] },
  { slug: "derby-county", name: "Derby County", shortName: "Derby", tla: "DER", aliases: ["Derby"] },
  { slug: "everton", name: "Everton", shortName: "Everton", tla: "EVE" },
  { slug: "fulham", name: "Fulham", shortName: "Fulham", tla: "FUL" },
  { slug: "huddersfield-town", name: "Huddersfield Town", shortName: "Huddersfield", tla: "HUD", aliases: ["Huddersfield"] },
  { slug: "hull-city", name: "Hull City", shortName: "Hull", tla: "HUL", aliases: ["Hull"] },
  { slug: "ipswich-town", name: "Ipswich Town", shortName: "Ipswich", tla: "IPS", aliases: ["Ipswich"] },
  { slug: "leeds-united", name: "Leeds United", shortName: "Leeds", tla: "LEE", aliases: ["Leeds"] },
  { slug: "leicester-city", name: "Leicester City", shortName: "Leicester", tla: "LEI", aliases: ["Leicester"] },
  { slug: "liverpool", name: "Liverpool", shortName: "Liverpool", tla: "LIV" },
  { slug: "luton-town", name: "Luton Town", shortName: "Luton", tla: "LUT", aliases: ["Luton"] },
  { slug: "manchester-city", name: "Manchester City", shortName: "Man City", tla: "MCI", aliases: ["Man City"] },
  { slug: "manchester-united", name: "Manchester United", shortName: "Man United", tla: "MUN", aliases: ["Man United", "Man Utd", "Manchester Utd"] },
  { slug: "middlesbrough", name: "Middlesbrough", shortName: "Middlesbrough", tla: "MID", aliases: ["Boro"] },
  { slug: "newcastle-united", name: "Newcastle United", shortName: "Newcastle", tla: "NEW", aliases: ["Newcastle", "Newcastle Utd"] },
  { slug: "norwich-city", name: "Norwich City", shortName: "Norwich", tla: "NOR", aliases: ["Norwich"] },
  { slug: "nottingham-forest", name: "Nottingham Forest", shortName: "Nott'm Forest", tla: "NFO", aliases: ["Nott'm Forest", "Nottm Forest", "Forest"] },
  { slug: "oldham-athletic", name: "Oldham Athletic", shortName: "Oldham", tla: "OLD", aliases: ["Oldham"] },
  { slug: "portsmouth", name: "Portsmouth", shortName: "Portsmouth", tla: "POR" },
  { slug: "queens-park-rangers", name: "Queens Park Rangers", shortName: "QPR", tla: "QPR", aliases: ["QPR", "Queen's Park Rangers"] },
  { slug: "reading", name: "Reading", shortName: "Reading", tla: "REA" },
  { slug: "sheffield-united", name: "Sheffield United", shortName: "Sheffield Utd", tla: "SHU", aliases: ["Sheffield Utd", "Sheff Utd"] },
  { slug: "sheffield-wednesday", name: "Sheffield Wednesday", shortName: "Sheffield Wed", tla: "SHW", aliases: ["Sheffield Wed", "Sheff Wed"] },
  { slug: "southampton", name: "Southampton", shortName: "Southampton", tla: "SOU" },
  { slug: "stoke-city", name: "Stoke City", shortName: "Stoke", tla: "STK", aliases: ["Stoke"] },
  { slug: "sunderland", name: "Sunderland", shortName: "Sunderland", tla: "SUN" },
  { slug: "swansea-city", name: "Swansea City", shortName: "Swansea", tla: "SWA", aliases: ["Swansea"] },
  { slug: "swindon-town", name: "Swindon Town", shortName: "Swindon", tla: "SWI", aliases: ["Swindon"] },
  { slug: "tottenham-hotspur", name: "Tottenham Hotspur", shortName: "Spurs", tla: "TOT", aliases: ["Tottenham", "Spurs"] },
  { slug: "watford", name: "Watford", shortName: "Watford", tla: "WAT" },
  { slug: "west-bromwich-albion", name: "West Bromwich Albion", shortName: "West Brom", tla: "WBA", aliases: ["West Brom"] },
  { slug: "west-ham-united", name: "West Ham United", shortName: "West Ham", tla: "WHU", aliases: ["West Ham"] },
  { slug: "wigan-athletic", name: "Wigan Athletic", shortName: "Wigan", tla: "WIG", aliases: ["Wigan"] },
  { slug: "wimbledon", name: "Wimbledon", shortName: "Wimbledon", tla: "WIM" },
  { slug: "wolverhampton-wanderers", name: "Wolverhampton Wanderers", shortName: "Wolves", tla: "WOL", aliases: ["Wolves", "Wolverhampton"] },
];

/** Lower-case, drop club suffixes/prefixes ("FC", "AFC"), unify "&"/"and", strip punctuation. */
export function normalizeTeamName(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\ba\.?f\.?c\.?\b|\bf\.?c\.?\b/g, " ")
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const INDEX = new Map<string, TeamDef>();
for (const t of PL_TEAMS) {
  for (const n of [t.name, t.shortName, t.slug.replace(/-/g, " "), ...(t.aliases ?? [])]) {
    const key = normalizeTeamName(n);
    const existing = INDEX.get(key);
    if (existing && existing !== t) throw new Error(`team alias "${n}" is ambiguous`);
    INDEX.set(key, t);
  }
}

/** Returns the club for a source's team name, or undefined if it isn't known. */
export function findTeam(raw: string): TeamDef | undefined {
  return INDEX.get(normalizeTeamName(raw));
}

export class UnknownTeamsError extends Error {
  readonly names: string[];
  constructor(names: Iterable<string>, context: string) {
    const list = [...new Set(names)].sort();
    super(`${context}: unknown team name(s): ${list.join(", ")}. Add them to PL_TEAMS aliases.`);
    this.names = list;
  }
}
