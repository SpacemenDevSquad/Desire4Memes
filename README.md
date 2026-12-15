# Desire4Memes

COMP 422 final project: a Flask site for making, sharing, liking and commenting on memes.

## Running with Docker

Requires Docker with Compose (Docker Desktop, or Docker Engine with the compose plugin).

```bash
cp .env.example .env      # then fill in MAIL_USERNAME and MAIL_PASSWORD, or set MAIL_VERIFICATION=false
docker compose up -d --build
```

> **Required:** `MAIL_USERNAME` and `MAIL_PASSWORD` must be set in `.env`, unless `MAIL_VERIFICATION=false`. Without them the app stops at startup, and `docker compose logs` shows which setting is missing.
>
> **No email account, or a network that blocks outgoing mail?** Set `MAIL_VERIFICATION=false` and the site runs without email verification.

The site is then at <http://localhost:8000> (or the `HOST_PORT` you chose).

Useful commands:

```bash
docker compose logs -f        # follow the server log
docker compose down           # stop (data is kept)
docker compose up -d --build  # rebuild after code changes
```

### Settings (`.env`)

`docker-compose.yml` reads these from a `.env` file in the project root. `.env.example` lists them all with explanations.

**Email verification.**

| Setting | Default | What it does |
|---|---|---|
| `MAIL_VERIFICATION` | `true` | `true`: new accounts must open a link sent by email before they can post, like, comment or follow. `false`: no email is sent, every account counts as verified, and the two settings below aren't needed. Use `false` on networks that block outgoing mail (port 587), or to run without an email account. Turning it back on asks accounts that never verified to do so. |

**Required while `MAIL_VERIFICATION` is `true`.** These have no default, and the app won't start without them.

| Setting | What it does |
|---|---|
| `MAIL_USERNAME` | **Required.** Email account the site sends mail from, for example `you@gmail.com`. |
| `MAIL_PASSWORD` | **Required.** Password for that account. For Gmail and most other providers, use an app password, not the normal account password. If it contains a `$`, wrap it in single quotes in `.env`. |

**Optional.** Leave a setting out to use its default.

| Setting | Default | What it does |
|---|---|---|
| `HOST_PORT` | `8000` | Port on the host machine that serves the site. The container always listens on 8000 internally; this maps `HOST_PORT` to it. |
| `SECRET_KEY` | *(empty)* | Signs login sessions. When empty, a key is generated on first start and saved in the data volume, so it stays the same across restarts. Set it yourself to manage the key outside Docker. Changing it logs everyone out. |
| `SESSION_COOKIE_SECURE` | `false` | Set to `true` when the site is served over HTTPS (for example behind a reverse proxy), so browsers only send login cookies over HTTPS. Leave `false` for plain `http://`, or logging in won't work. |
| `STARTING_MODERATORS` | *(empty)* | Server owners: emails separated by commas, for example `you@example.com,friend@example.com` (case doesn't matter). An account with one of these emails becomes a moderator once it verifies that email (at signup when `MAIL_VERIFICATION` is `false`), and shows an **Owner** badge. Only owners can add or remove other moderators, on **Settings → Manage Moderators**. Owner status is read from this setting on every request: removing an email ends that person's owner status, but they stay a moderator until an owner removes them. |
| `IMGFLIP_API` | *(empty)* | Imgflip API key, from <https://imgflip.com/api-settings>. When set, **Choose Image** on the editor opens Imgflip's 100 most popular meme templates. The server fetches the list (the key never reaches the browser) and keeps it for an hour. Empty: the button is disabled. |
| `PROXY_COUNT` | `0` | Number of reverse proxies in front of the site. When above 0, the app trusts that many layers of `X-Forwarded-For/-Proto/-Host/-Port/-Prefix` headers (Werkzeug's `ProxyFix`), so links in verification emails use the public address and `https://`. Keep `0` when the container is reached directly, or anyone could fake those headers. |
| `WEB_CONCURRENCY` | `2` | Number of gunicorn worker processes handling requests. |
| `PYTHON_VERSION` | `3.15` | Python version of the image (`python:<version>-slim`). Only takes effect on the next `--build`. |

### What's in `docker-compose.yml`

| Key | Value | Purpose |
|---|---|---|
| `build` | `.` | Builds the image from the `Dockerfile` in the project root, passing `PYTHON_VERSION`. |
| `image` | `desire4memes:latest` | Name given to the built image. |
| `container_name` | `desire4memes` | Fixed container name, for `docker logs desire4memes` etc. |
| `restart` | `unless-stopped` | Restarts the container after a crash or reboot, unless you stopped it yourself. |
| `ports` | `${HOST_PORT}:8000` | Publishes the site on the host. |
| `environment` | `MAIL_VERIFICATION`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `STARTING_MODERATORS`, `IMGFLIP_API`, `SECRET_KEY`, `SESSION_COOKIE_SECURE`, `PROXY_COUNT`, `WEB_CONCURRENCY` | Passes the settings above into the container. |
| `volumes` | `desire4memes-data:/data` | Named volume holding everything that must survive rebuilds (see below). |

### Data and backups

The `desire4memes-data` volume, mounted at `/data`, holds:

- `data.db`: the SQLite database (users, memes, comments, likes, follows)
- `pepper.bin`: the key that encrypts password hashes
- `.appenv`: the generated `SECRET_KEY` (only when `SECRET_KEY` isn't set in `.env`)

All three are created automatically on first start. **Keep `data.db` and `pepper.bin` together**: passwords in a database can only be checked with the `pepper.bin` it was created with.

`docker compose down` keeps the volume. `docker compose down -v` **deletes it**, and with it every account and meme.

To back up the volume to `desire4memes-backup.tar.gz` in the current folder:

```bash
docker run --rm -v desire4memes_desire4memes-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/desire4memes-backup.tar.gz -C /data .
```

(Compose prefixes the volume name with the project folder name; `docker volume ls` shows the exact name.)

### How the image is built

- **Stage 1 (`node:24-slim`)** compiles the TypeScript in `src/desire4memes/typescript` into `static/js`.
- **Stage 2 (`python:<version>-slim`)** installs `requirements.txt` and runs the app with gunicorn on port 8000, as an unprivileged user.
- A health check requests `/home` every 30 seconds; `docker compose ps` shows the result.

## Local development

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
npm install

npx tsc                                  # compile TypeScript to static/js
cd src && flask --app desire4memes.wsgi run --debug
```

**Required before the first run:** create `.appenv` in the project root with the mail settings. The app refuses to start without them.

```bash
MAIL_USERNAME=you@gmail.com
MAIL_PASSWORD=your-app-password
```

**Or run without email verification** (no email account needed, works on networks that block outgoing mail):

```bash
MAIL_VERIFICATION=false
```

Optional: add `IMGFLIP_API=your-key` to enable **Choose Image** (meme templates from Imgflip), and `STARTING_MODERATORS=you@example.com` to make yourself a server owner.

Environment variables with the same names take priority over `.appenv`.

On first run, `data.db` and `pepper.bin` are created in the project root, and a generated `SECRET_KEY` is added to `.appenv`. All three are git-ignored. To keep them elsewhere, set `DESIRE4MEMES_DATA_DIR` to another folder.
