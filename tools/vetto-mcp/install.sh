#!/bin/sh
# Vetto in one line (3 Dec 2026, system/LENS-MCP.md):  curl -fsSL __VETTO_URL__/api/v1/mcp/install.sh | sh
# Puts the Vetto MCP server in ~/.vetto and sets it up in every app it finds: Claude Code (with its skill), Claude
# Desktop and Cursor, then signs the person up right here (email, code, brand: Enter, Enter, Enter). Without a
# terminal (VETTO_SIGNUP=0, or none to read) they sign up in the chat instead. The engine fills in __VETTO_URL__ with the
# Vetto it serves this from (routes/api.js). VETTO_URL and VETTO_TOOLS in the environment win.
# Remove it all:  curl -fsSL __VETTO_URL__/api/v1/mcp/install.sh | sh -s -- uninstall
set -eu

URL="${VETTO_URL:-__VETTO_URL__}"
TOOLS="${VETTO_TOOLS:-lens}"
DIR="$HOME/.vetto"
SERVER="$DIR/vetto-mcp.mjs"

say() { printf '%s\n' "$*"; }
CONFIGS="$HOME/Library/Application Support/Claude/claude_desktop_config.json
$HOME/.config/Claude/claude_desktop_config.json
$HOME/.cursor/mcp.json"

if [ "${1:-}" = "uninstall" ]; then
  if command -v claude >/dev/null 2>&1; then claude mcp remove vetto --scope user >/dev/null 2>&1 || true; fi
  if command -v node >/dev/null 2>&1; then
    printf '%s\n' "$CONFIGS" | while IFS= read -r file; do
      [ -f "$file" ] || continue
      node -e '
        const fs = require("fs"); const f = process.argv[1];
        try { const c = JSON.parse(fs.readFileSync(f, "utf8")); if (c.mcpServers && c.mcpServers.vetto) { delete c.mcpServers.vetto; fs.writeFileSync(f, JSON.stringify(c, null, 2) + "\n"); } } catch {}
      ' "$file"
    done
  fi
  rm -rf "$HOME/.claude/skills/vetto" "$HOME/.claude/skills/vetto-design" "$DIR" "${VETTO_KEYS_FILE:-$HOME/.config/vetto/keys.json}"
  say "Vetto is removed: the server, its skill, its keys and its place in Claude Code, Claude Desktop and Cursor."
  exit 0
fi

command -v node >/dev/null 2>&1 || { say "Vetto needs Node 18 or later: https://nodejs.org"; exit 1; }
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' || { say "Vetto needs Node 18 or later; this is $(node -v)."; exit 1; }
NODE="$(command -v node)"

mkdir -p "$DIR"
curl -fsSL "$URL/api/v1/mcp/server.mjs" -o "$SERVER.tmp" && mv "$SERVER.tmp" "$SERVER"

DONE=""
add() { DONE="${DONE:+$DONE, }$1"; }

# Claude Code: the server and its skill
if command -v claude >/dev/null 2>&1; then
  # TOOLS is a comma list: the Lens skill when lens is in it, the design skill when design is, the full one with neither
  case ",$TOOLS," in *,lens,*) LENS=1 ;; *) LENS="" ;; esac
  case ",$TOOLS," in *,design,*) DESIGN=1 ;; *) DESIGN="" ;; esac
  if [ -n "$LENS" ] || [ -z "$DESIGN" ]; then
    mkdir -p "$HOME/.claude/skills/vetto"
    SKILL=SKILL.md; [ -n "$LENS" ] && SKILL=lens-SKILL.md
    curl -fsSL "$URL/api/v1/mcp/$SKILL" -o "$HOME/.claude/skills/vetto/SKILL.md"
  fi
  if [ -n "$DESIGN" ]; then
    mkdir -p "$HOME/.claude/skills/vetto-design"
    curl -fsSL "$URL/api/v1/mcp/design-SKILL.md" -o "$HOME/.claude/skills/vetto-design/SKILL.md"
  fi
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
while IFS= read -r file; do
  [ -d "$(dirname "$file")" ] || continue
  case "$file" in *cursor*) name=Cursor ;; *) name="Claude Desktop" ;; esac
  if merge "$file"; then add "$name"; fi
done <<EOF
$CONFIGS
EOF

if [ -z "$DONE" ]; then
  say "Vetto is in $SERVER, but no Claude Code, Claude Desktop or Cursor was found to set it up in."
  say "Add it by hand: node $SERVER, with VETTO_URL=$URL and VETTO_TOOLS=$TOOLS."
  exit 1
fi
say "✓ Set up in $DONE"

# The sign-up, here and now, when there is a terminal to read (curl | sh reads the script, not the keyboard).
if [ "${VETTO_SIGNUP:-1}" != "0" ] && ( : </dev/tty ) 2>/dev/null; then
  EMAIL="$(git config --get user.email 2>/dev/null || true)"
  if VETTO_URL="$URL" "$NODE" "$SERVER" signup "$EMAIL" </dev/tty; then
    APPS=""
    case "$DONE" in *"Claude Desktop"*) APPS="Claude Desktop" ;; esac
    case "$DONE" in *Cursor*) APPS="${APPS:+$APPS/}Cursor" ;; esac
    [ -z "$APPS" ] || say "$(printf '\033[2m')Restart $APPS to load Vetto.$(printf '\033[0m')"
    exit 0
  fi
fi
say "Open it (restart a desktop app first) and say: \"Vetto, sign me up\"."
