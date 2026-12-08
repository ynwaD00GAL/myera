# Premier League Tracker: Build Plan (fresh start)

_Drafted 2026-12-03. v0.2.2 is kept for reference only; no code is carried over._

## 1. Decisions so far

| Topic | Decision |
|---|---|
| Personalization | Users pick a **favorite team** and the **season they started watching**. The app shows a **"Your era" dashboard** (totals since the start season) **plus season-by-season browsing** that starts at that season. |
| Stack | **Next.js (TypeScript)**: one codebase for the web pages and the API. |
| Database | Your **Unraid PostgreSQL 18** container, with its own `ynwa` database and user. |
| Hosting | GitHub repo, GitHub Actions builds a Docker image, and Unraid runs it. |
| Audience | **Public website** (Cloudflare Tunnel plus a domain). |
| History | Start seasons from **1992-93**, with **tiered detail** (older seasons have less). |
| v1 features | League tables, results and fixtures, goals and player stats, current squad |
| Later | Transfer and squad history, second teams, other leagues, iOS app |
| Data policy | **Permitted sources first.** Unofficial feeds only fill gaps, slowly, through the cache. |
| Sign-in | Email + Google + **Apple** (Apple is required if the iOS app offers any other social login) |
| Name | **MyEra** (chosen 2026-12-03, may still change). Repo `github.com/ynwaD00GAL/myera`; User-Agent `MyEra/<version> (+https://github.com/ynwaD00GAL/myera)` |
| Domain / Cloudflare | None yet. Only needed at Phase 6; until then the app runs on your home network. |
| Unraid setup | Unknown whether Compose Manager is installed; Phase 1 includes the steps to check and install it |
| Starting point | **Phase 0 data spike** |

## 2. Architecture

```
GitHub ──push──► GitHub Actions ──► ghcr.io/<you>/ynwa:latest
                                          │  (Unraid pulls new versions)
Unraid ───────────────────────────────────▼──────────────────────────
 docker network "ynwa-net"
 ├─ postgres18        (existing; NOT exposed to the internet)
 │    └─ database ynwa, user ynwa_app
 ├─ ynwa-web          Next.js: pages + /api/v1/* (the iOS app uses this later)
 ├─ ynwa-worker       same image, different command: the ONLY part
 │                    that calls outside data sources, on a schedule
 └─ cloudflared       Cloudflare Tunnel → public HTTPS, no router ports opened
```

**The main rule: users never cause an outside request.** Every page reads from Postgres. The worker fills Postgres on a schedule, once for everyone. The number of calls to data sources stays the same whether you have 1 user or 10,000.

### Repo layout (pnpm monorepo)
```
apps/web/          Next.js app (UI + API routes + auth)
apps/worker/       ingestion jobs (node-cron), same Docker image
packages/db/       Drizzle ORM schema + migrations (tables are created/updated automatically)
packages/sources/  one adapter per data source (fetch → raw cache → parse)
packages/stats/    pure functions: tables, era totals, player aggregates (unit-tested)
docker/            Dockerfile, docker-compose.yml for Unraid
```

## 3. Data strategy (the main concern)

### 3.1 Three layers of caching
1. **Raw cache (`raw_payloads` table).** Every outside response is stored with its source, URL, fetch time, ETag and a content hash. Parsers read from this table, so fixing a parsing bug never means downloading again.
2. **Normalized tables** (matches, goals, appearances and so on), built from the raw cache.
3. **Precomputed stats.** Per team per season, and per player per team per season. "Your era" totals add up those rows (at most about 34 seasons), so they're instant and need no extra fetching.

### 3.2 Freshness rules
| Data | Fetched | Then |
|---|---|---|
| Finished seasons | **Once** (backfill) | Frozen and never fetched again |
| Finished matches (current season) | Once, after the final whistle (+ one recheck after 24h for corrections) | Frozen |
| Fixtures / kick-off times | Once a day | |
| Live scores | Only during match windows, every 2–5 min, with a hard limit per minute | Idle the rest of the week |
| Current squads | Once a week, and daily during transfer windows | |

Each source adapter has its own **rate limiter** (a token bucket) and a polite, identifying User-Agent. It backs off when the source returns errors.

