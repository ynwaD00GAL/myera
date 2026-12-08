/**
 * Club colours for the signed-in user's theme. `primary` fills the header and buttons,
 * `ink` is the text drawn on it (checked for contrast in test/club-colors.test.ts), and
 * `accent` is the second club colour, used for the stripe under the header.
 */
export interface ClubColors {
  primary: string;
  ink: string;
  accent: string;
}

const W = "#ffffff";

export const CLUB_COLORS: Record<string, ClubColors> = {
  arsenal: { primary: "#db0007", ink: W, accent: "#9c824a" },
  "aston-villa": { primary: "#670e36", ink: W, accent: "#95bfe5" },
  barnsley: { primary: "#c8102e", ink: W, accent: "#1d1d1b" },
  "birmingham-city": { primary: "#0038a8", ink: W, accent: "#d9dde3" },
  "blackburn-rovers": { primary: "#00609c", ink: W, accent: "#d9dde3" },
  blackpool: { primary: "#f68712", ink: "#1a1a1a", accent: "#1a1a1a" },
  "bolton-wanderers": { primary: "#1b2b5c", ink: W, accent: "#e3001b" },
  bournemouth: { primary: "#c8102e", ink: W, accent: "#111111" },
  "bradford-city": { primary: "#7a1d3e", ink: W, accent: "#fdb913" },
  brentford: { primary: "#d20a11", ink: W, accent: "#140e0c" },
  brighton: { primary: "#0057b8", ink: W, accent: "#d9dde3" },
  burnley: { primary: "#6c1d45", ink: W, accent: "#99d6ea" },
  "cardiff-city": { primary: "#0070b5", ink: W, accent: "#d11524" },
  "charlton-athletic": { primary: "#c8102e", ink: W, accent: "#d9dde3" },
  chelsea: { primary: "#034694", ink: W, accent: "#dba111" },
  "coventry-city": { primary: "#6cabdd", ink: "#062a4f", accent: "#062a4f" },
  "crystal-palace": { primary: "#1b458f", ink: W, accent: "#c4122e" },
  "derby-county": { primary: "#141414", ink: W, accent: "#d9dde3" },
  everton: { primary: "#003399", ink: W, accent: "#d9dde3" },
  fulham: { primary: "#111111", ink: W, accent: "#cc0000" },
  "huddersfield-town": { primary: "#0e63ad", ink: W, accent: "#d9dde3" },
  "hull-city": { primary: "#f5a12d", ink: "#111111", accent: "#111111" },
  "ipswich-town": { primary: "#0044a9", ink: W, accent: "#de2c37" },
  "leeds-united": { primary: "#1d428a", ink: W, accent: "#ffcd00" },
  "leicester-city": { primary: "#003090", ink: W, accent: "#fdbe11" },
  liverpool: { primary: "#c8102e", ink: W, accent: "#00b2a9" },
  "luton-town": { primary: "#f78f1e", ink: "#002d62", accent: "#002d62" },
  "manchester-city": { primary: "#6cabdd", ink: "#1c2c5b", accent: "#1c2c5b" },
  "manchester-united": { primary: "#c70101", ink: W, accent: "#fbe122" },
  middlesbrough: { primary: "#d10a11", ink: W, accent: "#d9dde3" },
  "newcastle-united": { primary: "#241f20", ink: W, accent: "#41b6e6" },
  "norwich-city": { primary: "#fff200", ink: "#00522a", accent: "#00a650" },
  "nottingham-forest": { primary: "#c8102e", ink: W, accent: "#d9dde3" },
  "oldham-athletic": { primary: "#004b9b", ink: W, accent: "#d9dde3" },
  portsmouth: { primary: "#001489", ink: W, accent: "#d11524" },
  "queens-park-rangers": { primary: "#1d5ba4", ink: W, accent: "#d9dde3" },
  reading: { primary: "#004494", ink: W, accent: "#d9dde3" },
  "sheffield-united": { primary: "#d71f2f", ink: W, accent: "#0d171a" },
  "sheffield-wednesday": { primary: "#1e4b9c", ink: W, accent: "#d9dde3" },
  southampton: { primary: "#c8102e", ink: W, accent: "#130c0e" },
  "stoke-city": { primary: "#d0262b", ink: W, accent: "#1b449c" },
  sunderland: { primary: "#d4122a", ink: W, accent: "#211e1f" },
  "swansea-city": { primary: "#121212", ink: W, accent: "#d9dde3" },
  "swindon-town": { primary: "#c8001c", ink: W, accent: "#d9dde3" },
  "tottenham-hotspur": { primary: "#132257", ink: W, accent: "#d9dde3" },
  watford: { primary: "#fbee23", ink: "#11210c", accent: "#ed2127" },
  "west-bromwich-albion": { primary: "#122f67", ink: W, accent: "#d9dde3" },
  "west-ham-united": { primary: "#7a263a", ink: W, accent: "#1bb1e7" },
  "wigan-athletic": { primary: "#1d59af", ink: W, accent: "#d9dde3" },
  wimbledon: { primary: "#0a2c6b", ink: W, accent: "#ffe600" },
  "wolverhampton-wanderers": { primary: "#fdb913", ink: "#231f20", accent: "#231f20" },
};

/** Cookie holding the signed-in user's club slug, read before first paint to theme the page. */
export const THEME_COOKIE = "myera_theme";

/**
 * CSS for every club theme: `html[data-club="liverpool"] { --club: …; }`. It's static,
 * so it ships in the prerendered shell and a themed page never flashes the default colours.
 */
export function clubThemeCss(): string {
  return Object.entries(CLUB_COLORS)
    .map(
      ([slug, c]) =>
        `html[data-club="${slug}"]{--club:${c.primary};--club-ink:${c.ink};--club-accent:${c.accent};--header-bg:${c.primary};--header-ink:${c.ink}}`,
    )
    .join("\n");
}

/**
 * Runs in <head> before the body paints: copies the theme cookie onto <html data-club>.
 * Only slug-shaped values are applied (the CSS has no rule for anything else anyway).
 */
export function themeBootScript(): string {
  return `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([a-z0-9-]+)/);if(m)document.documentElement.dataset.club=m[1]}catch(e){}})()`;
}

/** WCAG relative-luminance contrast ratio between two #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}
