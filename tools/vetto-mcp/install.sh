#!/bin/sh
# Vetto in one line (3 Dec 2026, system/LENS-MCP.md):  curl -fsSL __VETTO_URL__/api/v1/mcp/install.sh | sh
# Puts the Vetto MCP server in ~/.vetto and sets it up in every app it finds: Claude Code (with its skill), Claude
# Desktop and Cursor. No key: the person signs up in the chat (vetto_signup). The engine fills in __VETTO_URL__ with
# the Vetto it serves this from (routes/api.js). VETTO_URL and VETTO_TOOLS in the environment win.
set -eu

URL="${VETTO_URL:-__VETTO_URL__}"
TOOLS="${VETTO_TOOLS:-lens}"
DIR="$HOME/.vetto"
SERVER="$DIR/vetto-mcp.mjs"

say() { printf '%s\n' "$*"; }

command -v node >/dev/null 2>&1 || { say "Vetto needs Node 18 or later: https://nodejs.org"; exit 1; }
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' || { say "Vetto needs Node 18 or later; this is $(node -v)."; exit 1; }
NODE="$(command -v node)"

mkdir -p "$DIR"
curl -fsSL "$URL/api/v1/mcp/server.mjs" -o "$SERVER.tmp" && mv "$SERVER.tmp" "$SERVER"

DONE=""
add() { DONE="${DONE:+$DONE, }$1"; }

# Claude Code: the server and its skill
if command -v claude >/dev/null 2>&1; then
  mkdir -p "$HOME/.claude/skills/vetto"
  curl -fsSL "$URL/api/v1/mcp/SKILL.md" -o "$HOME/.claude/skills/vetto/SKILL.md"
  claude mcp remove vetto --scope user >/dev/null 2>&1 || true
  claude mcp add vetto --scope user -e "VETTO_URL=$URL" -e "VETTO_TOOLS=$TOOLS" -- "$NODE" "$SERVER" >/dev/null
  add "Claude Code"
fi

# Claude Desktop and Cursor: "vetto" in their JSON config, the rest of the file kept. A desktop app has no shell PATH,
# so node is named by its full path.
merge() {
  "$NODE" -e '
    const fs = require("fs");
    const [file, node, server, url, tools] = process.argv.slice(1);
    let c = {};
    if (fs.existsSync(file)) {
      const text = fs.readFileSync(file, "utf8");
      if (text.trim()) { try { c = JSON.parse(text); } catch { console.error(`left alone: ${file} is not JSON`); process.exit(3); } }
    }
    c.mcpServers = { ...(c.mcpServers || {}), vetto: { command: node, args: [server], env: { VETTO_URL: url, VETTO_TOOLS: tools } } };
    fs.writeFileSync(file, JSON.stringify(c, null, 2) + "\n");
  ' "$1" "$NODE" "$SERVER" "$URL" "$TOOLS"
}
for app in "Claude Desktop|$HOME/Library/Application Support/Claude/claude_desktop_config.json" \
           "Claude Desktop|$HOME/.config/Claude/claude_desktop_config.json" \
           "Cursor|$HOME/.cursor/mcp.json"; do
  name="${app%%|*}"; file="${app#*|}"
  [ -d "$(dirname "$file")" ] || continue
  if merge "$file"; then add "$name"; fi
done

if [ -z "$DONE" ]; then
  say "Vetto is in $SERVER, but no Claude Code, Claude Desktop or Cursor was found to set it up in."
  say "Add it by hand: node $SERVER, with VETTO_URL=$URL and VETTO_TOOLS=$TOOLS."
  exit 1
fi
say "Vetto is set up in: $DONE."
say "Open it (restart a desktop app first) and say: \"Vetto, sign me up\"."
