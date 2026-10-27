# The Vetto engine as one Cloudflare Container: the web app, the Hypit worker and every tool they shell out to.
# Built from the repository root (cloudflare/wrangler.jsonc points here). Cloudflare runs linux/amd64 only.
# The disk is wiped on every restart, sleep and deploy: lasting data lives in D1 and R2, never in /data.

# whisper-cli, built once from a pinned release (Radar transcripts).
FROM --platform=linux/amd64 debian:trixie-slim AS whisper
ARG WHISPER_VERSION=v1.7.6
RUN apt-get update && apt-get install -y --no-install-recommends build-essential cmake git ca-certificates curl \
 && git clone --depth 1 --branch "$WHISPER_VERSION" https://github.com/ggml-org/whisper.cpp /src \
 && cmake -S /src -B /src/build -DBUILD_SHARED_LIBS=OFF -DWHISPER_BUILD_TESTS=OFF -DGGML_NATIVE=OFF \
 && cmake --build /src/build --config Release -j"$(nproc)" --target whisper-cli \
 && curl -fsSL -o /ggml-small.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin

# Debian 13: ffmpeg 7.1. The engine needs 6.1 or newer (system/DEPLOY.md); bookworm's 5.1 fails the loudness and cut steps.
FROM --platform=linux/amd64 node:24-trixie-slim

# ffmpeg and ffprobe, git (the knowledge base), zip and unzip (carousel downloads, Hypit's render browser), sqlite3 (.backup), heif-convert (iPhone
# photos), tini (signals), fonts for headless Chrome, then Google Chrome itself (statics and carousels).
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl gnupg ffmpeg git zip unzip sqlite3 libheif-examples libheif-plugin-libde265 tini \
      fonts-noto-color-emoji fonts-dejavu-core fonts-liberation \
 && curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /usr/share/keyrings/google-chrome.gpg \
 && echo "deb [arch=amd64 signed-by=/usr/share/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main" \
      > /etc/apt/sources.list.d/google-chrome.list \
 && apt-get update && apt-get install -y --no-install-recommends google-chrome-stable \
 && rm -rf /var/lib/apt/lists/*

# yt-dlp, the standalone build: the latest at build time. The weekly rebuild keeps it current (TikTok changes often).
RUN curl -fsSL -o /usr/local/bin/yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux \
 && chmod +x /usr/local/bin/yt-dlp

COPY --from=whisper /src/build/bin/whisper-cli /usr/local/bin/whisper-cli
COPY --from=whisper /ggml-small.bin /opt/whisper/ggml-small.bin

# Hypit, the version the engine was built against (production/hypit/README.md).
ARG HYPIT_VERSION=0.2.17
RUN npm install --global "@hypit/hypit@$HYPIT_VERSION" && npm cache clean --force

WORKDIR /app
COPY engine/package.json engine/package-lock.json engine/
RUN npm ci --omit=dev --prefix engine && npm cache clean --force
COPY production/hypit/package.json production/hypit/
COPY production/hypit/packages production/hypit/packages
RUN cd production/hypit && npm install --omit=dev && npm cache clean --force

COPY engine engine
COPY production/hypit production/hypit
COPY method method
COPY system system
COPY creative creative
COPY cloudflare/container/start.sh /usr/local/bin/vetto-start

# Fetch Hypit's render browser now, so a cold start does not download it. The account id is a placeholder here:
# start.sh writes the real profile. No token is present, so nothing paid can run.
RUN cd production/hypit && sed 's/ACCOUNT_ID/00000000000000000000000000000000/' hypit.runtime.example.json > hypit.runtime.json \
 && hypit runtime use hypit.runtime.json && hypit runtime up && hypit runtime down \
 && rm -rf hypit.runtime.json .hypit

ENV NODE_ENV=production \
    PORT=8787 \
    ENGINE_DATA_DIR=/data \
    ENGINE_TUNNEL=off \
    ENGINE_TRUST_PROXY=1 \
    ENGINE_CHROME=/usr/bin/google-chrome-stable \
    ENGINE_CHROME_NO_SANDBOX=1 \
    WHISPER_MODEL=/opt/whisper/ggml-small.bin
EXPOSE 8787
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["vetto-start"]
