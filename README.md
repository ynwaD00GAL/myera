# MyEra

Premier League stats from the season *you* started watching.
Pick your club and your first season; MyEra shows your era: results, tables, scorers and player stats from then to now.

**Status:** planning / data-source spike. See [PLAN.md](PLAN.md).

## Data sources
MyEra caches all data server-side and never calls a data source on behalf of a visitor.
Results: [openfootball](https://github.com/openfootball) (CC0). Scorers: Wikipedia (CC BY-SA).
Current season: [football-data.org](https://www.football-data.org). Full credits will be on the site's `/sources` page.

## Repo layout (so far)
- `PLAN.md`: build plan and decisions
- `spike/`: Phase 0 scripts that measured what each free data source covers (`spike/README.md`)
