# Running PEA on the server

PEA runs on the university's Ubuntu server as three Docker containers, defined in `deploy/compose.yml`:

| Container | What it does |
|-----------|--------------|
| `web` (Caddy) | Serves the app and passes `/api` to the API. Gets and renews the Let's Encrypt certificate, and redirects `http://` to `https://`. The only thing reachable from outside (ports 80 and 443). |
| `api` | The FastAPI backend. Brings the database up to date (migrations) every time it starts. |
| `db` | PostgreSQL 16. Not reachable from outside the server. |

Data lives in Docker volumes: `pea_pgdata` (database), `pea_storage` (uploaded photos and documents) and `pea_caddy_data`
(the certificate). Rebuilding or restarting containers keeps them.

The server reaches the internet through the university firewall. IT has opened outbound HTTPS to Google, Clarivate,
Crossref and ORCID, and Docker Hub, PyPI, npm and GitHub work too. `ghcr.io` is blocked, so the images avoid it.

## Before the first deploy

1. **Google sign-in.** Google Cloud Console → Google Auth Platform → Clients → the PEA client:
   - Authorized redirect URIs: add `https://pea.iliauni.edu.ge/api/v1/auth/google/callback`
   - Authorized JavaScript origins: add `https://pea.iliauni.edu.ge`

   Keep the `localhost` entries for development. While the app is in *Testing*, only its test users can sign in.
2. **ORCID.** In ORCID's Developer tools, add `https://pea.iliauni.edu.ge/api/v1/orcid/callback` as a redirect URI.
   The GitHub Pages forwarder is only for development.

## One-time server setup

Connect to the VPN, then `ssh pea-server`:

```bash
git clone https://github.com/Pea-Iliauni/pea_masters.git ~/pea_masters
cd ~/pea_masters
git switch main      # the branch the server runs; deploy.sh pulls this branch
sudo ./deploy/install.sh           # Docker, firewall, automatic security updates, backups folder
exit                               # sign out and back in, so you can use docker without sudo
```

`install.sh` allows SSH (on the port sshd uses) before switching the firewall on, so it can't lock you out.

## First deploy

```bash
cd ~/pea_masters/deploy
cp .env.example .env
chmod 600 .env
nano .env                          # fill it in (below)
./deploy.sh                        # builds and starts everything; the first build takes a few minutes
docker compose exec api python -m scripts.seed --email name.surname@iliauni.edu.ge --name "Name Surname"
```

In `.env`:
- Generate `DB_PASSWORD` with `openssl rand -hex 32`, and `SESSION_SECRET` with `openssl rand -base64 48`.
- Copy the Google, Clarivate and ORCID values from your development `pea_masters_backend/.env`.
- Leave `ORCID_REDIRECT_URI` empty.

**Never** commit `.env` or paste it anywhere: git ignores it, and only you can read it on the server.

PEA refuses to start with development values (a short secret, the development database password, missing Google
settings). `docker compose logs api` says what's wrong.

The seed command registers the first Admin. Everyone else is added in the app (People).

Then open https://pea.iliauni.edu.ge from **outside** the university network, e.g. a phone on mobile data:
- The first visit can take a minute while Caddy gets the certificate.
- If it never loads, `docker compose logs web` shows whether Let's Encrypt could reach the server. Send IT that error,
  since they offered to open anything that's blocked from outside.

## Updating the live site

Merge the changes into the branch the server runs, then:

```bash
ssh pea-server
~/pea_masters/deploy/deploy.sh
```

`deploy.sh` backs up, pulls the code, rebuilds what changed, restarts and checks the API answers. Downtime is a few
seconds. New migrations run on their own as the API starts.

Afterwards, from your own computer, walk the live site as a signed-out visitor: the sign-in and privacy pages and
their links must work and pass the accessibility checker, and every signed-in page must send visitors to sign in.
It only reads pages (`pea_masters_backend/tests/e2e/test_live_site.py`; the signed-in pages are walked as every role
on a local copy by `test_site_walk.py`, which runs with the other browser tests):

```bash
cd pea_masters_backend
PEA_LIVE_URL=https://pea.iliauni.edu.ge uv run pytest tests/e2e/test_live_site.py
```

## Backups

`deploy/backup.sh` saves the database and the uploaded files to `/var/backups/pea` and keeps 14 days. To run it every
night at 03:15, run `crontab -e` and add:

```
15 3 * * * $HOME/pea_masters/deploy/backup.sh >> /var/backups/pea/backup.log 2>&1
```

Each run also checks the audit log (`scripts/verify_audit.py`) and writes a line like `Audit log intact: 512 entries;
newest #530 … hash …` to `backup.log`. If it ever says **THE AUDIT LOG IS BROKEN**, someone changed or removed audit
entries directly in the database: keep the backups from before that day, and compare with them
(`./deploy/restore-test.sh` with an older dump shows its counts).

### Off-server, encrypted copies

The copies above are on the same disk as the data: they help after a mistake, not after the server is lost. With two
settings in `deploy/.env`, every backup is also encrypted and sent elsewhere (for example a backup server from IT):

