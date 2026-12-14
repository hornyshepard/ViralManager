# The Vetto engine as one Cloudflare Container: the web app, the Hypit worker and every tool they shell out to.
# Built from the repository root (cloudflare/wrangler.jsonc points here). Cloudflare runs linux/amd64 only.
# The disk is wiped on every restart, sleep and deploy: the database streams to R2 (Litestream) and the files live
# in R2 (a tigrisfs mount). cloudflare/container/start.sh sets both up.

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
      ca-certificates curl gnupg ffmpeg git zip unzip sqlite3 libheif-examples libheif-plugin-libde265 tini fuse3 \
      fonts-noto-color-emoji fonts-dejavu-core fonts-liberation \
 && curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /usr/share/keyrings/google-chrome.gpg \
 && echo "deb [arch=amd64 signed-by=/usr/share/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main" \
      > /etc/apt/sources.list.d/google-chrome.list \
 && apt-get update && apt-get install -y --no-install-recommends google-chrome-stable \
 && rm -rf /var/lib/apt/lists/*

# yt-dlp, the standalone build: the latest at build time. The weekly rebuild keeps it current (TikTok changes often).
RUN curl -fsSL -o /usr/local/bin/yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux \
 && chmod +x /usr/local/bin/yt-dlp

# Litestream streams the database to R2; tigrisfs mounts the bucket's files/ folder. Pinned, with their checksums.
ARG LITESTREAM_VERSION=0.5.17
ARG LITESTREAM_SHA256=cfb371176d164437ae869f8351cfde49bd1804ae71c61923f75c9cba9c9c006d
ARG TIGRISFS_VERSION=1.2.4
ARG TIGRISFS_SHA256=94e5e73df98186c87aec9e8bb1338fdbc92915f00f98cd3508f8f2f40764159a
RUN cd /tmp \
 && curl -fsSL -o litestream.tar.gz "https://github.com/benbjohnson/litestream/releases/download/v$LITESTREAM_VERSION/litestream-$LITESTREAM_VERSION-linux-x86_64.tar.gz" \
 && echo "$LITESTREAM_SHA256  litestream.tar.gz" | sha256sum -c - \
 && tar -xzf litestream.tar.gz -C /usr/local/bin litestream \
 && curl -fsSL -o tigrisfs.tar.gz "https://github.com/tigrisdata/tigrisfs/releases/download/v$TIGRISFS_VERSION/tigrisfs_${TIGRISFS_VERSION}_linux_amd64.tar.gz" \
 && echo "$TIGRISFS_SHA256  tigrisfs.tar.gz" | sha256sum -c - \
 && tar -xzf tigrisfs.tar.gz -C /usr/local/bin tigrisfs \
 && rm -f litestream.tar.gz tigrisfs.tar.gz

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
COPY .agents .agents
COPY system system
COPY creative creative
# The MCP server and its skill, which the engine hands to outside developers (routes/api.js, /api/v1/mcp/*)
COPY tools/vetto-mcp tools/vetto-mcp
# figma-plugin/lib/core.js: the layout and kit code a Figma job gives Claude (engine/lib/figma-jobs.js), the plugin's own
COPY figma-plugin/lib figma-plugin/lib
COPY cloudflare/container/start.sh /usr/local/bin/vetto-start
COPY cloudflare/container/litestream.yml /etc/litestream.yml

# Fetch Hypit's render browser now, so a cold start does not download it. The account id is a placeholder here:
# start.sh writes the real profile. No token is present, so nothing paid can run.
RUN cd production/hypit && sed 's/ACCOUNT_ID/00000000000000000000000000000000/' hypit.runtime.example.json > hypit.runtime.json \
 && hypit runtime use hypit.runtime.json && hypit runtime up && hypit runtime down \
 && rm -rf hypit.runtime.json .hypit

# HYPIT_SPEND=engine: here only the engine runs Hypit, and it asks the brand's cap and counts every build itself, so the
# Cloudflare Provider's own money gate (production/hypit/packages/provider-cloudflare/src/gate.js) stands aside.
ENV NODE_ENV=production \
    HYPIT_SPEND=engine \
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
