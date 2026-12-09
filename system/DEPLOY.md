# Deploy: from the Mac to an Ubuntu 24.04 server

Written on 5 Oct 2026 for the move from Dumitru's Mac to a server. One server runs:
- the engine (`engine/`, Node);
- the Hypit worker for paid videos (`production/hypit`);
- Caddy, which gives the engine its https address.

Follow the steps in order. Every command that needs a secret says where the secret goes. **This file never holds a value: no token, key or password.** Values go in `engine/.env` on the server, in your password manager, or in the provider's dashboard.

Placeholders:
- `<domain>`: the engine's address, for example `engine.feedmeplzthanks.com` (see `TIKTOK-APP-REVIEW.md`);
- `<server>`: the server's IP address or host name;
- `<you>`: your own login on the server (a sudo user).

## 0. Before you start

- **The server:** Ubuntu 24.04 LTS on **x86-64 (amd64), not ARM**. Google Chrome and the Chrome Headless Shell that Hypit renders with exist for x86-64 Linux only. At least 4 vCPU, 8 GB memory and 40 GB disk: Hypit's renderer counts about 1.5 GB per Chrome.
- **The domain:** an `A` record (and `AAAA` for IPv6) from `<domain>` to the server. Caddy needs it before it can get a certificate.
- **On the Mac:** no production is running. In the app, no production shows "running"; in `production/hypit`, `hypit activity` shows 0 active builds. A build in flight is paid and lives in the Mac's Hypit worker.

## 1. Rotate the Cloudflare token first

The current `CLOUDFLARE_API_TOKEN` was exposed, so it is replaced before the server ever uses it.

1. In the Cloudflare dashboard, open **Manage account → Account API tokens** (or **My Profile → API Tokens**, where the current token was made).
2. Create a new token from the **Workers AI** template (Workers AI Read and Edit), for the FeedMe account only. Under **Client IP Address Filtering**, allow only the server's IP address.
3. Copy the new value straight into your password manager. Never into a chat, a ticket, a commit or this repository.
4. **Roll** or **Delete** the old token. From that moment the old value is dead wherever it was copied.
5. On the Mac, stop the Hypit worker (`hypit runtime down` in `production/hypit`) and remove the old value from the Mac's `engine/.env`. The Mac no longer generates videos after the move.
6. In the dashboard, check **Workers AI** usage for calls you did not make since the token was exposed.
7. In step 5, the new value goes into the server's `engine/.env`. The Hypit worker reads it from its own environment, so it is restarted after any change (step 8).

## 2. Packages

As `<you>` on the server:

```sh
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl ca-certificates gnupg rsync ufw ffmpeg zip unzip sqlite3 python3 gh rclone \
  libheif-examples libheif-plugin-libde265 fonts-liberation fonts-noto-color-emoji build-essential cmake caddy
```

What they are for, with the versions Ubuntu 24.04 gives:

| Package | Version | For |
|---|---|---|
| `ffmpeg` | 6.1 | Radar video packs, the checks after every video, the song mix, carousels (the Mac has 9.0; 6.1 has every filter the engine uses) |
| `sqlite3` | 3.45 | `.backup` copies of the database |
| `git`, `gh` | 2.43, 2.45 | the repository and the private ADC knowledge base |
| `zip` | 3.0 | the all-slides zip of a carousel |
| `libheif-examples`, `libheif-plugin-libde265` | 1.17 | `heif-convert`, for iPhone HEIC pictures (the Mac uses `sips`) |
| `fonts-liberation`, `fonts-noto-color-emoji` | | the slide text (Liberation Sans stands in for Helvetica and Arial) and emoji |
| `build-essential`, `cmake` | | building whisper.cpp |
| `caddy` | 2.6 | HTTPS reverse proxy with automatic certificates |
| `rclone` | 1.60 | the backup copy off the server |

**Node 26** (the engine needs 24 or newer; the Mac runs 26):

```sh
curl -fsSL https://deb.nodesource.com/setup_26.x | sudo -E bash -
sudo apt install -y nodejs
node --version          # v26.x
```

