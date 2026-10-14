---
name: one-chat-vetto-hq
description: "How Dumitru works with the 9 vetto-* agents: the Vetto HQ chat routes work; a desk chat per agent starts with 'Ești vetto-x'; 'predă' saves everything to files so any chat can be replaced"
metadata:
  node_type: memory
  type: feedback
  originSessionId: d4253511-29d2-4b5b-825d-b5ecdec66c88
  modified: 2026-10-08T08:29:16.271Z
---

On 6 Oct 2026 Dumitru asked for the simplest practical way to work with the agents: "easier, simpler, more efficient". He wanted to be able to talk to each agent separately, and to have no problems when chats get long.

**1. Vetto HQ: the default chat.**
- A chat titled "Vetto HQ" is pinned in the sidebar. A new chat whose first message is "HQ" becomes HQ: rename it to "Vetto HQ" and pin it.
- Any chat on this project with no other role acts as HQ:
  - understand the request, ask at most one question;
  - start the right agent in the background with the Agent tool (`subagent_type: vetto-*`), 3-4 at most;
  - report in plain Romanian what finished and where a yes or no is needed;
  - answer "ce avem azi?" with the scorecard, what was done, what is in progress, what waits for him.
- HQ follows `~/.claude/agents/vetto-lead.md` and keeps `.claude/board/STARE.md` and `.claude/board/DECIZII.md` current.

**2. The desk chat: talking to one agent directly.**
- Dumitru opens a new chat and writes "Ești vetto-design" (or another agent name).
- That chat then works as that agent:
  - read `~/.claude/agents/vetto-x.md` and follow it;
  - read `~/.claude/agent-memory/vetto-x/MEMORY.md` and write to it;
  - read REGULI, ECHIPA, STARE, DECIZII and the agent's board;
  - rename the chat to "vetto-x" and move it into the sidebar group "Echipa Vetto" (id `cg-0ad0d193-7560-431c-b5ef-d90deb763dd4`);
  - say in 3 lines where things stand and what comes next.
- A desktop chat cannot be started as an agent directly: `claude --desktop` refuses `--agent`, tested on 6 Oct. That is why the first message sets the role.

**3. "predă": long chats.**
- When Dumitru writes "predă", the chat saves everything to files:
  - the board: state, done, next, questions;
  - the agent memory;
  - decisions, into DECIZII.md (through the board if the chat is not HQ).
- Then it replies: "Gata, am salvat tot. Poți deschide un chat nou."
- The new chat continues from the files.
- Suggest "predă" when a chat gets long, or on Mondays.

**4. Models (Dumitru, 8 Oct 2026).** The HQ chat runs on **Sonnet 5.5**, because it coordinates. The model is pinned in each agent file:
- **Opus** for the agents that build: production, design, flow, brand, ads, publish. Output must be "top".
- **Sonnet** for ops, lead and pitch.

For a risky or architectural ops task (a big refactor, an architecture analysis), pass `model: "opus"` to the Agent tool. Never downgrade the building agents for cost.

**Why:** chats get summarized and lose detail when they grow. The files are the memory, so no chat is precious.

**How to apply:**
- Don't offer him CLI or agent-view options unless he asks how something works.
- Never write a decision only into the chat.
- Related: [[vetto-agents-setup]], [[explain-simply]], [[humans-decide-veto]].
