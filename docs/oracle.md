# Folio on a free Oracle server

How to run all of Folio on one machine from Oracle's Always Free plan. Nothing here runs until you do these steps, and the demo on Vercel stays as it is. [ADR 27](adr/0027-one-server-at-oracle.md) says why it is built this way.

You need about an hour, plus waiting if Oracle has no free machine at that moment. Steps 1 to 3 are in the browser, 4 to 6 on the server.

## 1. Account

Sign up at [oracle.com/cloud/free](https://www.oracle.com/cloud/free/). It asks for a card to check who you are. **Don't upgrade to a paid account**: without that, reaching a limit stops things and costs nothing.

Choose the home region with care, because free machines run only there and it can't be changed. Mumbai or Hyderabad are close to users in India.

## 2. Server

Under **Compute, Instances**, press **Create instance**:

| Setting | Value |
| --- | --- |
| Image | Canonical Ubuntu 24.04 |
| Shape | Ampere, `VM.Standard.A1.Flex`, 1 core and 2 GB of memory |
| Network | A new one, with a public IPv4 address |
| SSH key | Let Oracle make one, and **download the private key**. It is shown only once. |

If it says "Out of capacity", try again later or in another availability domain.

**Why only 2 GB when 12 GB are free?** Oracle may take back a machine that is idle: for seven days, less than 20% of processor, network and memory in use. A small one is less likely to count as idle. All of Folio took 370 MB when quiet, and Ubuntu and Docker need some on top. After a week, look at **Memory utilization** under the instance's metrics. It should stay over 20%. If memory gets short, stop the instance and give it more under **Edit**.

Then open the two ports of a website. In the instance's subnet, open its security list and add two ingress rules with the source `0.0.0.0/0`, protocol TCP, and the destination ports `80` and `443`. A third one for UDP `443` is optional and makes loading a little faster. The firewall inside Ubuntu needs no change, because Docker adds its own rules in front.

## 3. Address

At [duckdns.org](https://www.duckdns.org), make a name such as `folio-example`, and set its IP to the public address of the server. Folio is then at `https://folio-example.duckdns.org`. A domain of your own works the same way.

At Google and GitHub, add the callback addresses, as under "Sign in with Google and GitHub" in the [README](../README.md):

- `https://folio-example.duckdns.org/api/auth/callback/google`
- `https://folio-example.duckdns.org/api/auth/callback/github`

## 4. Images

GitHub builds Folio, so the small server doesn't have to. On GitHub, open **Actions, Oracle** and press **Run workflow**. When it is done, open the packages `folio-server` and `folio-web` on your profile, and under **Package settings** set both to **Public**. They hold only what this public repository has, no settings and no notes. GitHub can't make a public package private again.

## 5. First start

```sh
chmod 600 ~/Downloads/ssh-key.key
ssh -i ~/Downloads/ssh-key.key ubuntu@folio-example.duckdns.org
```

On the server:

```sh
git clone https://github.com/jainishbharti05/folio.git
cd folio
./infra/setup.sh https://folio-example.duckdns.org you@example.com
nano infra/.env   # add the ids and secrets of Google and GitHub
exit
```

`setup.sh` installs Docker, writes `infra/.env` with new secrets and plans the nightly backup. **Keep a copy of `infra/.env`** in your password manager. It isn't in the backups.

Sign in to the server again, so that your user may use Docker, and start Folio:

```sh
cd folio
./infra/deploy.sh "$(git rev-parse origin/main)"
```

The commit has to be the one that step 4 built. After two or three minutes it says that Folio is online. The first visit can take a few seconds longer, while Caddy gets the certificate.

## 6. A copy of the backups outside the server

Every night at 03:00 in India, `~/folio-backups` gets a file with the database and all images, and files of the last seven days stay. That helps after a mistake, but not if Oracle takes the machine back. Oracle's free plan has 20 GB of storage outside it:

1. Under **Storage, Buckets**, create a private bucket named `folio-backups`.
2. Under **Lifecycle policy rules**, add a rule that deletes objects after 14 days. Oracle first asks you to allow its storage service to do that, and shows how.
3. Under **Pre-authenticated requests**, create one for the whole bucket that permits **object writes** only, with an end date some years away. Copy its address. It is shown only once.
4. Put the address in `infra/.env` as `BACKUP_UPLOAD_URL`, and try it with `./infra/backup.sh`.

With this address the server can add files and overwrite one whose name it knows, but not read or delete any. Put the end date in your calendar. At 14 days of copies, each may have up to 1.4 GB.

## 7. Deploy after each merge

Until now, a merge changes nothing on the server. To turn that on, make a key that can only start a deploy. On your computer:

```sh
ssh-keygen -t ed25519 -N '' -C 'GitHub deploys Folio' -f folio-deploy
cat folio-deploy.pub
ssh-keyscan -t ed25519 folio-example.duckdns.org
```

On the server, add one line to `~/.ssh/authorized_keys`, with the content of `folio-deploy.pub` at the end:

```
command="/home/ubuntu/folio/infra/deploy.sh",restrict ssh-ed25519 AAAA… GitHub deploys Folio
```

On GitHub, under **Settings, Secrets and variables, Actions**:

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `ORACLE_SSH_KEY` | All of the file `folio-deploy` |
| Variable | `ORACLE_HOST_KEY` | From `ssh-keyscan`, the part that starts with `ssh-ed25519` |
| Variable | `ORACLE_HOST` | `folio-example.duckdns.org`. **This is the switch.** |

Then delete `folio-deploy` from your computer. Every merge to `main` that passes CI now goes live, after a copy of the database. If the new version doesn't start, the one before comes back and the run on GitHub fails. To turn it off, delete `ORACLE_HOST`.

The merge also still deploys to Vercel. Disconnect the repository there once Folio has moved.

## Look after it

| To | Run on the server, in `~/folio` |
| --- | --- |
| See what runs | `docker compose -f infra/compose.yaml ps` |
| Read the logs | `docker compose -f infra/compose.yaml logs --tail 100 server` |
| Go back to an older version | `./infra/deploy.sh <full commit id>` |
| Use a changed `infra/.env` | `docker compose -f infra/compose.yaml up -d --wait` |
| Back up now | `./infra/backup.sh` |
| See if last night's backup worked | `systemctl status folio-backup` |
| Go back to a backup | `./infra/restore.sh ~/folio-backups/folio-….tar` |

- **Going back to an older version** changes the code but not the database. If a migration is the problem, restore `before-….dump`, which is from just before that deploy. What was written since then is gone, except on devices that still have it.
- **Ubuntu installs security updates by itself.** Restart now and then with `sudo reboot`. Folio starts again by itself.
- **Docker, Postgres and the other images** get updates only when you ask: `sudo apt upgrade` for Docker, and `docker compose -f infra/compose.yaml pull` followed by `up -d --wait` for the rest.

**On a new machine**, do steps 2 to 5, copy the newest file from the bucket to it, use the old `infra/.env` and run `restore.sh`.

## If the site doesn't open

1. `docker compose -f infra/compose.yaml ps` should show every part as running, and `migrate` not at all.
2. If they run but the browser waits forever, a port is closed: check the security list from step 2.
3. If the browser warns about the certificate, look at `logs web`. The usual cause is that DuckDNS points to another address.

## Moving from Vercel

Not part of this setup yet. The notes and images on the Vercel site stay there until someone copies them, in one go and while nobody writes. Everyone then signs in again and turns on notifications again, because both belong to the address.