NodeSource puts `node` and global npm commands in `/usr/bin`, which systemd finds. Do not use nvm for the service: its paths are not on systemd's `PATH`.

**Google Chrome**, for the carousels. It also brings the system libraries Hypit's Chrome Headless Shell needs:

```sh
curl -fLO https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
sudo apt install -y ./google-chrome-stable_current_amd64.deb
google-chrome-stable --version
```

Do not use Ubuntu's `chromium-browser`: it is a snap, which cannot read the slide pages the engine writes to `/tmp`. The engine skips it.

**yt-dlp**, the current release (Ubuntu's package is too old for TikTok):

```sh
sudo curl -fL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux -o /usr/local/bin/yt-dlp
sudo chmod a+rx /usr/local/bin/yt-dlp
yt-dlp --version
```

TikTok changes often. Keep it current with a weekly update: `sudo crontab -e`, then add `0 4 * * 1 /usr/local/bin/yt-dlp -U`.

**whisper.cpp**, the same version as the Mac (`whisper-cli --version` there; 1.9.4 on 5 Oct 2026):

```sh
git clone --depth 1 --branch v1.9.4 https://github.com/ggml-org/whisper.cpp /tmp/whisper.cpp
cmake -S /tmp/whisper.cpp -B /tmp/whisper.cpp/build -DBUILD_SHARED_LIBS=OFF -DCMAKE_BUILD_TYPE=Release
cmake --build /tmp/whisper.cpp/build -j --config Release
sudo install /tmp/whisper.cpp/build/bin/whisper-cli /usr/local/bin/
whisper-cli --version
```

The model, `ggml-small.bin`, comes from the Mac with the data (step 6).

## 3. A user of its own, and the code

The engine runs as its own user, never as root:

```sh
sudo adduser --system --group --home /srv/feedme --shell /bin/bash feedme
sudo -u feedme -i
```

As `feedme`, give git a GitHub login. The repository and the knowledge base are private:
1. On github.com, make a **fine-grained token**: only the repositories `hornyshepard/ViralManager` and `hornyshepard/adc-knowledge-base`, permission **Contents: Read-only**, with an expiry date (note it in your calendar).
2. Then:

```sh
gh auth login            # GitHub.com, HTTPS, paste the token when asked
gh auth setup-git        # git uses this login for clones and pulls
git clone https://github.com/hornyshepard/ViralManager.git ~/ViralManager
cd ~/ViralManager/engine && npm ci
```

## 4. Hypit

Hypit 0.2.17, as on the Mac. As `<you>`:

```sh
sudo npm install --global @hypit/hypit@0.2.17
hypit --version
```

With pnpm instead (Hypit's own repository uses pnpm 10.33; Node 26 no longer ships corepack, so pnpm comes from npm):

```sh
sudo npm install --global pnpm@10.33.0
sudo -u feedme -i
pnpm setup && source ~/.bashrc
pnpm add --global @hypit/hypit@0.2.17
command -v hypit         # this full path goes in ENGINE_HYPIT_BIN (step 5) and in the worker's unit (step 8)
```

The Mac uses npm. Either works: the installed CLI does not call pnpm itself.

Then, as `feedme`, the project:

```sh
cd ~/ViralManager/production/hypit
npm install                                  # the local Cloudflare Provider
# hypit.runtime.json and assets/ arrive from the Mac in step 6
```

After step 6, in `hypit.runtime.json`, give the renderer software drawing, because a server has no GPU. The `hyperframes.local` endpoint becomes:

```json
"hyperframes.local": { "use": "@hypit/provider-hyperframes-local", "config": { "browserGpu": "software" } }
```

Then select the profile and prepare the headless Chromium (Chrome Headless Shell 152, into `~/.cache/hyperframes/chrome`):

```sh
hypit runtime use hypit.runtime.json
hypit programs prepare --runtime ./hypit.runtime.json --endpoint hyperframes.local
hypit doctor --runtime ./hypit.runtime.json       # reads the setup; the FeedMe Provider makes no paid check
```

**The worker and `CLOUDFLARE_API_TOKEN`.** The Cloudflare Provider runs inside Hypit's worker, a background process, and reads the token from **the worker's own environment**. A worker started without it fails every paid build with "credential apiToken is unavailable from env:CLOUDFLARE_API_TOKEN", before any paid call. On the server the worker gets its own systemd unit (step 8), which reads `engine/.env`. That also keeps a paid build running while the engine restarts.

## 5. The environment

As `feedme`, copy `engine/.env.example` to `engine/.env`, then `chmod 600 ~/ViralManager/engine/.env`. Fill it in from your password manager and the Mac's `.env`. Copy each value over SSH, never through a chat. Make the new secrets on the server:

```sh
openssl rand -base64 32     # for ENGINE_SECRET_KEY
openssl rand -hex 32        # for SESSION_SECRET
```

Save `ENGINE_SECRET_KEY` in your password manager too. Without it the TikTok tokens in the database and in every backup cannot be read: TikTok then has to be connected again (nothing else is lost).

`npm run doctor` and **Account → This machine** list the same names, as set or missing.

| Name | Value on the server | What it does |
|---|---|---|
| `PUBLIC_BASE_URL` | `https://<domain>` | The public address. TikTok sends people back here; the login cookie is Secure because it is https |
| `ENGINE_HOST` | `127.0.0.1` | The app listens only on the machine, so nobody reaches it without Caddy |
| `PORT` | `8787` | The app's port, behind Caddy |
| `ENGINE_TRUST_PROXY` | `loopback` | Caddy on the same machine may set the visitor's address; login limits count that address |
| `ENGINE_SECRET_KEY` | new, from `openssl` | Encrypts the TikTok tokens in the database (AES-256-GCM) |
| `SESSION_SECRET` | new, from `openssl` | Signs the login cookie. Everyone logs in again once after the move |
| `APP_PASSWORD` | the team's shared password | Only for someone without a password of their own; remove it once everyone has theirs |
| `ENGINE_SHARED_PASSWORD` | empty, then `off` | `off` ends the shared password (first-day checklist) |
| `ANTHROPIC_API_KEY` | from the Mac | Claude. Without it, demo mode |
| `CLAUDE_MODEL`, `CLAUDE_SYNTH_MODEL` | leave unset | Override the text tiers' own models (`engine/lib/router.js`); set, they keep the old ones |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | only in dev | Text calls through OpenRouter on one model (`anthropic/claude-haiku-5.5`) instead of the Anthropic API |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | from the Mac | TikTok Login Kit. Without them, demo mode |
| `TIKTOK_SCOPES` | from the Mac | The scopes asked for |
| `CLOUDFLARE_ACCOUNT_ID` | from the Mac | The Cloudflare account videos are billed to |
| `CLOUDFLARE_API_TOKEN` | **the new token from step 1** | Paid videos, read by the Hypit worker |
| `ENGINE_TUNNEL` | `off` | No ngrok on a server, if anyone runs `npm run up` there |
| `ENGINE_HYPIT_BIN` | only with pnpm | The full path of `hypit` |
| `ENGINE_CHROME` | only if needed | Another Chrome for carousels |
| `ENGINE_CHROME_NO_SANDBOX` | only if needed | `1` starts the carousels' Chrome without its sandbox, when the host cannot give it one |
| `ENGINE_PRODUCE_MONTHLY_USD` | from the Mac, or 30 | The monthly cap on paid videos |

The other names (`ENGINE_VIDEO_PACK`, `ENGINE_KB_SYNC`, `WHISPER_MODEL`, ...) keep their defaults; the doctor lists them all with what each does.

## 6. Copy the data from the Mac

The database is copied with SQLite's `.backup`, never as a plain file: the Mac's `engine.db` has its latest changes in `engine.db-wal` beside it, and a plain copy can lose them or be broken.

**On the Mac:**

1. Stop the app (Ctrl-C in the `npm run up` tab), so no save arrives after the copy.
2. Copy and check the database:

```sh
cd ~/Downloads/ViralManager/engine/data
sqlite3 engine.db ".backup '/tmp/engine-move.db'"
sqlite3 /tmp/engine-move.db "PRAGMA integrity_check;"      # ok
```

3. Send it, with the files, to a folder in your home on the server:

```sh
rsync -avz --progress /tmp/engine-move.db <you>@<server>:engine-move/engine.db
rsync -avz --progress uploads radar backups models knowledge winning-ads.json <you>@<server>:engine-move/
cd ../../production/hypit
rsync -avz --progress hypit.runtime.json assets <you>@<server>:hypit-move/
rsync -avz --progress .hypit/results <you>@<server>:hypit-move/.hypit/
rsync -avz --progress productions/engine <you>@<server>:hypit-move/productions/
```

What moves:
- `engine.db`: everything the app knows (TikTok tokens included; they are encrypted at the server's first start);
- `uploads/`: videos, pictures, songs and statics;
- `radar/`: the frames and transcripts of the Radar packs;
- `backups/`: the last 14 daily database copies;
- `models/`: Whisper's `ggml-small.bin`;
- `knowledge/`: the ADC knowledge base, so it works before the first pull;
- `winning-ads.json`: the Spyglass ads library;
- Hypit: the runtime profile, the brand font and BLOB's sheet, and the results of the Mac's builds (the free re-cuts of older videos read them).

What stays behind: `.session-secret` (the server makes a new one), `engine.db-wal` and `engine.db-shm` (the backup already holds them), `node_modules`.

**On the server**, with the app stopped (`sudo systemctl stop feedme-engine` if it already runs):

```sh
D=/srv/feedme/ViralManager/engine/data
sudo mkdir -p $D
sudo rm -f $D/engine.db $D/engine.db-wal $D/engine.db-shm
sudo rsync -a ~/engine-move/ $D/
sudo rsync -a ~/hypit-move/ /srv/feedme/ViralManager/production/hypit/
sudo chown -R feedme:feedme /srv/feedme/ViralManager
sudo -u feedme sqlite3 $D/engine.db "PRAGMA integrity_check;"   # ok
rm -rf ~/engine-move ~/hypit-move
```

Then edit `hypit.runtime.json` for software drawing and prepare Hypit (end of step 4).

## 7. Check the machine

As `feedme`:

```sh
cd ~/ViralManager/engine
npm run doctor
```

It prints every tool with its version, the env names (never values), the data folders, Hypit, Chrome, Whisper, logins and tokens. Fix every `MISS`; read every `warn`. It only reads; it starts nothing and pays nothing.

## 8. systemd: the app and the Hypit worker

`/etc/systemd/system/hypit-worker.service`:

```ini
[Unit]
Description=Hypit worker for the FeedMe Engine
After=network-online.target
Wants=network-online.target

[Service]
# "hypit runtime up" starts the worker in the background, waits until it is ready, then returns.
Type=oneshot
RemainAfterExit=yes
User=feedme
Group=feedme
WorkingDirectory=/srv/feedme/ViralManager/production/hypit
# The worker reads CLOUDFLARE_API_TOKEN from its own environment.
EnvironmentFile=/srv/feedme/ViralManager/engine/.env
# Installed with pnpm: the full path from "command -v hypit" instead.
ExecStart=/usr/bin/hypit runtime up
ExecStop=/usr/bin/hypit runtime down
TimeoutStartSec=15min

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/feedme-engine.service`:

```ini
[Unit]
Description=FeedMe Engine
After=network-online.target hypit-worker.service
Wants=network-online.target hypit-worker.service

[Service]
User=feedme
Group=feedme
WorkingDirectory=/srv/feedme/ViralManager/engine
# The app reads engine/.env itself (the same as npm start).
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=5
ProtectSystem=full

[Install]
WantedBy=multi-user.target
```

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now hypit-worker feedme-engine
systemctl status hypit-worker feedme-engine
journalctl -u feedme-engine -f          # the app's log; Ctrl-C leaves it
```

The first lines of the app's log say:
- the public URL;
- TikTok and Claude in real mode;
- how many TikTok token rows were encrypted.

The worker is a unit of its own, so `systemctl restart feedme-engine` never stops a paid build: the engine picks it up when it is back. After a change to `CLOUDFLARE_API_TOKEN`, check that `hypit activity` (in `production/hypit`, as `feedme`) shows 0 active builds, then `sudo systemctl restart hypit-worker`.

`npm run up` is for the Mac. It also runs on a server without ngrok (`ENGINE_TUNNEL=off`, and no stay-awake outside macOS), but systemd restarts the app and starts it at boot, so the units above are the way to run it.

**If Chrome reports "No usable sandbox".** Ubuntu 24.04 only lets programs with an AppArmor profile use the user namespaces Chrome's sandbox needs. Google Chrome from its `.deb` has one. For the carousels, set `ENGINE_CHROME_NO_SANDBOX=1` (Chrome then draws only the engine's own slide pages). For Hypit's Chrome Headless Shell, give it a profile in `/etc/apparmor.d/hypit-chrome`:

```
abi <abi/4.0>,
include <tunables/global>
profile hypit-chrome /srv/feedme/.cache/hyperframes/chrome/**/chrome-headless-shell flags=(unconfined) {
  userns,
}
```

Then `sudo apparmor_parser -r /etc/apparmor.d/hypit-chrome` and `sudo systemctl restart hypit-worker`.

## 9. Caddy and the firewall

`/etc/caddy/Caddyfile`:

```caddyfile
<domain> {
	encode zstd gzip
	header Strict-Transport-Security "max-age=31536000"
	# Uploads are up to 500 MB (videos and songs).
	request_body {
		max_size 520MB
	}
	reverse_proxy 127.0.0.1:8787
}
```

Caddy gets and renews the certificate by itself, sends http to https, and passes the visitor's address in `X-Forwarded-For`. The engine trusts it because it comes from the same machine (`ENGINE_TRUST_PROXY=loopback`).

```sh
sudo systemctl reload caddy
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 443/udp
sudo ufw enable
```

Port 8787 stays closed: only Caddy reaches the app.

## 10. The new address everywhere

1. **TikTok for Developers**, in the app's **Sandbox** (and later **Production**):
   - Login Kit, **Redirect URI**: `https://<domain>/auth/tiktok/callback`;
   - **Terms of Service URL**: `https://<domain>/legal/terms`;
   - **Privacy Policy URL**: `https://<domain>/legal/privacy`;
   - **Verify URL properties** for `https://<domain>/`: download TikTok's signature file into `engine/verify/` (the app serves it from the site root), commit it, pull on the server, then press Verify. TikTok also accepts a DNS TXT record.
2. `PUBLIC_BASE_URL=https://<domain>` in the server's `.env` (step 5), then `sudo systemctl restart feedme-engine`. The app's **TikTok** page shows the redirect URI it uses: it must match the portal's exactly.
3. The TikTok account needs no new connection: its tokens moved with the database. If **Test: read my latest videos** fails, press **Disconnect**, then **Connect with TikTok**.
4. **The iOS Shortcut**: the URL becomes `https://<domain>/api/radar`. The `ngrok-skip-browser-warning` header can go. The token stays the same (Radar → iOS Shortcut shows it).
5. **Panel and drop links** with the ngrok address stop working. The Gate 2 page lists the new panel links; share them again.

## 11. A daily backup off the server

The app already writes `data/backups/engine-<day>.db` every day and keeps 14. They sit on the same disk, so a copy goes off the server every night.

1. As `feedme`, connect rclone to a storage place of your choice (a Hetzner Storage Box, Backblaze B2 or S3), named `offsite`: `rclone config`.
2. `/usr/local/bin/feedme-backup`, executable (`sudo chmod 755`):

```sh
#!/bin/sh
# A consistent copy of the database, then the database copies and the files, off the server.
set -eu
DATA=/srv/feedme/ViralManager/engine/data
DEST=/srv/feedme/backup
DAY=$(date +%F)
mkdir -p "$DEST"
sqlite3 "$DATA/engine.db" ".backup '$DEST/engine-$DAY.db'"
find "$DEST" -name 'engine-*.db' -mtime +30 -delete
rclone sync "$DEST" offsite:feedme/db
# Deleted files are kept for a while in a folder of their day, not lost at once.
for d in uploads radar; do rclone sync "$DATA/$d" "offsite:feedme/$d" --backup-dir "offsite:feedme/deleted/$DAY/$d"; done
rclone copy "$DATA/winning-ads.json" offsite:feedme/
rclone copy /srv/feedme/ViralManager/production/hypit/hypit.runtime.json offsite:feedme/hypit/
```

3. `/etc/systemd/system/feedme-backup.service`:

```ini
[Unit]
Description=FeedMe Engine backup

[Service]
Type=oneshot
User=feedme
ExecStart=/usr/local/bin/feedme-backup
```

4. `/etc/systemd/system/feedme-backup.timer`:

```ini
[Unit]
Description=FeedMe Engine backup, nightly

[Timer]
OnCalendar=*-*-* 03:30
Persistent=true

[Install]
WantedBy=timers.target
```

5. `sudo systemctl daemon-reload && sudo systemctl enable --now feedme-backup.timer`, then run it once: `sudo systemctl start feedme-backup` and check `journalctl -u feedme-backup`.

The backup holds the TikTok tokens encrypted. `ENGINE_SECRET_KEY` lives in the password manager, never next to the backup.

**To restore:** stop the app, remove `engine.db`, `engine.db-wal` and `engine.db-shm`, copy a backup in as `engine.db`, run `PRAGMA integrity_check;`, `chown feedme:feedme`, start the app.

## 12. Updating the app later

```sh
sudo -u feedme -i
cd ~/ViralManager && git pull && cd engine && npm ci
exit
sudo systemctl restart feedme-engine
```

A restart is safe: the engine marks or resumes what was interrupted, and the Hypit worker keeps a paid build running.

## 13. First-day checklist

1. `npm run doctor` as `feedme` shows no `MISS`.
2. `https://<domain>/login` opens with a valid certificate; `http://` sends you to `https://`.
3. Dumitru logs in with the shared password, sets his own password (the app asks right away), then logs in again with it.
4. Alina does the same. Or Dumitru sets hers on **Account → Users** and gives it to her privately.
5. **Account → Users** shows an own password for everyone. Then `ENGINE_SHARED_PASSWORD=off` in `.env`, remove `APP_PASSWORD`, `sudo systemctl restart feedme-engine`.
6. **Account → This machine**: logins own, shared password off, TikTok tokens encrypted at rest, cookie Secure.
7. TikTok page: **Test: read my latest videos** works.
8. A Radar save from the iOS Shortcut, with the new URL: the pack is built (frames, transcript) and analysed.
9. A carousel of two pictures, one of them an iPhone HEIC: the slides are drawn.
10. A production with a shot list: the estimate and the approval form show for Dumitru. Generate only if a spend was agreed.
11. `sudo systemctl restart feedme-engine`, then `sudo reboot`: everything comes back by itself.
12. The backup ran once and its files are off the server.
13. Five wrong passwords in a row: the sixth try says to wait 10 minutes.
14. On the Mac: the app stays stopped. Keep its `engine/data` as a fallback for a week, then archive it. The old Cloudflare token is deleted (step 1).

## 14. What still needs the Mac

Nothing in the daily loop. Saves, analysis, gates, productions, carousels, TikTok and backups all run on the server. What stays on the Mac:
- **The winning ads library refresh.** The Spyglass export is made in Claude Code on the Mac. Copy the file to the server, then, as `feedme` in `engine`: `npm run ads:library -- import <export.json>`.
- **Hand-made Hypit videos** with the `/hypit` skill (`production/hypit/productions/<id>`), outside the engine.
- **Code changes.** Development stays on the Mac; the server gets them with `git pull` (step 12).
- **The original of BLOB's reference sheet** (`~/Documents/blob-framework`), copied once in step 6.
- **Re-cuts of videos made on the Mac**, only if Hypit cannot read the copied build results on the server. Everything already exported is in `uploads/`.

The ngrok static domain is no longer needed once the iOS Shortcut and the links use `<domain>`.
