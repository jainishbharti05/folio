# 27. One free server at Oracle, ready but not in use

**Status:** accepted, 2026-12-30. The demo stays on Vercel ([ADR 26](0026-demo-on-vercel.md)) until people use Folio every day.

## Context

On Vercel, reminders can be late, sockets close every five minutes, and a used-up free limit pauses the site. A machine that runs all the time has none of that, and Oracle's free plan includes one. It has an ARM processor and little power, and Oracle may take it back.

## Decision

| Part | How |
| --- | --- |
| App, API, worker, Postgres, images | Docker Compose on one machine, `infra/compose.yaml`. No Redis, because there is one server |
| HTTPS | Caddy, which gets and renews the certificate. It is the only part that the internet can reach |
| Images of Folio | Built by GitHub on an ARM machine and kept in its registry, because building on one core is slow |
| Deploy | GitHub sends a commit id over SSH. The key can start `deploy.sh` and nothing else, and that takes only commits of `main` |
| Backup | Every night, one file with the database and the images. A copy goes to a bucket with an address that can only write |

- **Off until it is wanted.** Without the variable `ORACLE_HOST`, a merge skips the deploy.
- **The server runs bundled files**, made by the code that also makes Vercel's functions (`tools/server-bundle`). It needs no pnpm and no TypeScript.
- **A version that doesn't start is replaced by the one before.** The database is saved before each deploy. Migrations are not undone, so a migration has to leave the old version working.
- **CI starts all of it on ARM** for each pull request, and backs up, damages and restores it (`infra/check.sh`).

## Alternatives

- **The server looks for new versions by itself.** Needs no SSH key at GitHub, but GitHub then can't show that a deploy failed.
- **Copies of the whole disk, which Oracle also has for free.** Simple, but at most five, and they can't be opened elsewhere.
- **Files on disk in place of SeaweedFS.** One part less, but then production differs from development.

## Consequences

- You look after a machine: restarts, updates, and a look at the backups.
- A deploy interrupts sync for some seconds. Edits wait on the devices.
- If the machine is lost, up to a day of edits is lost, except those still on a device.
- Each backup has all images again. With many images, the 20 GB of the bucket end first.