### 3.3 Chosen sources (decided 2026-12-03 after the Phase 0 spike)
| Data | Source | Seasons |
|---|---|---|
| Results (scores, dates, half-time scores) | **openfootball** (CC0) | 1992-93 → last finished season |
| League tables | **Computed from results** + `points_adjustments` | all |
| Goal scorers, player season totals | **Wikipedia club-season articles** (CC BY-SA, MediaWiki API, ≥5s between requests) | 1992-93 → today (minutes only where the article has them) |
| Lineups, per-match player stats, team match stats | **ESPN one-time backfill** (~9,500 matches, 1 request every 3s, run once, then frozen) | 2001-02 → today |
| Current season: fixtures, live scores, squads | **football-data.org** free key (to be tested) | current |
| Cross-check only | football-data.co.uk | 1993-94 → today |

The User-Agent for every source is `<AppName>/<version> (+https://github.com/<you>/<repo>)`, set once the repo exists in Phase 1. No personal email.

### 3.3a Candidate sources (original list, kept for reference)
| Need | Primary (permitted) | Notes |
|---|---|---|
| Results 1992-93 → today | **openfootball** (CC0 / public domain) | JSON per season, no key. [repo](https://github.com/openfootball/football.json) |
| Cross-check results, extra match stats | **football-data.co.uk** CSVs | Free per-season CSVs back to 1993. Licence wording for public reuse to be confirmed. |
| Current season fixtures, live scores, squads | **football-data.org** free key | About 10 req/min with the Premier League included, according to third parties. [policies](https://docs.football-data.org/general/v4/policies.html) |
| League tables | **Computed from results** | No fetch at all. Needs a small `points_adjustments` table for deductions (e.g. Portsmouth 2009-10, Everton 2023-24). |
| Goals, assists, appearances (Tier B detail) | **To be decided in Phase 0** | Options: openfootball goal lines where present, a free-tier API (e.g. GOAL API covers 2021+), or ESPN as a slow gap-filler through the raw cache (once per finished match, never re-fetched) |

**Ruled out: FBref / Stathead as a data source.** A Stathead subscription is a personal query tool, not a data licence. Sports Reference's terms restrict reuse and redistribution, and they block automated traffic over about 10 requests a minute whether you subscribe or not. FBref also lost its advanced Opta stats in January 2026. Stathead can still be useful for **checking our data by hand** (spot-checking scorers and appearances), but nothing from it goes into the app.

**Budget note:** the user is willing to pay a modest amount for data. If Phase 0 finds a gap that free sources can't fill, prefer a **paid API tier whose licence explicitly allows showing the data on a public site**.

**Tiered detail** is then a coverage table per season (`results`, `scorers`, `lineups`, `player_stats`), and the UI only shows the stats that season has.

**Attribution:** a public `/sources` page credits every source, as their licences require.

## 4. Data model (core tables)
- `competitions`, `seasons`, `teams`, `team_seasons` (which 20 clubs played in each season)
- `players`, `squad_memberships` (current squad for v1; history later)
- `matches`, `match_events` (goals, own goals, penalties, cards), `appearances` (lineups and minutes)
- `team_season_stats`, `player_team_season_stats` (precomputed)
- `points_adjustments`, `season_coverage`
- `raw_payloads`, `ingest_runs` (what ran, when, how many calls, errors)
- Auth tables (managed by Better Auth)
- **`user_follows`** (user, competition, team, start_season, is_primary). This is a list, not one column, so **second teams and other leagues need no schema change** later.

## 5. Phases

### Phase 0: Data source spike (do this first; it decides everything else)

**Status 2026-12-03:** results are covered; the scorer and player-stats source is still open. See `spike/out/coverage.md`.
- ✅ **openfootball** has every season from 1992-93 (22 teams, 462 matches) to today, with dates. Half-time scores start in 2000-01. **No goal scorers.** Computed champions and points match history in every season sampled. **It lags the current season by weeks** (60 played against 129), so it's only good for finished seasons.
- ✅ **football-data.co.uk** matches openfootball exactly for 1996-97 → 2024-25 (2,280 matches, every date and score identical). It adds referee, shots, corners, fouls and cards from 2000-01, and xG in 2026-27. It is up to date for the current season. **Terms: "private individuals only"**, so it's for cross-checking unless the owner gives written permission.
- ✅ **football-data.org free key** (tested 2026-12-03) gives the current season's fixtures and results (380 matches; 130 finished), referees, the **live table**, **top scorers with assists**, and **squads** with positions. It **does not** give goal events, bookings or lineups (paid "Deep Data" only). History: 2023 works, 2020 returns **403**, so the free tier covers only recent seasons. ⚠️ The match-detail endpoint returned a **stale** copy (still `TIMED`, no score) seconds after the list endpoint showed the match `FINISHED 1-1`. **Rule:** use the list endpoint as the source of truth, and only freeze a match after it shows `FINISHED` and a later recheck agrees.
- ✅ **Wikipedia, every club in 1996-97:** 18 of 20 articles parse. Of 869 goals, **867 (99.8%) are credited to a named scorer**. The parsed totals plus the two missing clubs (Leeds 28, Newcastle 73) add up to exactly the season's 970 goals. There are three layouts: `{{Football box}}` (both teams' scorers, with minutes), results tables with `||` cells, and tables with one cell per line (the club's own scorers only, minutes sometimes). Newcastle's article is prose, and Leeds's isn't parsed yet. **Gaps** need a fallback: footballbox articles of opponents (which list both sides), the article's "Appearances and goals" season table (in about half of the 1996-97 articles), or manual admin entry.
- ✅ **Wikipedia club-season articles** (CC BY-SA, official MediaWiki API) work for **goal scorers**. In 10 of the 12 club seasons sampled (1993-94 → 2024-25), the parsed scorers **added up to the final score in 347 of 347 matches**, and 100% of scorers link to a player article, which gives a stable player ID. Older articles use a results table with a "Scorers" column (no minutes), and some section headings are links; both need small parser variants. Every match appears in **two** club articles (home and away), so one can fill gaps in the other. Many articles have an "Appearances and goals" table, which gives **player season stats back to the 1990s**. Wikimedia rate-limited us at 1 req/s with a generic User-Agent, so it needs a UA with contact info and slower requests.
- ✅ **ESPN** (unofficial; fills gaps only) has scorers, 16–20-player lineups, per-player stats and team stats from **2001-02** onward, and nothing for 2000-01 or earlier. Date-range queries return HTTP 400; use one date per request.
- 💰 **Paid options** (third-party prices, to be verified): API-Football Pro **$19/mo** (all endpoints; paid plans unlock more history), football-data.org "Deep Data" (scorers and lineups) **from about €29/mo**, Sportmonks **from about €29–34/mo**. Licence terms for public display and for keeping data after cancelling still need checking.

- Write a small script per candidate source: fetch one old season, one recent season and the current season. Record the coverage, field quality, limits and **written terms**.
- Output: `docs/data-sources.md`, a coverage matrix per season and per data type, with decisions on the Tier B source.
- **Gate:** don't build the UI until results and scorers are covered for 1992-93 → today.

### Phase 1: Foundations

**Status 2026-12-03:**
- ✅ Public repo `ynwaD00GAL/myera` (noreply commit email, LF line endings).
- ✅ pnpm 12 monorepo with `apps/web`: Next.js **16.5** (App Router, Tailwind 4, `cacheComponents`, standalone output) and a `/api/health` endpoint. Lint, typecheck and build pass locally, and the standalone server has been tested.
- ✅ Dockerfile (pnpm build → `node:26-alpine` runtime, non-root, healthcheck). `ci.yml` runs lint, typecheck and build. `docker.yml` publishes `ghcr.io/ynwad00gal/myera-web:latest` on `main`.
- Notes: in Next 16, `typecheck` must run `next typegen` first (route types are generated). Next 16 differs from older docs, so read `apps/web/node_modules/next/dist/docs/` before writing app code (see `apps/web/AGENTS.md`).
- ✅ Unraid: database `myera` owned by role `myera_app` in the existing `postgresql18` container, reached at `192.168.4.30:5432` on the LAN (no custom Docker network needed). Compose Manager Plus stack `myera` (from `deploy/unraid/compose.yaml`, password in the stack's `.env`) serves the app at `http://192.168.4.30:3000`.
- ✅ `packages/db`: Drizzle 0.45 schema (19 tables, snake_case in Postgres), first migration `0000_init` applied to the Unraid database. Constraints checked: one match per pairing per season, no team playing itself, finished matches need a score, one primary team per user. Scripts: `pnpm --filter @myera/db generate | migrate | check:db | studio` (they read the repo-root `.env`).
- ✅ `packages/stats` (league table: points, GD, goals scored, deductions; unit-tested) and `packages/sources` (`SourceClient`: raw_payloads cache first, per-source spacing, retries with backoff, ETag revalidation, repo-URL User-Agent; the 51-club registry with strict name matching; openfootball parser).
- ✅ `apps/worker` CLI: `pnpm --filter @myera/worker worker <migrate|seed|backfill-results|rebuild-stats|setup> [--from --to --force --dry-run]`. Every run is logged in `ingest_runs`.
- ✅ **Results backfill done (2026-12-03):** 1992-93 → 2025-26, 13,166 matches, all 34 seasons validated (club count, full double round-robin, dates, scores) and frozen. 34 requests to GitHub in total; reruns cost zero. Every champion and points total matches the record, as do the four deductions (Middlesbrough 1996-97, Portsmouth 2009-10, Everton and Forest 2023-24). Half-time scores: 1998-99 and 2000-01 onward (the files omit 0-0 half-times on 0-0 matches; filled in).
- ✅ Worker image `ghcr.io/ynwad00gal/myera-worker:latest` (Dockerfile target `worker`; Node runs the TypeScript directly). Container mode `serve`: migrate on start, then daily jobs at `WORKER_DAILY_AT` (UTC, default 04:00): `seed` + `backfill-results` (no requests while every finished season is frozen). `docker.yml` builds both images, smoke-tests each, and only then pushes. Added to `deploy/unraid/compose.yaml`.
- ✅ Worker running on Unraid (2026-12-04): migrated, seeded, found all 34 seasons frozen, waiting for 04:00 UTC.
- ✅ Nightly backups: `myera-backup` container (`postgres:18-alpine`) dumps to `/mnt/user/backups/myera` at 03:30 UTC, keeps 14 days. First dump 308 KB; **test restore into a scratch database succeeded 2026-12-04**. Procedures: [`deploy/unraid/README.md`](deploy/unraid/README.md).
- **Phase 1 complete.**
- ✅ Off-site copy (2026-12-05): `myera-offsite` (`rclone/rclone:1`) copies the dumps to Google Drive (`gdrive:myera-backups`, scope `drive.file`) at 03:45 UTC and on start; never overwrites, keeps 60 days there and always the newest 7. Script tested against a stand-in for rclone (no config, normal pruning, stopped backups). One-time setup and restore-from-Drive steps in the Unraid README.
- Create the GitHub repo, the pnpm monorepo and the Next.js app, plus lint, test and type-check in CI.
- Dockerfile (one image, two commands). GitHub Actions pushes to GHCR.
- ✅ **Web tests (2026-12-05):** `apps/web/test/` has a made-up four-club league (`fixture.ts`, results worked out by hand). `pnpm test` runs every data function against it in PGlite (in-process Postgres, no server needed): tables, matches, scorers, assisters, squads, era, players, search, match pages. CI then seeds the same league into a throwaway Postgres 18, starts the built site and loads one page of every kind (`smoke.ts`), failing on an error status, a crashed render (streamed error digest), missing content, or a missing page that doesn't show not-found. `seed.ts` refuses any database that already has seasons.
- **Unraid:** create the `ynwa` database and user in your Postgres container, a `ynwa-net` Docker network, and a docker-compose stack (Compose Manager plugin). I'll write these steps out for you.
- Nightly `pg_dump` to the Unraid array, and a tested restore.

### Phase 2: Data layer

**Status 2026-12-04: goal scorers done (Wikipedia).**
- `backfill-scorers` job: one MediaWiki API request per season fetches all ~20 club-season articles; parses `{{Football box}}`, `{{Fb match2}}` and results tables (row-header dates, Score vs Result columns, linked venues, URL-wrapped scores). Each parsed match is linked to the stored openfootball match by opponent + date (±3 days) and must agree on the score; a team's scorers are kept **only if their count equals its goals**, preferring lists with minutes, then the club's own article (every match appears in two articles).
- Players are keyed by Wikipedia article title with redirects resolved (50 titles per request); 3,002 players.
- Result: 34,888 goal events for 35,478 goals (**98.3% credited**), 2,275 penalties, 1,137 own goals; all 682 club articles found; 75 requests in total. Most seasons 99–100%; weakest 1998-99/2003-04 (~93%) and 2009-10 (~94%; Spurs' article is prose). Minutes: complete from 2009-10.
- Check against the official all-time list: Kane 213, Agüero 184, Henry 175 exact; Shearer 258 (260), Cole 184 (187), Rooney 201 (208), Lampard 168 (177), Fowler 157 (163), Defoe 154 (162). The shortfalls are matches where neither article's scorers add up, so they are left blank rather than guessed.
- `player_team_season_stats` now holds goals and penalty goals per player per team per season (other columns null until apps tables / ESPN). `season_coverage.scorers` is `partial` for 22 seasons, `full` for 12.
- Fixed on the way: openfootball files omit years, so the July 2020 restart of 2019-20 had been stored as July 2019; dates now roll forward when they would go back in time, and every stored date was re-checked (no other season affected).
- ✅ **Appearances (2026-12-04):** `backfill-appearances` reads the same cached articles' stats tables: `{{Efs player}}` / `{{Extended football squad player}}` templates and hand-written wikitables (multi-row headers expanded; League column chosen over League Cup/Total; cells "30(1)", "31 (1)", "20+1"). A club's table is accepted only if league starts sum to 11 × matches within ±2 (or plain totals fall in the possible range); "a(b)" is read as starts(subs) or total(subs), whichever fits. Result: **464 of 686 club-seasons**, 12,566 player rows, 4,544 players in total; starts per club-season 416–418 (462 in 22-club seasons). Spot check 1996-97 Man Utd matches the article (Neville 30+1, Irwin 29+2, Schmeichel 36). Weakest: 1992-95 and 2016-19 (other table layouts or no table). Only 47 new requests (player redirects).
- Note: a player with appearances but no goal events has `goals` null, not 0; the UI should show 0 when that season's scorers coverage is full for the club.
- ✅ **ESPN lineups (2026-12-04):** `backfill-lineups` maps every finished match from 2001-02 to an ESPN event (one team-schedule request per club, ~19 per season; date-range scoreboards return nothing), then fetches one summary per match (1 request / 3 s). Responses are trimmed before caching (~250 KB → ~15 KB). A match is stored in `appearances` (starters, subs, shirt, position, sub on/off minute, minutes) only if both sides have exactly 11 starters and ESPN's score equals ours. Minutes: starters from 0, subs from their sub-on minute, until substituted, sent off or 90. ESPN players are linked to ours by name within the club-season squad, then by name anywhere (word order, accents, spaces ignored; single unclaimed match only), then by the club's squads within ±3 seasons; else a new player. Season totals: minutes for clubs whose every match has a lineup; apps/starts/subs from ESPN only where Wikipedia had no table. Daily worker budget: 1,200 requests.
- ✅ **Assists and cards (2026-12-05):** from the cached ESPN summaries, no extra requests (`backfill-match-details`; also run per match by `backfill-lineups`). Per match: assists per player (`appearances.assists`) and bookings (`match_events`, source `espn`; a red after a yellow is a second yellow). The assister is set on our own goal rows: from 2012-13 ESPN names one per goal (paired by team, scorer and minute ±2); 2002-03 to 2011-12 only has per-match assist counts, so a goal gets its assister only when unambiguous (a side's one goal, one player with one assist). Season totals (assists, yellow/red) for clubs whose every match has a lineup. Checked on 2017-18: De Bruyne 16, Sané 15, Silva and Sterling 11, as officially. Nothing before 2002-03 (ESPN has no assists there).
  - Full run over every season (2026-12-05): 2012-13 to 2025-26 cover every season fully (661 to 860 goals with an assister each season, e.g. 733 in 2017-18). 2002-03 to 2011-12 are partial (148 to 201 goals each). 2001-02 has none. That is 1,095 to 1,685 cards a season, and 845 for 2001-02, from its 272 matches.
  - Lineups after the second run: every season 2002-03 on has 357 to 380 of its 380 matches. 2009-10 recovered to 361/380, with 136 appearances moved to ESPN's correct player where a duplicate existed.
  - 2006-07: 373/380 (7 skipped: ESPN lists 12 starters for one side); totals check out (Reina 35 starts, 3,150 min; Gerrard 36 apps, 7 goals); 518 of 533 ESPN players linked to existing players. 2001-02: 272/380 (ESPN has no lineups for 107 matches).
- ✅ **Current season (2026-12-04):** `sync-current` loads the football-data.org match list (fixtures, kick-off times, scores, half-times, referee), upserting only rows that changed and never touching frozen matches (finished > 3 days). The worker polls every 2 minutes while matches are on (`--live`: yesterday + today only), wakes 5 minutes before each kick-off, and runs a full sync with a standings cross-check at least every 6 hours. First run: 380 fixtures, 130 results; computed table **identical to the official standings** (Arsenal 30). At most 3 responses kept per request. Needs `FOOTBALL_DATA_TOKEN` in the Unraid ENV file.
- ✅ **Current-season scorers (2026-12-05):** `sync-current-scorers` runs the backfill's Wikipedia parser on the season in progress after every full current-season sync (≥ every 6 h); articles are refetched only when the cached copy is over 3 h old, the run stops early when nothing was refetched, and only the latest 2 copies per request are kept. Same exact-count rule. First run: 20/20 articles, every goal of 130 matches credited with minutes; top 12 match football-data.org's scorer list except Calvert-Lewin (Wikipedia 6, football-data 5) and a naming difference (Oli/Oliver McBurnie).
- Not yet for the current season: goal scorers and appearances (the free tier has no match events; Wikipedia club articles are updated during the season, so `backfill-scorers` / `backfill-appearances` can include the current season later).

- Drizzle schema and migrations. Source adapters with rate limiting and the raw cache.
- Historical backfill from 1992-93, then freeze those seasons.
- Table calculator, checked against the known final tables for every season.

### Phase 3: Accounts and onboarding
- ✅ **Without accounts (2026-12-04):** `/era` picks the club and start season (any season from 1992-93 or the club's first PL season); the choice is kept in a cookie (`myera_era`, `club/1996-97`) and highlighted on the home page. Each era has its own URL, `/era/<club>/<season>`, so it works without signing in and can be shared. When accounts arrive, the cookie's choice becomes the user's `user_follows` row. Still to do: Better Auth (needs a public domain for Google/Apple callbacks, so Phase 6 timing).
- ✅ **Accounts (2026-12-08):** Better Auth 1.7 (email + password) on the Drizzle adapter; tables `users`, `sessions`, `accounts`, `verifications` (migration `0002_auth`), and `user_follows.user_id` now references `users` (cascade). `/sign-up` asks for name, email, password **and the club and start season** in one form (pre-filled from the era cookie), saves them as the primary `user_follows` row and opens that era. `/sign-in`, `/account` (change club/season, sign out), `/welcome` (a signed-in user without a club, e.g. future Google/Apple sign-ins). Header shows Sign in / Sign up or the user's name. Home, `/era` and the era dashboard use the account's era when signed in, the cookie otherwise. **Club colour themes:** `src/lib/club-colors.ts` (all 51 clubs; header text ≥ 4.5:1 contrast, tested) generates `html[data-club=…]` CSS; a `myera_theme` cookie read by a tiny script in `<head>` applies it before first paint, and `ThemeSync` keeps it in step with the session. Header, stripe, buttons, active tabs and the highlighted table row take the club's colours. Needs `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` in the stack's `.env`. **Password reset (2026-12-08):** "Forgot password?" on sign-in → `/forgot-password` emails a one-hour, single-use link through Resend's HTTP API (`RESEND_API_KEY`, `EMAIL_FROM`; no SDK) → Better Auth checks the token and opens `/reset-password` → new password, every session of the account is revoked, back to sign-in. Same answer whether or not the address has an account; at most one email per address per 3 minutes and 5 requests per client per 15 minutes (in memory). Without a key: links are logged to the console in development, and production says reset isn't set up. Still to do: email verification (Resend is now in place), Google, Apple, account deletion, sign-in rate limits behind the public domain (Phase 6).
- Better Auth: email + password (with verification and reset through a free email tier such as Resend), Google, Apple.
- Onboarding: pick the team (only clubs that have played in the Premier League), then the start season (from 1992-93, or the club's first Premier League season).
- Settings: change the team or start season.

### Phase 4: v1 features
- ✅ **Web pages (2026-12-04):** home (live table, latest results, next fixtures), all seasons, season table + top scorers, results & fixtures, club season (squad apps/goals, results), and the **Your era dashboard** (titles, top-four finishes, average finish, win rate, finishing-position chart, totals, best/worst season, biggest wins/defeats, top scorers and appearances, season by season). Data is cached per season (about a minute for the current season, a day for finished ones). **Player pages** (`/players` search, accent-insensitive; `/players/<slug>`: goals, penalties, appearances, hat-tricks, season by season, clubs, most goals in a match with minutes); player names link there from squads, top scorers and the era dashboard. **Match pages** (`/seasons/<season>/matches/<home>-v-<away>`): score, half-time, venue/referee where known, goals with minutes (pen/og; "scorer unknown" when sources fall short), both lineups (GK→D→M→F, shirt numbers, sub on/off minutes, minutes played, goal markers), and every other Premier League meeting with the home side's record; scores in result lists, the era dashboard and player pages link there. Assists ("(De Bruyne)" after a goal, A badge in lineups) and cards on match pages; Most assists on season pages; assists and cards columns in club squads; assists on player pages. **Goals page (2026-12-07)** (`/goals`): every goal with a known scorer (35,273 of 35,863), with minute, scorer, assister, type (goal / penalty / own goal), the club it counted for, a link to the match, the score after the goal and a Winner / Equaliser tag (only when every goal of the match is known with its minute). Filters: season, scored for, scored against, type, scorer name; ordered newest, oldest or latest in the match; 100 per page. A summary shows penalty, own-goal and assist shares, goals by 15-minute period, and how many goals in scope have no known scorer. Linked from the header and a Goals tab on season pages. **Matches page (2026-12-07)** (`/matches`): every played match across seasons (13,306), 50 per page, each linking to its match page; filters for season, club, opponent and result (from the club's side when a club is chosen), ordered newest, oldest, most goals or biggest margin; rows show half-time and scorers per side ("Salah 26', 67' pen", "N scorers unknown"); summary tiles (home/draw/away split, goals per match, goalless draws, or the club's W-D-L and goals). **Match pages** gained a goal-by-goal table (minute, scorer, assist, type, running score with Opener / Equaliser / Winner when every goal is known with its minute) and a "Before kick-off" panel: both clubs' league position, record, GD and points from results on earlier dates (deductions not applied), the reverse fixture that season, and card counts. Not yet: `/api/v1`.
- **Your era dashboard:** W/D/L, goals, best and worst seasons, top scorers since the start season, finishing positions over time.
- **League tables:** final table per season and the live current table. The user's team is highlighted.
- **Results and fixtures:** every match since the start season, filterable by season, with a match page showing goals.
- **Goals and player stats:** per season and for "your era" (top scorers, assists, appearances, cards), within each season's coverage tier.
- **Current squad.**
- All data comes through `/api/v1/*` handlers that the pages also use, so the iOS app reuses them.

### Phase 5: Live season worker
- Schedules for match days and quiet days, recalculating after matches, and an `ingest_runs` dashboard (admin only).
- Alerts (e.g. Discord webhook or email) when a source fails or its format changes.

### Phase 6: Public launch
- Domain plus Cloudflare Tunnel, HTTPS, and security headers.
- Rate limits on sign-in and the API. Postgres is never exposed.
- Privacy policy, terms, the `/sources` attribution page, and account deletion (a legal requirement for the App Store too).
- Uptime monitoring and log review.

### Later (roadmap)
1. Transfer and squad history (admin entry + Wikipedia import)
2. Second team (more `user_follows` rows plus a team switcher)
3. Other leagues (new competitions plus a source adapter for each)
4. iOS app (SwiftUI or Expo, decided then). It uses `/api/v1` with token auth and Sign in with Apple.

## 6. Risks
| Risk | Mitigation |
|---|---|
| A free source changes or shuts down | Adapter per source, raw cache, alerts; historical data already stored |
| Licence doesn't allow public reuse | Phase 0 terms check; prefer CC0/permitted; attribution page |
| Home server downtime | Acceptable for v1; Cloudflare can serve a static "down for maintenance" page |
| Database loss | Nightly pg_dump + tested restore |
| Scope creep | Phase 0 gate; roadmap items stay out of v1 |
