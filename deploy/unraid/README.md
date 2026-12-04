# MyEra on Unraid

The stack is defined in [`compose.yaml`](compose.yaml) and runs under the **Compose Manager Plus**
plugin as the stack `myera` (source: *Project folder*; override mode: *Automatic*).

| Container | Image | What it does |
|---|---|---|
| `myera-web` | `ghcr.io/ynwad00gal/myera-web:latest` | The website, at `http://<server>:3000` |
| `myera-worker` | `ghcr.io/ynwad00gal/myera-worker:latest` | The only part that calls outside data sources. Migrates the database on start, then runs daily jobs at `WORKER_DAILY_AT` (UTC) |
| `myera-backup` | `postgres:18-alpine` | Nightly `pg_dump` of the database at `BACKUP_AT` (UTC), keeps `KEEP_DAYS` days |

The database is `myera` (owner `myera_app`) in the existing `postgresql18` container, reached at
`192.168.4.30:5432` on the LAN. **Never forward port 5432 on the router.**

## Secrets

The stack's ENV file (`/boot/config/plugins/compose.manager/projects/myera/.env`) holds two lines,
copied from [`.env.example`](.env.example) with the real values:

```
DATABASE_URL=postgres://myera_app:PASSWORD@192.168.4.30:5432/myera
FOOTBALL_DATA_TOKEN=YOUR_TOKEN
```

`FOOTBALL_DATA_TOKEN` (free, from football-data.org) is for the current season: fixtures, live
scores every 2 minutes during matches, and a full sync every 6 hours. Without it the worker logs
"FOOTBALL_DATA_TOKEN is not set" and carries on with the historical data.

It never goes in `compose.yaml` or in git.

## Updating

Every push to `main` builds and smoke-tests new images. On Unraid, **Compose Up** fetches the newest
images (`pull_policy: always`) and recreates the containers whose image changed.

The stack uses the "Project folder" source, so Unraid keeps its **own copy** of `compose.yaml`:
a change to this repo's `compose.yaml` (a new service or environment variable) must also be pasted
into the stack's compose file (Edit Stack → Compose File) before Compose Up.

## Backups

- Files: `/mnt/user/backups/myera/myera-<UTC timestamp>.dump` (pg_dump custom format), on the array.
- Schedule: once when the container starts, then daily at `BACKUP_AT`. **Compose Restart = back up now.**
- Retention: dumps older than `KEEP_DAYS` (14) are deleted after each successful backup.
- The folder must be owned by `nobody:users` (the container runs as 99:100). If it was created by
  Docker as root, fix it once from the Unraid terminal:
  `chown -R nobody:users /mnt/user/backups/myera && chmod -R u+rwX,g+rwX /mnt/user/backups/myera`
- These copies live on the same server: they protect against mistakes and corruption, not against
  losing the machine. An off-site copy is a later step.

## Restore

Run these from the **Unraid terminal** (`>_` icon in the top-right toolbar), not a container console.

**Test restore** (into a throwaway database; the live one is only read). Last done 2026-12-04, successfully.

```sh
# 1. Create a temporary database
docker exec postgresql18 sh -c 'psql -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE myera_restore_test OWNER myera_app"'
# 2. Restore the newest dump into it
docker exec myera-backup sh -c 'f=$(ls -t /backups/myera-*.dump | head -1); echo "restoring $f"; pg_restore --no-owner --no-privileges --exit-on-error -d "${DATABASE_URL%/*}/myera_restore_test" "$f" && echo RESTORE OK'
# 3. Compare: both lines should match
docker exec myera-backup sh -c 'for db in myera myera_restore_test; do psql "${DATABASE_URL%/*}/$db" -Atc "select current_database(), (select count(*) from matches), (select count(*) from team_season_stats), (select count(*) from teams), (select count(*) from raw_payloads), (select sum(home_score + away_score) from matches)"; done'
# 4. Delete the temporary database
docker exec postgresql18 sh -c 'psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE myera_restore_test"'
```

**Real restore** (replaces the live database; use only after data loss):

```sh
# Stop everything that uses the database
#   (Compose Down on the myera stack; the backup container stops too)
docker exec postgresql18 sh -c 'psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE myera" -c "CREATE DATABASE myera OWNER myera_app"'
# Pick a dump (ls /mnt/user/backups/myera) and restore it with a one-off container:
docker run --rm --user 99:100 --env-file /boot/config/plugins/compose.manager/projects/myera/.env \
  -v /mnt/user/backups/myera:/backups postgres:18-alpine \
  sh -c 'pg_restore --no-owner --no-privileges --exit-on-error -d "$DATABASE_URL" /backups/myera-YYYYMMDDTHHMMSSZ.dump && echo RESTORE OK'
# Then Compose Up
```