1. On **your own computer** (not the server), make a key pair for the backups and keep its private part safe
   (a password manager, plus a printed or offline copy): whoever holds it can read the backups.
   ```bash
   gpg --quick-generate-key "PEA backups" rsa4096 encrypt never
   gpg --armor --export "PEA backups" > pea-backups-public.asc
   ```
2. On the server, import the **public** part: `gpg --import pea-backups-public.asc`.
3. Give the server an SSH key that may write to the backup destination (`ssh-keygen -t ed25519`, then ask IT to add
   `~/.ssh/id_ed25519.pub` there), and check `ssh backup-user@backup-host` works.
4. Add to `deploy/.env`:
   ```
   BACKUP_GPG_RECIPIENT=PEA backups
   BACKUP_REMOTE=backup-user@backup-host:/path/for/pea
   ```
5. Run `./deploy/backup.sh` once and check its last lines say `Sent 2 encrypted files`.

The server never holds the private key, so a break-in there can't read the off-server copies. To read one, on the
computer with the private key: `gpg --output pea-….dump --decrypt pea-….dump.gpg`. Without `BACKUP_GPG_RECIPIENT`,
`backup.sh` refuses to send anything off the server.

### Proving a backup restores

A backup that has never been restored isn't proven. Once a month:

```bash
~/pea_masters/deploy/restore-test.sh
```

It loads the newest backup into a throwaway database (its own container, with no network), compares it with the live
database, checks the files archive, and removes it all. The live data isn't touched.

To restore a backup (this replaces the current data):

```bash
cd ~/pea_masters/deploy
docker compose stop api web
docker compose exec -T db dropdb -U pea pea
docker compose exec -T db createdb -U pea pea
docker compose exec -T db pg_restore -U pea -d pea --no-owner < /var/backups/pea/pea-YYYY-MM-DD-HHMM.dump
docker compose run --rm -T --no-deps api sh -c 'rm -rf /data/storage/* && tar -C /data -xzf -' \
  < /var/backups/pea/storage-YYYY-MM-DD-HHMM.tar.gz
docker compose up -d --wait
```

## EVA, the AI assistant

EVA stays hidden until the server has an API key and an Admin switches it on.

1. Check that the server can reach Anthropic (the university firewall must allow it):
   `curl -sS -o /dev/null -w "%{http_code}\n" https://api.anthropic.com/v1/messages`. Any number (401, 405...)
   means it's reachable; a timeout means it's blocked: ask IT to allow `api.anthropic.com` on port 443.
2. Put the key in `deploy/.env` as `ANTHROPIC_API_KEY=...` (from the Claude Console, workspace "PEA", with a monthly spend
   limit set there), then `docker compose up -d api`.
3. In PEA, an Admin opens **Settings → EVA assistant**, checks "Connected to the AI service", and switches EVA on for
   the roles that should have it. The daily limit per person, the monthly total and the model are set there too.

EVA only reads (its tools use the person's own permissions), chats aren't stored, and file contents are never sent.
The database keeps only questions and tokens per person per day (`assistant_usage`), for the limits.

## Everyday commands

Run these in `~/pea_masters/deploy`:

```bash
docker compose ps                         # what's running, and whether it's healthy
docker compose logs -f --tail 100 api     # API log (web, db likewise); Ctrl+C to stop following
docker compose restart api                # restart one part
docker compose exec db psql -U pea pea    # the database, for looking around (\q to leave)
```

Logs are capped at 50 MB per container. The containers start again on their own after a reboot.

## Security notes

- Only 80 and 443 are published. The database and the API are reachable only inside Docker's network.
- Docker opens its published ports itself, alongside ufw. Don't publish any other ports in `compose.yml`.
- API responses are never cached (`Cache-Control: no-store`). The app's files are, and their names change with each
  build.
- The API trusts the visitor address Caddy passes on, so the audit log records real addresses. Caddy ignores addresses
  that visitors make up.
- The website is served with a **Content Security Policy** (`deploy/Caddyfile`): the browser runs only PEA's own
  scripts and styles, and contacts only the addresses listed there. When the app starts using a new outside service
  from the browser (another video site, an API called from a page), add it to the policy, or the browser blocks it.
  `tests/e2e/test_security_headers.py` checks every page against the policy.
- The API refuses data changes sent from other websites and limits some actions per person: sign-in, uploads, Web of
  Science / Crossref / ORCID lookups, people imports and questions to EVA (`app/security.py`). Someone over a limit
  is asked to wait a few minutes. The counts are kept per API worker, so the real ceiling is about twice the number
  in the rules.
- Dependabot (`.github/dependabot.yml`) proposes library updates every Monday, and CI checks the libraries for known
  vulnerabilities on every pull request.
- Requests to the API are refused above **25 MB** (`deploy/Caddyfile`, answered with 413 before anything reaches the
  API). The largest real request is a biography with images (about 12 MB). If an upload limit in the app is raised
  past that, raise this one too.
