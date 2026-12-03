# Phase 0 data spike

Throwaway scripts that measure what free data sources cover. No dependencies (Node 23.6+ runs `.ts` directly).

```bash
node openfootball.ts   # results from openfootball (CC0)
node fdcouk.ts         # results + match stats from football-data.co.uk (cross-check only)
node report.ts         # cross-check both → out/coverage.md
node wikipedia.ts      # goal scorers from Wikipedia club-season articles (CC BY-SA)
node espn.ts           # how far back ESPN has scorers/lineups (gap-filler only)
node wikipedia90s.ts   # scorer coverage for all 20 clubs in 1996-97
node --env-file=.env footballdataorg.ts   # current season via free API key (needs .env, see .env.example)
```

Every response is cached in `raw/` (one file per URL), so re-runs make **zero** network requests.
Delete a file in `raw/` to refetch it. Requests to the same host are spaced 2s apart.
