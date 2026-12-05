# MyEra on Unraid

The stack is defined in [`compose.yaml`](compose.yaml) and runs under the **Compose Manager Plus**
plugin as the stack `myera` (source: *Project folder*; override mode: *Automatic*).

| Container | Image | What it does |
|---|---|---|
| `myera-web` | `ghcr.io/ynwad00gal/myera-web:latest` | The website, at `http://<server>:3000` |
| `myera-worker` | `ghcr.io/ynwad00gal/myera-worker:latest` | The only part that calls outside data sources. Migrates the database on start, then runs daily jobs at `WORKER_DAILY_AT` (UTC) |
| `myera-backup` | `postgres:18-alpine` | Nightly `pg_dump` of the database at `BACKUP_AT` (UTC), keeps `KEEP_DAYS` days |
| `myera-offsite` | `rclone/rclone:1` | Copies the dumps to Google Drive at `OFFSITE_AT` (UTC), keeps `OFFSITE_KEEP_DAYS` days there (always the newest 7) |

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
  losing the machine. `myera-offsite` copies them to Google Drive (below).

## Off-site copy (Google Drive)

`myera-offsite` runs once on start and daily at `OFFSITE_AT` (03:45 UTC, after the backup). It copies new
dumps to the folder `myera-backups` in your Google Drive, never overwrites a copy there, and deletes Drive
copies older than `OFFSITE_KEEP_DAYS` (60), always keeping the newest 7. About 20 MB a day, so roughly
1–2 GB on Drive. It only needs rclone's config file; without it, it logs "no rclone config" and does nothing.

**One-time setup** (the Google sign-in needs a browser, so the config is made on your PC):

1. On the PC, install rclone: `winget install Rclone.Rclone` (then open a new terminal).
2. `rclone config` and answer: `n` (new remote) → name `gdrive` → storage `drive` → client_id and
   client_secret: press Enter (blank) → scope: **`drive.file`** ("Access to files created by rclone only",
   so rclone can't see anything else in your Drive) → service_account_file: Enter → advanced config: `n`
   → use web browser: `y` (sign in and allow) → shared drive: `n` → `y` to keep → `q`.
3. Check it: `rclone mkdir gdrive:myera-backups`, then `rclone lsd gdrive:` should list `myera-backups`.
4. `rclone config file` shows where the config is (`%APPDATA%\rclone\rclone.conf`). Copy that file to the
   server as `/mnt/user/appdata/myera/rclone/rclone.conf` (over SMB: `\\<server>\appdata\myera\rclone\`).
   It holds your Drive access token: don't paste it into chats or commit it.
5. On the Unraid terminal, give it to the container user and lock it down:
   `chown -R nobody:users /mnt/user/appdata/myera/rclone && chmod 700 /mnt/user/appdata/myera/rclone && chmod 600 /mnt/user/appdata/myera/rclone/rclone.conf`
6. Compose Up, then `docker logs myera-offsite` should end with `[offsite] ok: N copies on gdrive:myera-backups`.

rclone refreshes the token inside `rclone.conf` by itself (that's why the folder must be writable). If the
log ever shows an auth error, run `rclone config reconnect gdrive:` on the PC and repeat steps 4–5.

**Get a dump back from Drive** (e.g. after losing the server) into the backup folder, then follow *Real restore*:

```sh
docker run --rm --user 99:100 -e RCLONE_CONFIG=/config/rclone.conf \
  -v /mnt/user/appdata/myera/rclone:/config -v /mnt/user/backups/myera:/backups \
  rclone/rclone:1 copy gdrive:myera-backups/myera-YYYYMMDDTHHMMSSZ.dump /backups
```

Or on any PC with the config: `rclone lsf gdrive:myera-backups`, then `rclone copy gdrive:myera-backups/<file> .`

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
