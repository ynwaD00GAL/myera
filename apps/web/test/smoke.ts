// Loads one page of every kind from a running server (seeded with test/fixture.ts) and
// fails on an error status, a crashed render, or missing content:
//   BASE_URL=http://localhost:3000 node test/smoke.ts
export {};

const base = process.env.BASE_URL ?? "http://localhost:3000";
// Errors thrown while rendering are streamed as E{"digest":"..."} entries (quotes escaped
// inside the inline scripts). notFound() inside a streamed page keeps status 200 and sends
// this digest; any other digest is a crash.
const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";
const digests = (body: string) => [...body.matchAll(/digest\\?":\\?"([^"\\]+)/g)].map((m) => m[1]!);
const crashes = (body: string) => digests(body).filter((d) => d !== NOT_FOUND && !d.startsWith("NEXT_REDIRECT"));

const pages: [path: string, ...expected: string[]][] = [
  ["/", "Reds FC"],
  ["/seasons", "2000-01", "Blue Rovers"],
  ["/seasons/2000-01", "Sam Striker", "Most assists", "Green Athletic"],
  ["/seasons/2002-03", "Reds FC"],
  ["/seasons/2000-01/matches", "Blue Rovers", "White Town"],
  ["/seasons/2000-01/reds-fc", "Gil Keeper", "Cal Sub"],
  ["/seasons/2000-01/matches/reds-fc-v-blue-rovers", "Ana Assist", "Bo Back", "Red Park", "Goal by goal", "Winner", "Opening day"],
  ["/seasons/2000-01/matches/blue-rovers-v-reds-fc", "Before kick-off", "Earlier this season"],
  ["/matches", "Goalless draws", "Striker 10"],
  ["/matches?club=reds-fc&result=loss", "Reds FC won", "Blue Rovers"],
  ["/seasons/2002-03/matches/reds-fc-v-blue-rovers", "Reds FC"],
  ["/players", "Sam Striker"],
  ["/players?q=zivkovic", "Živković"],
  ["/players/sam-striker", "Sam Striker", "Greens"],
  ["/goals", "Sam Striker", "Ana Assist", "Equaliser", "Winner"],
  ["/goals?season=2000-01&type=own_goal", "Bo Back", "Own goal"],
  ["/era", "Amber City"],
  ["/era/reds-fc/2000-01", "Sam Striker", "Green Athletic"],
  ["/api/health", '"status":"ok"'],
];
const missing = ["/seasons/1980-81", "/goals?season=1980-81", "/matches?club=nobody-fc", "/seasons/2000-01/amber-city", "/seasons/2000-01/matches/green-athletic-v-amber-city", "/players/nobody", "/era/nobody-fc/2000-01"];

let failures = 0;
const fail = (path: string, why: string) => {
  failures++;
  console.error(`FAIL ${path}: ${why}`);
};

for (const [path, ...expected] of pages) {
  const res = await fetch(base + path);
  const body = await res.text();
  if (res.status !== 200) fail(path, `status ${res.status}`);
  else if (crashes(body).length) fail(path, `crashed while rendering (digest ${crashes(body).join(", ")})`);
  else if (digests(body).includes(NOT_FOUND)) fail(path, "rendered the not-found page");
  else {
    const absent = expected.filter((t) => !body.includes(t));
    if (absent.length) fail(path, `missing ${absent.map((t) => JSON.stringify(t)).join(", ")}`);
    else console.log(`ok   ${path}`);
  }
}
for (const path of missing) {
  const res = await fetch(base + path);
  const body = await res.text();
  if (res.status === 404 || digests(body).includes(NOT_FOUND)) console.log(`ok   ${path} (not found)`);
  else fail(path, "expected the not-found page");
}

if (failures) {
  console.error(`${failures} page check(s) failed`);
  process.exit(1);
}
console.log(`all ${pages.length + missing.length} pages ok`);
