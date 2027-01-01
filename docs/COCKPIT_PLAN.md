# COCKPIT — Unified Phone Control for pi, Codex & Claude

> Reference only. [`PLAN.md`](../PLAN.md) is the current plan.

**The complete build plan, design specification, protocol reference, and verification report.**

---

| Field | Value |
|---|---|
| Document | `COCKPIT_PLAN.md` |
| Location | `docs/COCKPIT_PLAN.md` |
| Created | 2027-01-01 |
| Status | Draft v1 — plan + verified groundwork, no code written yet |
| Author | Raunak + Pi (pair-programmed research & plan) |
| Product name (working) | **Cockpit** |
| Scope | **Exactly three agents: pi, Codex, Claude.** No more, no less. |
| Platform | MacBook daemon (always on) + premium native-feel mobile app (Expo / React Native) |
| Primary goal | Control every pi / Codex / Claude session from your phone with a slick, calm, non-terminal UI |
| Secondary goal | The best-looking, most usable agent remote in existence — a portfolio-grade design + systems project |
| Non-goal | Replacing terminals, multi-user SaaS, billing, agent marketplaces, supporting other agents |

---

## Table of Contents

0. [How to read this document](#0-how-to-read-this-document)
1. [Executive summary](#1-executive-summary)
2. [Verified facts (what we actually checked on this machine)](#2-verified-facts-what-we-actually-checked-on-this-machine)
3. [Product specification](#3-product-specification)
4. [Design language & design system](#4-design-language--design-system)
5. [Screen-by-screen specifications](#5-screen-by-screen-specifications)
6. [Information architecture, navigation & state machines](#6-information-architecture-navigation--state-machines)
7. [Unified domain model](#7-unified-domain-model)
8. [System architecture](#8-system-architecture)
9. [Daemon specification](#9-daemon-specification)
10. [Agent adapters](#10-agent-adapters)
    - 10.1 [pi adapter](#101-pi-adapter)
    - 10.2 [Codex adapter](#102-codex-adapter)
    - 10.3 [Claude adapter](#103-claude-adapter)
11. [Mobile app specification](#11-mobile-app-specification)
12. [Security & privacy model](#12-security--privacy-model)
13. [Phased delivery plan](#13-phased-delivery-plan)
14. [Testing, quality gates & TDD covenant](#14-testing-quality-gates--tdd-covenant)
15. [Risks & mitigations](#15-risks--mitigations)
16. [Metrics & performance budgets](#16-metrics--performance-budgets)
17. [Open questions & decisions needed](#17-open-questions--decisions-needed)
18. [Appendices](#18-appendices)
    - A. [pi RPC command reference (verified)](#appendix-a--pi-rpc-command-reference-verified)
    - B. [pi JSON event reference (verified)](#appendix-b--pi-json-event-reference-verified)
    - C. [pi extension-UI protocol (verified)](#appendix-c--pi-extension-ui-protocol-verified)
    - D. [Codex app-server protocol inventory (verified)](#appendix-d--codex-app-server-protocol-inventory-verified)
    - E. [Claude Code CLI flags & SDK notes (verified)](#appendix-e--claude-code-cli-flags--sdk-notes-verified)
    - F. [Unified WebSocket protocol schema](#appendix-f--unified-websocket-protocol-schema)
    - G. [SQLite schema (DDL)](#appendix-g--sqlite-schema-ddl)
    - H. [launchd plist, daemon config, pairing format](#appendix-h--launchd-plist-daemon-config-pairing-format)
    - I. [Design tokens JSON](#appendix-i--design-tokens-json)
    - J. [Sample fixtures (pi, Codex, unified WS frames)](#appendix-j--sample-fixtures-pi-codex-unified-ws-frames)
    - K. [Verification log (commands run + outputs)](#appendix-k--verification-log-commands-run--outputs)
    - L. [Build runbook (from zero to running)](#appendix-l--build-runbook-from-zero-to-running)
    - M. [Glossary](#appendix-m--glossary)
    - N. [References](#appendix-n--references)
    - O. [Named test inventory (authoritative checklist)](#appendix-o--named-test-inventory-authoritative-checklist)
    - P. [Test gate tooling (hooks, gate script, AGENTS.md policy)](#appendix-p--test-gate-tooling-hooks-gate-script-agentsmd-policy)

---

## 0. How to read this document

This document is three things in one:

1. **A verification report** — every claim about an installed agent (pi 1.2.0, Codex CLI 0.178.0,
   Claude Code 2.1.215), every flag, every protocol command, and every npm package version in this
   document was checked on the target MacBook on 2027-01-01. Section 2 and Appendix K hold the
   receipts. Anything *not* verified is explicitly tagged `[UNVERIFIED]` or `[ASSUMPTION]`.
2. **A product + design spec** — the unified phone app, its screens, its motion, its approval
   model, and the exact design tokens. Sections 3–7.
3. **An engineering build plan** — daemon, three adapters, unified protocol, storage, push,
   security, phases, tests, risks, runbooks. Sections 8–18, with the full test inventory and gate
   tooling in Appendices O and P.

> ### The Testing Covenant (owner directive — non-negotiable)
>
> **Tests are the primary focus of this project, not an afterthought.**
>
> 1. **No commit is made unless ALL tests pass.** The gate (`scripts/gate.sh`) runs typecheck,
>    lint, unit tests, contract/fixture tests, integration tests, coverage thresholds, mutation
>    tests on critical modules, and the build check. Any red line = no commit. Enforced by git
>    `pre-commit` and `pre-push` hooks (Appendix P). `--no-verify` is forbidden.
> 2. **Tests are never changed to bypass a failure.** Existing tests are append-only: you may add
>    tests freely, you may not delete, skip, relax, rewrite or re-snapshot an existing test to get
>    green. A bug fix starts with a new failing regression test. If a test itself is genuinely
>    wrong, it may only be changed in a separate commit that (a) explains why in the message,
>    (b) adds a replacement test, and (c) does not contain the production change it would unblock.
> 3. **Add as many tests as you want.** More tests, more fixtures, more property-based and
>    mutation tests are always welcome. The target is **700+ automated checks** (Section 14.11,
>    Appendix O) before v0.1.0.
> 4. **Tests are written first or alongside the code** (TDD: red → green → refactor). Adapters are
>    fixture-first: capture the real protocol (Phase 0) → write contract tests → implement mapping.
> 5. **Forbidden bypass patterns** (Section 14.20): `.skip`/`.only`, deleting failing tests,
>    loosening assertions, auto-accepting snapshots, widening timeouts to hide flakiness, `any` to
>    silence type errors, disabling lint rules, `catch {}` in tests, mocking the unit under test.
>
> These five rules outrank speed, convenience, and aesthetics. Section 14 specifies them in
> detail; Appendix O lists the named tests; Appendix P contains the hook and gate scripts.

Conventions used throughout:

- **MUST / MUST NOT / SHOULD / MAY** are used in the RFC-2119 sense for requirements.
- `[VERIFIED]` = observed directly on this machine (command output captured in Appendix K).
- `[DOCS]` = stated in the agent's own official/local documentation.
- `[UNVERIFIED]` = believed but not yet tested; there is a named spike task to verify it.
- `[ASSUMPTION]` = a product/design assumption that we accept for now.
- Paths beginning with `~/` refer to the developer's home folder (`/Users/you/` in examples).
- Estimates are in **focused engineering days** (one person + AI coding agents), not calendar days.

### What has NOT been done yet

- No application code exists yet. This document is the plan and the verified groundwork.
- We have **not** captured live Codex or Claude event streams yet (only their schemas/flags/help).
  Capturing those is Phase 0 ("protocol spikes").
- We have **not** chosen the final app name, bundle ID, or iPhone-vs-Android first target.
- We have **not** chosen whether the Mac daemon is TypeScript/Bun (recommended, fastest) or Blood
  (optional later port for the portfolio story). Recommendation in Section 17.

---

## 1. Executive summary

### 1.1 The one-paragraph pitch

**Cockpit** turns the always-on MacBook into a private agent server and gives you a beautiful,
native-feeling phone app that shows every **pi**, **Codex**, and **Claude** session as one calm
inbox. You read replies, watch work happen as structured cards (not terminal vomit), answer
permission prompts with one thumb, steer or stop runs while they're working, start new sessions
in any repo, and get a push notification the second an agent needs you. Everything stays on your
machines; the phone reaches the Mac over a private network (ZeroTier/Tailscale) and nothing is
exposed to the public internet.

### 1.2 Why this is buildable (verified on this machine)

| Agent | Installed version | Machine-drivable surface (verified) |
|---|---|---|
| **pi** | `1.2.0` at `/opt/homebrew/bin/pi` | `pi --mode rpc` works live today: we sent `get_state`, `get_available_models`, `get_available_thinking_levels` and received valid JSON responses in under a second. 35 documented RPC commands, a full streaming event model, and an `extension_ui_request` sub-protocol whose `confirm`/`select`/`input`/`editor` dialogs are exactly how approvals can be answered from a phone. |
| **Codex** | `codex-cli 0.178.0` at `~/.local/bin/codex` | A real local `app-server` protocol exists and its full JSON Schema generated successfully (39 top-level schema files + `v2/` with 294 files). We counted **110 client request methods**, **10 server→client request methods** (the approval/ask ones we need), and **88 server notifications** (streaming deltas, turn completion, token usage, diffs). |
| **Claude Code** | `2.1.215` at `/opt/homebrew/bin/claude` | Non-interactive streaming is built in: `--print --input-format stream-json --output-format stream-json --include-partial-messages --replay-user-messages --resume <id>`. Background agents can be listed as JSON (`claude agents --json`). Official Agent SDK is on npm at `@anthropic-ai/claude-agent-sdk@0.3.358` with in-process permission callbacks. Official `--remote-control` exists too (not required for our unified app). |

The phone app toolchain is also verified: **Bun 1.3.14** (with working `bun:sqlite`) and **Node
26.12.0** for the daemon; **Expo 58.1.5**, **React Native 0.89.1**, **expo-router 58.1.2**,
**react-native-reanimated 4.9.0**, **@shopify/flash-list 2.3.3**, **expo-notifications 58.1.12**,
**expo-haptics 58.0.8**, **expo-blur 58.0.7**, **expo-secure-store 58.0.4** on npm. There is no full
Xcode installed (only Command Line Tools), which is why the phone app is **Expo first** — you can
run it on your phone with Expo Go the same day, and add a native build later if you want.

The network piece: our recommendation is a private overlay network (Tailscale or
ZeroTier) so the daemon never listens on a public interface.

### 1.3 What makes this project special (design-first)

Most "remote agent" tools look like a terminal glued to a chat. Cockpit is designed the opposite
way:

- **One inbox, three agents.** pi, Codex, and Claude sessions are normalised into one event model
  so the phone UI never leaks each CLI's quirks.
- **Approval-first.** The permission prompt is the product's signature interaction — a big, clear
  sheet with the exact command or diff, a risk chip, haptics, and one-thumb Allow / Always / Deny.
- **Structured work, not text walls.** Tool calls render as cards: *"Edited 3 files +42 −12"*,
  *"Ran tests · 12 passed · 1.2 s"*. Diffs are syntax-coloured; raw output is collapsible.
- **Calm motion.** One accent per agent, spring transitions, shared-element card→session
  navigation, streaming text that never jitters, skeletons instead of spinners.
- **Voice and thumb-first.** Composer with mic, attach, and steer semantics; everything reachable
  with one hand; 44 pt touch targets; Face ID lock for destructive approvals.

### 1.4 What "eliminating the laptop" means concretely

- The MacBook stays on 24/7 (confirmed by the owner), plugged in, with sleep disabled for the
  daemon (`caffeinate` + launchd `KeepAlive`).
- The phone is the primary control surface; the laptop is the engine room.
- The phone shows: **Needs you** → **Running** → **Recent**. You can run an entire task end to end
  from the phone: create session → prompt (typed or dictated) → watch stream → approve tools →
  steer → read result → start next.
- When you want the terminal back, every agent can resume the same session on the laptop
  (`pi --resume`, `codex resume`, `claude --resume`). The rule is **one owner per live session**
  (Section 7.4).

### 1.5 Timeline at a glance

| Phase | Name | Days | Outcome |
|---|---|---:|---|
| 0 | Spikes & protocol capture | 1.5 | Real event captures for Codex + Claude; decisions locked |
| 1 | Repo + design system + mock screens | 2 | The four hero screens polished with fake data, running on phone |
| 2 | Daemon core + pairing + WS + push | 2 | Phone pairs with Mac, receives test push |
| 3 | **pi adapter end-to-end** (vertical slice) | 3 | Real pi sessions usable from phone every day |
| 4 | Codex adapter | 3 | Codex threads/turns/approvals from phone |
| 5 | Claude adapter | 3 | Claude sessions/streaming/approvals from phone |
| 6 | Unified inbox, polish, voice, diffs | 3 | All three agents side by side; design pass #2 |
| 7 | Hardening, background, security, tests | 2.5 | Always-on, crash-safe, audited, documented |
| 8 | Release build + portfolio packaging | 1 | Local install, demo video, README, blog post |

**Total ≈ 21 focused days** (see Section 13 for the task-level breakdown; every phase includes
its test deliverables, and no phase's DoD is satisfied until the test gate is green).

### 1.6 Owner directives (hard constraints, in force for the whole project)

1. **Exactly three agents — pi, Codex, Claude. No more, no less.** No OpenCode, no other CLIs.
2. **Design-first, premium, non-terminal UI/UX.** The phone app is the product; no terminal look.
3. **Built from scratch, personally, for the owner's own daily use.** Not a fork of existing
   community apps; references are for behavior lessons only.
4. **The MacBook stays on 24/7** and is the engine room; the phone is the control surface.
5. **Tests are the major focus.** No commit before **all** tests pass; tests are never changed to
   bypass failures; add as many tests as you want. The full policy is **The Testing Covenant**
   (Section 0), detailed in Section 14, enumerated in Appendix O, and enforced by the gate in
   Appendix P.

---

## 2. Verified facts (what we actually checked on this machine)

This section is deliberately blunt: only facts with receipts. Exact commands and raw outputs are in
Appendix K.

### 2.1 Machine & toolchain

| Item | Verified value | Evidence |
|---|---|---|
| OS | macOS 15 | `sw_vers` |
| CPU | Apple silicon, arm64 | `uname -m`, `sysctl` |
| Xcode | **Not installed**; active developer dir is `/Library/Developer/CommandLineTools` | `xcodebuild -version` error |
| Swift | Swift 6.1.2 available (CLI), no iOS simulator available via `xcrun simctl` | `swift --version`, `xcrun simctl list` |
| Node | v26.12.0 | `node -v` |
| Bun | 1.3.14 | `bun -v` |
| Bun SQLite | `bun:sqlite` works (`create table` executed) | `bun -e ...` |
| npm | reachable; versions verified (Section 2.6) | `npm view` |

### 2.2 Installed agents

| Agent | Version | Binary path | Notes |
|---|---|---|---|
| pi | **1.2.0** | `/opt/homebrew/bin/pi` | npm package `@earendil-works/pi-coding-agent` latest is `1.12.0`; docs for the installed build live under `/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent/docs/` |
| Codex CLI | **0.178.0** | `~/.local/bin/codex` | Has `app-server`, `remote-control`, `exec`, `queue`, `resume`, `fork`, `agents`, `exec-server` |
| Claude Code | **2.1.215** | `/opt/homebrew/bin/claude` | Has `agents`, `--bg`, `--remote-control`, `-p/--print`, `--input-format`, `--output-format` |
| OpenCode | 1.17.9 | `~/.opencode/bin/opencode` | **Out of scope** (explicitly excluded by owner: "Pi Codex and Claude. No more no less.") |

Existing state observed (non-destructive):

- `~/.pi/agent/` contains `auth.json`, `extensions/`, `sessions/`, `themes/`, `settings.json`, etc.
- `~/.codex/` contains `app-server-daemon/`, `app-server-control/` (control socket symlink into
  `/private/tmp/`), `sessions/` (years 2026, 2027), `state_5.sqlite`,
  `thread_history_1.sqlite`, `session_index.jsonl`, `config.toml`, `auth.json`, and more.
- `~/.claude/` contains `projects/` (per-project session folders such as
  `--Users-you-Documents-Code-crypt--`), `sessions/`, `settings.json`, `skills/`, `tasks/`,
  `history.jsonl`.
- `claude agents --json` returned `[]` (no background sessions at the time of checking).

### 2.3 pi — verified capabilities

**RPC mode is real and working.** Smoke test (run from `/tmp`, offline, no session):

```
pi --mode rpc --no-session --offline
→ {"id":"1","type":"get_state"}                 → response success=true (model info incl. contextWindow, costs)
→ {"id":"2","type":"get_available_models"}      → response success=true (list of models, providers, costs)
→ {"id":"3","type":"get_available_thinking_levels"}
                                                → response success=true {"levels":["off","low","high","max"]}
```

- Framing is strict **JSONL** (one JSON object per line, `\n` terminator; split only on LF, not on
  Unicode line separators — documented explicitly).
- Every command may carry `id`; the matching `response` repeats it; asynchronous command handling
  means clients MUST correlate by id, not order.
- Lifecycle: `prompt` response means *accepted/queued*; completion is signalled by `agent_settled`
  (after retries/compaction/queue drain), not by `agent_end`.
- Streaming: `message_update` events carry `assistantMessageEvent` types: `start`, `text_start`,
  `text_delta`, `text_end`, `thinking_*`, `toolcall_*`, `done`, `error`.
- Tool execution events: `tool_execution_start`, `tool_execution_update`, `tool_execution_end`
  (with `durationMs`, `isError`, `result`).
- Queue/state events: `queue_update` (`steering`, `followUp`), `entry_appended`,
  `session_info_changed`, `thinking_level_changed`.
- Compaction events: `compaction_start` (`manual|threshold|overflow`), `compaction_end`.
- Retry events: `auto_retry_start/end`, `summarization_retry_*`.
- RPC-only events: `bash_execution_update` (streamed chunks, repeats command id), `extension_error`.
- Extension UI sub-protocol (requests from pi with `type:"extension_ui_request"`, an `id`, and a
  `method`): dialog methods that **block until answered** — `select` (`title`, `options`, optional
  `timeout`), `confirm` (`title`, `message`, `timeout`), `input` (`title`, `placeholder`),
  `editor` (`title`, `prefill`); fire-and-forget methods — `notify`, `setStatus`, `setWidget`,
  `setTitle`, `set_editor_text`. Responses: `extension_ui_response` with `value`, `confirmed`, or
  `cancelled`.
- Prompting supports **images** (`{"type":"prompt","message":...,"images":[{"type":"image","data":...,"mimeType":...}]}`)
  and mid-run queueing via `streamingBehavior: "steer"|"followUp"` (or the dedicated `steer` /
  `follow_up` commands).
- Session storage: `~/.pi/agent/sessions/--<path>--/<timestamp>_<session-id>.jsonl`; JSONL entries
  with `id`/`parentId` tree, entry types `SessionHeader`, `SessionMessageEntry`,
  `ModelChangeEntry`, `ThinkingLevelChangeEntry`, `UsageEntry`, `CompactionEntry`,
  `ContextEditEntry`, `BranchSummaryEntry`, `CustomEntry`, `CustomMessageEntry`, `LabelEntry`,
  `SessionInfoEntry`. Versions 1/2/3 exist (v3 current; auto-migrate).
- Full command list: see Appendix A (35 commands).

**Not yet verified for pi:** behavior when an extension calls a dialog while the RPC client is
disconnected (expectation: it blocks; must test), and exact error records for provider failures
(`message_end` / `auto_retry_end` with `finalError` are documented but we haven't captured one live).

### 2.4 Codex — verified capabilities

`codex app-server generate-json-schema --out /tmp/codex-schema` succeeded and produced:

- 39 top-level schema files including `ClientRequest.json`, `ServerRequest.json`,
  `ServerNotification.json`, `CommandExecutionRequestApprovalParams.json`,
  `FileChangeRequestApprovalParams.json`, `PermissionsRequestApprovalParams.json`,
  `ApplyPatchApprovalParams.json`, `ExecCommandApprovalParams.json`, `ToolRequestUserInputParams.json`,
  `McpServerElicitationRequestParams.json`, `JSONRPCRequest/Response/Notification/Error*.json`, plus
  `codex_app_server_protocol.schemas.json` and `codex_app_server_protocol.v2.schemas.json`.
- `v1/` has 2 schemas (`InitializeParams`, `InitializeResponse`); `v2/` has **294** schema files.
- Parsed method inventories (full lists in Appendix D):
  - **110 client → server request methods** (e.g. `initialize`, `thread/start`, `thread/list`,
    `thread/resume`, `thread/read`, `thread/items/list`, `thread/turns/list`, `thread/fork`,
    `thread/name/set`, `thread/compact/start`, `turn/start`, `turn/steer`, `turn/interrupt`,
    `model/list`, `modelProvider/list`, `config/read`, `config/value/write`, `account/read`,
    `account/usage/read`, `account/rateLimits/read`, `mcpServerStatus/list`, `fs/readFile`,
    `fs/watch`, `command/exec`, `review/start`, `fuzzyFileSearch`, …).
  - **10 server → client request methods** (the ones the app must answer):
    `applyPatchApproval`, `execCommandApproval`, `item/commandExecution/requestApproval`,
    `item/fileChange/requestApproval`, `item/permissions/requestApproval`, `item/tool/call`,
    `item/tool/requestUserInput`, `mcpServer/elicitation/request`,
    `account/chatgptAuthTokens/refresh`, `attestation/generate`.
  - **88 server notification methods** (streaming): `item/agentMessage/delta`,
    `item/reasoning/summaryTextDelta`, `item/reasoning/textDelta`, `item/commandExecution/outputDelta`,
    `item/commandExecution/terminalInteraction`, `item/fileChange/outputDelta`,
    `item/fileChange/patchUpdated`, `item/mcpToolCall/progress`, `item/plan/delta`, `item/started`,
    `item/completed`, `turn/started`, `turn/completed`, `turn/diff/updated`, `turn/plan/updated`,
    `thread/started`, `thread/status/changed`, `thread/tokenUsage/updated`, `thread/name/updated`,
    `thread/compacted`, `thread/closed`, `model/rerouted`, `process/exited`, `hook/started`,
    `hook/completed`, `remoteControl/status/changed`, `serverRequest/resolved`, …
- `codex app-server` subcommands: `daemon` ("Manage the local app-server daemon"), `proxy`
  ("Proxy stdio bytes to the running app-server control socket"), `generate-ts`, `generate-json-schema`.
- `codex remote-control` subcommands: `start`, `stop`, `pair` ("Create and print a short-lived
  manual pairing code").
- `codex exec` exists for one-shot non-interactive runs; `codex exec resume` / `fork` / `review`;
  `codex queue` queues a message for an existing session; `codex resume`, `codex fork`,
  `codex agents` (agent command center), `codex archive/delete`.
- Approval parameter schemas are concrete and phone-renderable. Examples:
  - `FileChangeRequestApprovalParams`: `{ itemId, threadId, turnId, startedAtMs, grantRoot?,
    reason? }` (required: `itemId`, `startedAtMs`, `threadId`, `turnId`).
  - `CommandExecutionRequestApprovalParams` and `PermissionsRequestApprovalParams` carry
    file-system/network permission structs (`entries`, `read`, `write`, `network.enabled`, modes
    `read|write|deny`, etc.).
- The app-server daemon keeps its state in `~/.codex/app-server-daemon/`
  (`app-server-control.sock`, `daemon.pid`).

**Not yet verified for Codex:** the actual `initialize` handshake + one live `thread/start` /
`turn/start` exchange with captured notifications. That is Phase 0 Spike B (Appendix L has the
exact commands to run). We also haven't confirmed whether the daemon socket is stable across
Codex upgrades — our adapter should prefer spawning our own `codex app-server` child over stdio
(or `proxy` to the socket) so we control lifecycle.

### 2.5 Claude Code — verified capabilities

Installed CLI flags confirmed from `claude --help` (2.1.215):

- `-p, --print` non-interactive; `--input-format stream-json` (realtime streaming input) together
  with `--output-format stream-json`; `--include-partial-messages`; `--replay-user-messages`;
  `--resume [sessionId]`; `--fork-session`; `--session-id <uuid>`; `--continue`.
- `--bg, --background` ("Start the session as a background agent and return immediately (manage
  with `claude agents`)"), and `claude agents --json` prints active interactive and background
  sessions as JSON without needing a TTY; `claude agents` also supports `--cwd`, `--model`,
  `--permission-mode`, `--effort`, `--mcp-config`, `--settings`, `--add-dir`.
- Permission/behaviour controls: `--permission-mode <mode>`, `--allowedTools/--allowed-tools`,
  `--disallowedTools/--disallowed-tools`, `--settings <file-or-json>`, `--mcp-config`,
  `--append-system-prompt`, `--model`, `--fallback-model`, `--add-dir`,
  `--dangerously-skip-permissions` (never use remotely), `--allow-dangerously-skip-permissions`.
- Official Remote Control exists in the CLI: `--remote-control [name]`,
  `--remote-control-session-name-prefix <prefix>` (it pairs with the Claude iOS/Android app's
  Code tab; documented externally as `claude remote-control` / `/rc` / `/mobile`).
- npm: `@anthropic-ai/claude-agent-sdk@0.3.358` is available (in-process SDK with permission
  callbacks like `canUseTool`; docs referenced in `[DOCS]`).

**Not yet verified for Claude:** exact `stream-json` message shapes (assistant/user/result/
control_request frames) and whether our permission flow needs the SDK or can be done purely with
CLI flags + stream-json. Phase 0 Spike C captures a real session and freezes fixtures.

### 2.6 npm package versions verified today

| Package | Latest (verified) | Role in Cockpit |
|---|---:|---|
| `expo` | 58.1.5 | App framework |
| `expo-router` | 58.1.2 | File-based navigation |
| `react-native` | 0.89.1 | Runtime |
| `react-native-reanimated` | 4.9.0 | Motion / springs (note: the bare npm name `reanimated` is a placeholder 0.0.1-alpha; use `react-native-reanimated`) |
| `@shopify/flash-list` | 2.3.3 | Session timeline list virtualization |
| `expo-notifications` | 58.1.12 | Push notifications |
| `expo-haptics` | 58.0.8 | Tactile feedback on approve/send |
| `expo-blur` | 58.0.6/0.7 | Header + sheet materials |
| `expo-secure-store` | 58.0.4 | Device token + biometric-gated secrets |
| `expo-image` | 58.0.19 | Avatars/images/screenshots |
| `expo-file-system` | 58.0.18 | Attachments/upload cache |
| `expo-clipboard` | 58.0.4 | Copy code/commands |
| `expo-linking` | 58.0.18 | Deep links (`cockpit://pair?...`) |
| `expo-speech` | 58.0.4 | Optional TTS for completion announcements |
| `expo-glass-effect` | 58.0.6 | Optional iOS glass surfaces |
| `@tanstack/react-query` | 5.109.0 | Server-state cache in app |
| `zustand` | 5.1.1 | Local UI state |
| `@anthropic-ai/claude-agent-sdk` | 0.3.358 | Claude adapter option B |
| `@earendil-works/pi-coding-agent` | 1.12.0 (installed CLI 1.2.0) | pi adapter option B (SDK) |

### 2.7 Network / transport findings

| Tool | Status |
|---|---|
| **ZeroTier** | Viable private overlay network |
| **ngrok** | Usable for a quick temporary tunnel during dev only (not recommended as the permanent path) |
| **Tailscale** | Recommended on Mac + phone as the cleanest private mesh |
| **caffeinate** | `/usr/bin/caffeinate` present |
| **KeepingYouAwake / Jiggler** | Can complement `caffeinate`, but the daemon should own its own `caffeinate` assertion |

### 2.8 What we verified about the competition (and why we're still building)

We confirmed the category exists: official Claude Code Remote Control (Claude mobile app Code tab),
official/experimental Codex remote control (`codex remote-control pair`, ChatGPT app), and several
community tools that unify multiple agents (Agents Away, HAPI, Temmo, Agentman, PocketDesk,
pairfob; pi-specific: pi-web, pi-remote, pi-phone, pi-remote-control). **This does not block the
build.** Reasons: (1) the owner explicitly wants their own, (2) none of them are design-led to the
standard we are targeting, (3) they typically either wrap tmux/terminal scraping or only support
one vendor well, (4) owning it gives us control over the exact 3-agent scope, approvals UX, push
behaviour, and privacy. We will not copy their code; they remain useful as fallbacks and as
cautionary references for edge cases (session ownership, approval semantics).

### 2.9 Key unknowns (spikes required before Phase 3)

| # | Unknown | Spike | Done when |
|---|---|---|---|
| U1 | pi RPC `switch_session` / `new_session` exact payloads & events | Phase 0/3 | We can list + create + resume a session via RPC and capture fixtures |
| U2 | pi `extension_ui_request` while no client is reading stdin | Phase 3 | Agent blocks safely, or we add a `pi` watcher that always answers dialogs immediately when phone offline |
| U3 | Codex `initialize` handshake + `thread/start` + `turn/start` live frames | Phase 0 Spike B | Captured JSONL fixtures for thread started / item deltas / turn completed / approval request |
| U4 | Codex approvals: which request method fires under default config (`item/commandExecution/requestApproval` vs `execCommandApproval`), and exact response shape | Phase 0 Spike B | Response accepted; turn continues |
| U5 | Claude stream-json frame shapes + how permission prompts surface without TTY | Phase 0 Spike C | Captured fixtures; decision: CLI stream-json vs Agent SDK |
| U6 | Claude session enumeration + resume identity (`claude agents --json`, session-id semantics) | Phase 0 Spike C | Can list & resume from daemon with captured fixtures |
| U7 | Expo Go push limitations vs dev build (Expo Go can't always get push tokens on Android/iOS SDK 53+) | Phase 2 | Documented fallback: ntfy/Telegram bot or local notifications while app foregrounded; dev build later |
| U8 | ZeroTier/Tailscale on iPhone background restrictions (WS connection lifetime) | Phase 2 | Reconnect algorithm validated on cellular/wifi transitions |

---

## 3. Product specification

### 3.1 Vision

> **Your agents are working on the Mac. You're on the couch. You see everything that matters in
> one calm place, and you answer with your thumb.**

Cockpit is not a terminal in your pocket. It is a **supervision surface** for autonomous coding
agents: a beautiful, fast, private app that tells you *what is happening*, *what needs you*, and
*what changed* — across pi, Codex, and Claude — and lets you act in one tap.

### 3.2 Product principles (in priority order)

1. **Tests gate every commit.** Correctness is not negotiable: a feature is not done until its
   tests (and every existing test) pass; tests are never edited to bypass failures. This ranks
   above every other principle because trust in approvals and sessions depends on it.
2. **Calm beats dense.** Every screen answers one question. The home screen answers "what needs
   me right now?". The session screen answers "what is happening and what changed?".
3. **Approvals are the hero.** The permission prompt is the most important interaction in the
   product. It must be unambiguous, fast, beautiful, and safe.
4. **Structured, not raw.** Never show ANSI, never show a wall of monospace unless the user opens
   a code/diff card. Tool calls become cards with icons, durations, and outcomes.
5. **Thumb-first, one hand.** Primary actions live in the bottom third. Sheets slide up from the
   bottom. No hover-only states. 44 pt minimum targets, 52 pt for primary actions.
6. **Native feel, custom soul.** Use platform behaviours (sheet presentation, haptics, dynamic
   type, back gesture) but a distinctive visual identity (Section 4) — not a generic UI kit.
7. **Quiet until it matters.** No noisy animations. Motion only to explain change (card → detail,
   new message arrival, approval slide-up). Push notifications only for *needs you* and *done*.
8. **Private by construction.** Local-only. No analytics, no accounts, no cloud. The relay (if
   any) is your own private network. Secrets never leave the Mac; logs are redacted.
9. **Three agents, one grammar.** The UI never branches into three designs — one model, three
   accent colours and small capability differences (e.g., pi has mid-run steer; Claude has
   background agents; Codex has plan/diff notifications).
10. **Honest states.** If something is unknown, show a skeleton or say "connecting…". Never fake
    streaming, never silently drop an approval.

### 3.3 Scope (what is in, what is out)

**In scope (v1):**

- Paired iOS/Android phone app (Expo; one codebase) with:
  - unified inbox (needs-you / running / recent),
  - session timeline with streaming text, thinking summaries, tool cards, diff cards, test cards,
    image previews,
  - approval sheets (command, file change, permissions, plain confirm/select/input dialogs),
  - composer (text, mic dictation, image attach, steer/follow-up semantics, abort),
  - new session flow (agent → repo → model/thinking → prompt),
  - session list/resume/fork where the agent supports it,
  - push notifications for *needs you* and *done*, with deep link into the session,
  - QR pairing with the Mac daemon; Face ID app lock; device revoke,
  - settings: agent health, connection health, notification preferences, theme (dark default,
    light optional), daemon info.
- Mac daemon (`cockpitd`) managing the three agents, persistence, push, pairing, WS/HTTP API,
  launchd auto-start, log rotation, crash-safe state.
- Adapters for **pi**, **Codex**, **Claude** only.

**Explicitly out of scope (v1, and forever for "no more no less"):**

- Other agents (OpenCode is excluded by the owner's instruction).
- Running agents on the phone itself.
- Cloud hosting / accounts / multi-user / teams.
- Editing files in a full code editor on the phone (viewing diffs is in scope; editing code is not).
- Voice *output* conversations (TTS is optional nice-to-have).
- App Store / Play Store release (personal install first; TestFlight later if ever).
- Windows/Linux host daemon (macOS first; the daemon is portable TS if ever needed).

### 3.4 Personas

**Primary — "the operator" (the owner).** Software engineer with one always-on MacBook
(Apple silicon, macOS 15) and an iPhone. Uses pi everyday, Codex and Claude regularly. Wants to dispatch work,
approve commands, correct direction, and read results from the phone without opening a laptop.
Cares deeply about visual craft: notices haptics, easing curves, typography, and spacing.

**Secondary — "the agent" (the AI coding agent using the app).** In future versions, MCP tools can
expose Cockpit to an agent (e.g., "ask the human for approval with context"). Not required for v1
but the data model should not preclude it.

### 3.5 Core jobs to be done

| # | Job | Where it happens | Success test |
|---|---|---|---|
| J1 | "Tell me what needs me right now" | Inbox | Open app → understand state in < 2 s |
| J2 | "Approve or deny a command safely" | Approval sheet / Inbox card | Thumb-reachable, exact command visible, risk labelled, one tap + haptic |
| J3 | "Start a task in a repo with pi/Codex/Claude" | New Session sheet | 3 taps: agent → repo → prompt (or voice) |
| J4 | "Watch work happen without reading a terminal" | Session timeline | Streaming text + tool cards + diff cards, no ANSI |
| J5 | "Interrupt / correct direction mid-run" | Session composer | "Steer" is explicit and confirmed by the agent (`steer` / `turn/steer` / interrupt) |
| J6 | "Know when it's done" | Push notification | Tapping opens the session at the result |
| J7 | "Pick it up later on the laptop" | Any agent CLI | Same session id resumes on the Mac with full context |
| J8 | "Stay private" | Whole system | Nothing listens publicly; no third-party telemetry |

### 3.6 Terminology

| Term | Meaning in Cockpit |
|---|---|
| **Agent** | One of `pi`, `codex`, `claude`. |
| **Session** | One agent conversation with persistent identity and transcript (pi session file; Codex thread; Claude session id). |
| **Turn** | One user prompt + the agent's work until it settles (Codex `turn`; pi runs until `agent_settled`; Claude until `result`). |
| **Event** | Anything the daemon reports to the phone: message deltas, tool calls/results, approval requests, status changes, cost updates. |
| **Approval** | A pending decision the agent is blocked on (command execution, file change, permission request, dialog/confirm/select/input). |
| **Needs you** | Aggregate state: at least one session or approval is waiting for the human. |
| **Tool card** | UI representation of a tool invocation (`edit`, `bash`, `read`, `search`, MCP tool, …). |
| **Repo** | A working directory (git repo) on the Mac; sessions belong to a repo. |
| **Paired device** | A phone that has completed QR pairing and holds a valid device token. |
| **Steer** | A message injected into a running turn (pi `steer`; Codex `turn/steer`; Claude interrupt-then-prompt / SDK interrupt). |
| **Follow-up** | A message queued to run after the current turn finishes. |

### 3.7 Feature requirements (functional)

**FR-1 Pairing.** The Mac daemon prints/renders a QR code containing `cockpit://pair?host=<tailnet-ip>:<port>&token=<one-time-token>&fp=<cert-fingerprint>`. Scanning it pairs the device; the one-time token is exchanged for a long-lived device token stored in SecureStore.

**FR-2 Unified inbox.** Lists sessions across all three agents, grouped: **Needs you** (approvals or questions pending), **Running**, **Recent/Idle**. Each row shows agent badge, title, repo, last activity, elapsed time, context/cost chip, and a one-line status ("Waiting for approval: `rm -rf dist`").

**FR-3 Session creation.** User picks agent (3 tiles), repo (recent list + search), optional model + thinking level (pi, Codex, Claude), and an optional initial prompt (text or dictated). Daemon spawns/resumes and returns the session.

**FR-4 Session timeline.** Streams assistant text deltas, thinking summaries (collapsed by default), tool cards, diff cards, test/run cards, images, system/error notices. Auto-scrolls with a "jump to latest" affordance when user scrolls up.

**FR-5 Approvals.** Any pending approval surfaces (a) as a sticky card on the session, (b) in Needs you on the inbox, (c) as a push notification. The approval sheet presents: agent + repo + session; action type; exact command / file-change list / permission delta; risk chip; timeout if any; buttons **Allow once**, **Always allow in this repo** (when supported), **Deny**, and **Deny with message…**.

**FR-6 Steer / follow-up / abort.** While a turn is running: sending text opens a small segmented choice *Steer now* (default) vs *Follow up after*; a red stop control aborts (`abort` / `turn/interrupt` / Claude interrupt). pi supports `steer`/`follow_up` natively; Codex supports `turn/steer` and `turn/interrupt`; Claude uses SDK interrupt + prompt.

**FR-7 Models & thinking.** For pi: `get_available_models`, `set_model`, `set_thinking_level`; Codex: `model/list`; Claude: `--model` per session (and per-session override when supported). At minimum, a read-only display of the active model in the session header, with a picker where the API allows it.

**FR-8 Session lifecycle.** New, rename (pi `set_session_name`; Codex `thread/name/set`), resume/attach (pi `switch_session`; Codex `thread/resume`; Claude `--resume`), fork/clone (pi `fork`/`clone`; Codex `thread/fork`), archive/hide locally. Deleting from phone is out of scope for v1 (dangerous; use laptop).

**FR-9 Push notifications.** For *needs you* (approval/question) and *done* / *failed*. Coalesced (one per session, latest state) and deep-linked. Quiet hours option; per-agent mute.

**FR-10 History.** The daemon keeps transcripts (from adapters + own sqlite) so the phone can scroll back instantly and offline-ish (cached), and so notifications can reference context.

**FR-11 Health & diagnostics.** Settings shows daemon version, uptime, connection state (wifi/cellular), agent versions & auth status, last protocol error; a "Copy diagnostics" button.

**FR-12 Security controls.** Biometric app lock, Face ID for destructive approvals, revoke device, rotate pairing, view audit log of approvals on the Mac (CLI `cockpitd audit`).

### 3.8 Non-functional requirements

| ID | Requirement | Target |
|---|---|---|
| NFR-1 | Time from push tap to session visible | ≤ 400 ms warm, ≤ 1.2 s cold |
| NFR-2 | Event → phone render latency (Wi-Fi LAN) | p50 ≤ 60 ms, p95 ≤ 150 ms |
| NFR-3 | Daemon memory (idle, 6 sessions) | ≤ 120 MB RSS |
| NFR-4 | Daemon event-loop blocking | No sync FS/CPU work > 10 ms on the hot path |
| NFR-5 | App cold start (release) | ≤ 1.5 s to interactive inbox |
| NFR-6 | Battery | No polling when backgrounded; push-driven |
| NFR-7 | Reconnect | Automatic; resumes from last event seq without losing events |
| NFR-8 | Crash safety | Daemon restart re-attaches/restores sessions; transcripts intact |
| NFR-9 | Privacy | No third-party analytics; outbound only to agent providers, private network, Expo push (metadata only) |
| NFR-10 | Accessibility | Dynamic Type, contrast AA, VoiceOver labels on all controls, Reduce Motion respected |

### 3.9 What the user sees in 30 seconds (the golden path)

1. Phone shows Inbox: **Needs you · pi — "Run migrations?"** with the command in a card.
2. Tap → approval sheet slides up with spring + light haptic; command is mono in a rounded code block; risk chip says *runs command*.
3. Tap **Allow once** → sheet dismisses, success haptic, session card turns into *Running · applying 3 files…*.
4. Stream of text appears with a subtle cursor; a tool card expands: *"Edited 3 files +42 −12"*, tap to see coloured diff.
5. A push arrives 40 s later: **Claude finished** → tap → session jumps to the result summary card.
6. Composer: hold mic → "now open a PR and summarise" → release → sends as follow-up.

---

## 4. Design language & design system

> This is the heart of the project. The daemon is plumbing; **the app is the product**.

### 4.1 Visual direction

**"Calm instrument panel."** Think of the precision of a cockpit instrument (hence the name) with the
quiet of a reading app. Dark-first, deep near-black canvas, soft elevated cards with hairline
borders, one saturated accent per agent, generous whitespace, big type for status, and code only
where code matters.

**Do**

- Near-black canvas; cards one step lighter; borders at ~8% white; soft inner glow on active cards.
- One accent per agent + one semantic status colour. Colour communicates *who* and *state*, never decoration.
- A single typeface (SF Pro via system) for UI; monospace *only* inside code/diff/output blocks.
- Large titles that collapse on scroll; pill status chips; corner radii 16–24; continuous (squircle) feel.
- Springy motion with intent: sheets slide up with damping, list→detail shared transition, approval arrival nudges the card up 2 px and pulses once.
- Real content first: no decorative gradients behind text; no glassmorphism abuse (only on nav/sheet chrome).

**Don't**

- No terminal walls, no ANSI colour, no monospace body copy, no blinking cursors longer than a subtle 2 Hz dot.
- No stock UI kit look (no default Material shadows, no purple-on-white SaaS gradients).
- No more than 2 type weights on a screen (Semibold + Regular; Medium for captions/chips).
- No spinners as the primary loading state — use skeletons and streaming placeholders.
- No red for "agent is working"; red is only for stop/destructive/deny.

### 4.2 Brand identity

- **Name**: Cockpit (working name; alternatives: Halo, Orbit, Relay, Helm, Flight Deck).
- **Mark**: an abstract 3-lobed aperture / three dots in a ring (three agents, one lens), rendered as a tinted glyph.
- **Voice & tone**: calm, concise, human. Errors say what happened and what to do next ("Claude needs
  permission to run a shell command", not "Permission requested").
- **App icon**: dark squircle, soft radial glow in the three agent colours converging on a single
  dot; optional subtle inner shadow.
- **Splash**: monochrome mark + wordmark; no taglines.

### 4.3 Colour system

Base (dark theme — default):

| Token | Hex | Usage |
|---|---|---|
| `bg.canvas` | `#070709` | App background behind everything |
| `bg.surface` | `#0E0F12` | Cards, rows, grouped sections |
| `bg.surface2` | `#15171C` | Nested cards, inputs, hover/pressed |
| `bg.surface3` | `#1C1F26` | Elevated sheets, menus |
| `border.hairline` | `rgba(255,255,255,0.08)` | Card edges, separators |
| `border.strong` | `rgba(255,255,255,0.16)` | Focus, selected, inputs |
| `text.primary` | `rgba(255,255,255,0.94)` | Titles, body |
| `text.secondary` | `rgba(255,255,255,0.62)` | Descriptions, metadata |
| `text.tertiary` | `rgba(255,255,255,0.38)` | Timestamps, hints |
| `accent.pi` | `#F5B759` | pi badge, pi session glow, pi streaming cursor |
| `accent.codex` | `#5FE3C0` | Codex badge/glow |
| `accent.claude` | `#E08A66` | Claude badge/glow |
| `status.running` | `#7C8CFF` | Running dot/ring (neutral-indigo, not alarm) |
| `status.needsYou` | `#FFC53D` | Needs you pill, approval border |
| `status.done` | `#54D68A` | Done check |
| `status.error` | `#FF6B6B` | Failures, destructive |
| `button.primary.bg` | `#FFFFFF` | Primary CTA in dark theme (black text) |
| `diff.add.bg` | `rgba(84,214,138,0.14)` | Added lines |
| `diff.add.fg` | `#8FF0B4` | Added text / `+` gutter |
| `diff.del.bg` | `rgba(255,107,107,0.14)` | Removed lines |
| `diff.del.fg` | `#FFA3A3` | Removed text / `−` gutter |

Light theme (optional, same tokens mirrored): `bg.canvas #F6F6F7`, `bg.surface #FFFFFF`,
`text.primary #111214`, borders `rgba(0,0,0,0.08)`, accents darkened 8% for contrast.

**Rules**

- Agent accent is used on: the agent badge/avatar tint, the session's left accent hairline (2 pt),
  the streaming cursor/tint, and the "thinking" shimmer. Never on body text.
- Semantic status never uses an agent accent colour.
- Contrast: text.primary on bg.surface ≥ 12:1; text.secondary ≥ 4.5:1; chips use 14–16% tinted fills with full-colour text.

### 4.4 Typography

| Role | Face | Size / line | Weight | Tracking |
|---|---|---|---|---|
| Large title (Inbox, session title) | SF Pro Display (system) | 30 / 34 | Bold (700) | −0.4 |
| Title 2 (section heads) | SF Pro Display | 20 / 24 | Semibold (600) | −0.2 |
| Body (messages) | SF Pro Text | 16 / 23 | Regular (400) | −0.1 |
| Body emphasis | SF Pro Text | 16 / 23 | Semibold | −0.1 |
| Caption / metadata | SF Pro Text | 12.5 / 16 | Medium (500) | +0.1 |
| Chip / pill label | SF Pro Text | 12 / 14 | Semibold | +0.2 |
| Button | SF Pro Text | 16 / 20 | Semibold | 0 |
| Code / diff / command | SF Mono | 13 / 19 | Regular | 0 |
| Tiny mono (log lines) | SF Mono | 12 / 17 | Regular | 0 |

- Dynamic Type: all roles scale with the system text size (up to AX3 in v1; layout must not break).
- Markdown in messages: headings map to Title2/Title3; inline code = SF Mono on `bg.surface2`
  pill; links use accent-free underline; lists use 16/24; code blocks get a copy button and are
  collapsible beyond 12 lines.

### 4.5 Spacing, layout, radii, elevation

- Spacing scale (pt): `2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64`. Screen gutter 16; card padding 16;
  card-to-card gap 12; section gap 24.
- Radii: `pill 999`, `card 20`, `cardSmall 14`, `sheet 28 (top corners)`, `code 12`, `input 18`.
- Elevation: no drop shadows on dark surfaces except sheets (soft black 40% 24 pt blur) and the
  composer (subtle 1 px top border + 16% black shadow). Use hairline borders for separation.
- Screen structure: large title header → optional summary strip → content list; sticky blurred
  header when scrolled; safe-area aware bottom composer; tab bar hidden inside session (full-bleed
  detail).

### 4.6 Motion

| Motion | Spec |
|---|---|
| Standard spring | damping 0.86, stiffness 220, mass 1 (≈ 320 ms settle) |
| Sheet present | translateY from bottom + backdrop blur fade; spring damping 0.88; corner radius animates 0→28 |
| Card → session | shared element: card scales to full screen (iOS-like), title cross-fades; 340 ms spring |
| Approve | sheet dismiss 240 ms ease-out + haptic `impactMedium` + card status morph (colour cross-fade 180 ms) |
| Streaming text | append-only; no reflow jumps; subtle 2 Hz blinking 2 pt cursor dot in agent accent; text fades in 8 ms/char cap |
| New event arrives while scrolled up | pill button "↓ New activity" slides in at bottom of list (180 ms) |
| Needs-you pulse | one 300 ms soft glow on arrival, then static; never loops |
| Reduce Motion | cross-fades only, ≤ 120 ms; disable shared-element zoom |

### 4.7 Haptics

| Action | Haptic |
|---|---|
| Send prompt | `selection` |
| Approval arrives (foreground) | `notificationWarning` (once) |
| Allow once / Always | `impactMedium` |
| Deny | `impactLight` |
| Stop / abort | `impactHeavy` |
| Turn done (foreground) | `notificationSuccess` |
| Error | `notificationError` |
| Pull to refresh threshold | `impactLight` + scale 1.0→1.06 |

### 4.8 Iconography

- Use SF Symbols on iOS (`symbol` names via Expo's SFSymbol or `@expo/vector-icons` SF/Material
  fallback for Android). Style: regular weight, 20–22 pt in cards, 18 pt in chips.
- Agent glyphs: simple custom monograms inside tinted squircle badges — **π** (pi), **C** mark
  (Codex), **✦** (Claude) — 20 pt badge in lists, 28 pt in session header.
- Tool icons: edit = pencil.line; read = doc.text; bash/command = terminal; search = magnifyingglass;
  test = checkmark.seal; web = globe; mcp = puzzlepiece.extension; plan = list.bullet.rectangle;
  permission = lock.shield; error = exclamationmark.triangle.

### 4.9 Component inventory (with props)

| Component | Variants | Notes |
|---|---|---|
| `AgentBadge` | pi/codex/claude, sizes 20/28/40 | Tinted squircle + glyph; optional live dot |
| `StatusChip` | running, needsYou, done, error, idle | Pill, tinted fill, dot or tiny icon |
| `SessionRow` | compact / comfortable | Badge, title (1 line), repo · time, one-line status, right-side cost/context |
| `NeedsYouCard` | command / fileChange / permission / question | Big, elevated, accent border 1.5 pt, action buttons inline (Allow/Deny) for quick path; tap → sheet |
| `ApprovalSheet` | full | Title, agent+repo, risk chip, command/diff/perm block, buttons, deny-with-message field, timeout ring |
| `RiskChip` | runs command, writes files, network, destructive | Coloured per risk; icon + label |
| `CodeBlock` | static / collapsible / copyable / highlighted | SF Mono, max 12 lines collapsed, copy button |
| `DiffCard` | inline summary / full | +/− counts, file list, hunk expand, syntax-coloured diff lines |
| `ToolCard` | collapsed / expanded / running / error | Icon, title, subtitle, duration, right chevron; progress shimmer while running |
| `MessageBubble` | assistant / user / system | Assistant plain text (full width, no bubble) vs user bubble (`bg.surface2`, right-aligned); system notices centered, caption |
| `ThinkingDisclosure` | collapsed / expanded | "Thought for 6s" with chevron; shimmer while thinking |
| `Composer` | empty / typing / running (steer) / recording | Pill input, mic, attach, send/stop; segmented steer/follow-up when running |
| `VoiceOverlay` | listening / transcribing | Waveform ticks, cancel, live partial text |
| `EmptyState` | inbox / session / repo | Glyph, title, one-line body, primary action |
| `Skeleton` | row / card / message / diff | Shimmer 1.4 s linear, low contrast |
| `SegmentedControl` | 2–4 segments | iOS-style pill with matched-geometry thumb |
| `ModelPicker` | sheet | Searchable list grouped by provider; cost/context captions |
| `RepoPicker` | sheet | Recents + search; shows branch and active session count |
| `Toast` | info / error | Bottom-floating pill; 2.4 s auto-dismiss |
| `RefreshControl` | — | Native pull-to-refresh tinted per theme |
| `Banner` | offline / reconnecting / daemon-down | Thin strip under header, amber; auto-hides on reconnect |
| `QRPairScanner` | camera | Pair with Mac; flashlight toggle; haptic on detect |
| `SessionHeader` | standard | Large title collapses; agent badge + repo + status pill + overflow (rename, resume, fork, model) |
| `NotificationPrefs` | settings rows | Toggles per event class, quiet hours picker |

### 4.10 Content & writing style

- Titles: sentence case, max 2 lines, derived from first prompt or agent's session name.
- Status lines: present-tense verb phrases ("Editing 2 files", "Running tests", "Waiting for approval").
- Approval copy: **what** the agent wants, **where** (repo + path/command), **why** if the agent
  gave a reason, **risk**. Never just "Allow?".
- Empty inbox: "Nothing needs you. Your agents are resting." with a subtle mark animation.
- Errors: cause + next action ("Lost connection to the Mac. Retrying… Check that the daemon is
  running: `cockpitd status`.").

---

## 5. Screen-by-screen specifications

All wireframes are 390 × 844 pt (iPhone logical). `▓` = tinted surface, `●` = agent accent dot,
`▸` = chevron, `⊕` = add button. Every screen lists: purpose, layout, components, states,
interactions, motion, haptics, accessibility, analytics (none).

### 5.1 Inbox (home)

**Purpose:** answer "what needs me right now?" in under two seconds.

```
┌──────────────────────────────────────────────┐
│  Cockpit                       ● connected   │  ← large title; right: tiny daemon dot
│                                              │
│  NEEDS YOU (1)                               │
│  ┌────────────────────────────────────────┐  │
│  │ ● pi  ·  crypt                          │  │  ← NeedsYouCard, accent border
│  │ Run migrations?                         │  │
│  │ rm -rf dist && bun run migrate          │  │  ← mono, 1 line, ellipsis
│  │ [ Allow once ]                 [ Deny ] │  │  ← quick actions (sheet on tap of card)
│  └────────────────────────────────────────┘  │
│                                              │
│  RUNNING (2)                                 │
│  ┌────────────────────────────────────────┐  │
│  │ ● claude ·  nexus-hub       0:42  ▸    │  │  ← pulsing running dot, elapsed
│  │ Refactoring the auth middleware         │  │
│  │ Editing src/auth.ts…                    │  │  ← live status from last tool card
│  └────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────┐  │
│  │ ● codex ·  crypt            1:08  ▸    │  │
│  │ Fix flaky test in payments              │  │
│  │ Running bun test…                       │  │
│  └────────────────────────────────────────┘  │
│                                              │
│  RECENT                                      │
│  ┌────────────────────────────────────────┐  │
│  │ ● pi · crypt · 2h ago      ✓ done      │  │
│  └────────────────────────────────────────┘  │
│                                              │
│                                    ┌────┐    │
│                                    │ ⊕  │    │  ← floating new-session button (56pt)
│                                    └────┘    │
└──────────────────────────────────────────────┘
```

- **Layout:** inset grouped list on `bg.canvas`; section headers uppercase 12.5 pt `text.tertiary`.
  Large title 30 pt bold. Floating `+` bottom-right above safe area, white on dark, black glyph.
- **States:** loading (3 skeleton rows), offline (banner + cached list dimmed 60%), empty (empty
  state with mark + "Start your first session"), error (banner with retry).
- **Interactions:** tap row → Session (shared element); tap Allow/Deny on a NeedsYouCard →
  immediate resolve (haptic) without opening sheet; long-press row → context menu (Open on Mac
  info, Rename, Mute notifications, Copy session id); pull to refresh → re-fetch `/sessions`.
- **Live updates:** rows reorder with spring when status changes; new *needs you* enters from top
  with 2 px nudge + one-shot glow + `notificationWarning` haptic if foregrounded.
- **Accessibility:** each row is one accessible element: "pi session in crypt, waiting for
  approval: Run migrations. Actions: Allow once, Deny."

### 5.2 Session (timeline)

**Purpose:** watch work happen, read results, steer, approve.

```
┌──────────────────────────────────────────────┐
│ ‹  ● pi   crypt                    ⋯         │  ← collapsed header: back, badge, repo, menu
│    Migrate the payments schema               │  ← session title, 1 line, semibold
│    ● running · Claude Fable 5 · 12% ctx      │  ← status pill + model + context ring
├──────────────────────────────────────────────┤
│                                              │
│  YOU                                         │
│                        ┌───────────────────┐ │
│                        │ add the migration │ │  ← user bubble right, bg.surface2
│                        └───────────────────┘ │
│                                              │
│  ● pi                                        │
│  I'll inspect the schema first, then add     │  ← assistant text, full width, 16/23
│  the migration and run the tests.            │
│                                              │
│  ┌────────────────────────────────────────┐  │
│  │ ✎ Edited 2 files           +38 −4   ▸  │  │  ← DiffCard collapsed (tap to expand)
│  └────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────┐  │
│  │ ▸ Thought for 6s                       │  │  ← thinking disclosure
│  └────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────┐  │
│  │ ⌘ Ran `bun test`         ✓ 12 passed   │  │  ← ToolCard (tap expands output)
│  └────────────────────────────────────────┘  │
│                                              │
│  ┌────────────────────────────────────────┐  │
│  │ ⚠ Needs your approval                  │  │  ← sticky approval card (bottom)
│  │ Run `bun run migrate`                  │  │
│  │ [ Allow once ]  [ Always ]  [ Deny ]   │  │
│  └────────────────────────────────────────┘  │
│                                              │
│  ┌────────────────────────────────────────┐  │
│  │ Message pi…                    ◉  ⏹    │  │  ← composer running state: mic + stop
│  └────────────────────────────────────────┘  │
└──────────────────────────────────────────────┘
```

- **Header:** collapses on scroll (agent badge + repo + title → 44 pt bar with title fading in).
  Right menu `⋯`: Rename, Model & thinking, Copy session id, Fork/Clone (agent-dependent), Open on
  Mac help, Mute.
- **Timeline items:** user bubble; assistant markdown (no bubble, comfortable measure); thinking
  disclosure; tool cards; diff cards; run/test cards; image cards (tap → full-screen pinch);
  system notices (compaction, retries, model change, aborted, errors) rendered as centered
  captions with icon; approval card sticky when active.
- **Streaming:** text appends with smooth fade; tool cards appear in *running* state with shimmer
  and duration counter, then morph to final state (`✓ 12 passed · 1.2 s`) with a 180 ms cross-fade.
- **Composer:** idle = pill input + mic + attach(`+`/photo) + send arrow (enabled when text).
  Running = input remains; send button becomes segmented action: **Steer** (default) / **Follow
  up** (small toggle above composer when focused) + red **Stop** button. While recording: overlay
  with waveform + live transcript + cancel/Send.
- **Scroll behavior:** sticks to bottom while streaming unless user scrolls up; then a floating
  "↓ New activity" pill appears; tapping returns to bottom.
- **States:** connecting (skeleton timeline), reconnecting banner, empty new session (glyph +
  "Send the first message"), approval pending (sticky card), agent error (inline error card with
  Retry), context compaction notice, session closed/finished (footer "Completed · 2m 14s · $0.14").
- **Interactions:** tap tool card → expand inline; tap diff → full diff sheet; tap image →
  fullscreen; long-press message → copy; swipe from left edge → back to inbox.
- **Haptics:** tool card completion = `selection`; approval arrival = warning; stop = heavy.

### 5.3 Approval sheet

**Purpose:** the safest, clearest approval decision possible with one thumb.

```
┌──────────────────────────────────────────────┐
│                    ▁▁▁▁▁                     │  ← grabber + blur backdrop
│  ● pi wants to run a command                 │  ← agent badge + clear title
│  crypt · payments migration                  │  ← repo + session title, secondary
│                                              │
│  ┌────────────────────────────────────────┐  │  ← RiskChip row: [⌘ Runs command] [writes files?]
│  │ bun run migrate                        │  │  ← CodeBlock, mono 14, selectable
│  └────────────────────────────────────────┘  │
│  Why: applies the new payments schema        │  ← agent reason if provided
│                                              │
│  Trusted once. You can review the output     │  ← calm caption
│  in the session.                             │
│                                              │
│  ┌────────────────────────────────────────┐  │
│  │            Allow once                  │  │  ← primary (white on dark), 52pt
│  └────────────────────────────────────────┘  │
│  ┌──────────────────┐ ┌───────────────────┐  │
│  │ Always in repo   │ │ Deny              │  │  ← secondary / destructive-outline
│  └──────────────────┘ └───────────────────┘  │
│  Deny with a message…                        │  ← text disclosure expands inline field
│                                              │
│  ⏱ Auto-continues in 2:00 (if agent set it)  │  ← optional countdown ring
└──────────────────────────────────────────────┘
```

- **Variants by kind:**
  - `command`: CodeBlock with the exact command (wrap, never truncate), cwd/repo, risk chips
    (`runs command`, `network` if detected, `destructive` if heuristics match `rm -rf`, `sudo`,
    `curl | sh`, `git push --force`, writes outside repo).
  - `fileChange`: list of paths with +/− counts; tap a file → inline diff preview; primary button
    "Allow edits".
  - `permissions`: human-readable delta rows ("Write to `~/Documents/Code/crypt/**`", "Network:
    allowed") with Allow/Deny.
  - `question/confirm`: agent's title + message; options as stacked buttons (select), or Allow/Deny
    (confirm), or text field (input), or multi-line editor.
- **Face ID gate:** if user enables "Require Face ID for destructive approvals" (default on),
  `runs command` with destructive heuristic or `Always in repo` triggers LocalAuthentication prompt.
- **Timeout:** if the underlying request has a timeout, show countdown; on expiry show "Expired —
  agent continued with default" toast.
- **Motion:** sheet slides up with spring; on resolve, sheet shrinks away 240 ms; card in timeline
  morphs to a resolved row ("Allowed · bun run migrate · 12:04") with a ✓.
- **A11y:** focus lands on the title; buttons labelled "Allow once, runs command bun run migrate in
  crypt"; reorder so destructive comes last.

### 5.4 New session sheet

```
┌──────────────────────────────────────────────┐
│  New session                          Cancel │
│                                              │
│  AGENT                                       │
│  ┌────────┐  ┌────────┐  ┌────────┐          │
│  │   π    │  │   C    │  │   ✦    │          │  ← 3 large tiles, selected gets accent ring
│  │  pi    │  │ Codex  │  │ Claude │          │
│  └────────┘  └────────┘  └────────┘          │
│                                              │
│  REPO                                        │
│  ┌────────────────────────────────────────┐  │
│  │ crypt              main · 2 sessions ▸ │  │
│  └────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────┐  │
│  │ nexus-hub          dev  · 0 sessions ▸ │  │
│  └────────────────────────────────────────┘  │
│                                              │
│  MODEL & THINKING                            │
│  ┌────────────────────────────────────────┐  │
│  │ Claude Fable 5 · high              ▸   │  │  ← opens ModelPicker (agent-specific)
│  └────────────────────────────────────────┘  │
│                                              │
│  ┌────────────────────────────────────────┐  │
│  │ What should it do?                     │  │  ← multiline input, grows to 6 lines
│  │                                        │  │
│  └────────────────────────────────────────┘  │
│  [🎙 Hold to dictate]        [ Start → ]     │  ← primary bottom-right
└──────────────────────────────────────────────┘
```

- Default agent = last used; default repo = last used (prefilled from recents).
- Starting sends `POST /sessions` → daemon creates/attaches session → navigates to Session with
  optimistic shell (skeleton + title from prompt).
- Model picker shows only what that agent exposes (pi: `get_available_models`; Codex: `model/list`;
  Claude: configured models list) plus "Agent default".
- If prompt is empty, "Start" starts an idle session (opens composer on Session screen).

### 5.5 Projects / repos (secondary tab)

List of repos (git working dirs) on the Mac with: name, path (secondary), current branch (if cheap),
active session count chips per agent, last activity. Tap repo → filtered sessions. Search at top.
Sources for the list: daemon config (`~/.cockpit/config.json` `repos`), plus recent cwds seen in
pi/Codex/Claude sessions, plus `GET /repos` scanning a configured root (default
`~/Documents/Code`). **Read-only in v1** (no creating repos from phone).

### 5.6 Settings

Sections:

- **Connection** — paired Mac name, address (tailnet), status dot, ping latency, "Reconnect",
  "Forget this Mac".
- **Pairing** — "Pair another device" (shows QR on Mac via `cockpitd pair`), "Revoke other devices".
- **Notifications** — Needs you (on), Done (on), Errors (on), Quiet hours, per-agent mute (pi,
  Codex, Claude).
- **Security** — Face ID app lock (on), Face ID for destructive approvals (on), Auto-lock after 1
  min / 5 min / immediately, Audit log (view last 50 approvals; details read-only).
- **Agents** — rows for pi / Codex / Claude: version, path, auth status (from adapters), "Test
  connection".
- **Appearance** — Theme: System / Dark / Light; Text size preview; Haptics on/off; Reduce motion
  (follows system by default).
- **About** — version, daemon version, docs link, "Copy diagnostics".

### 5.7 Pairing flow

**Mac side (terminal):** `cockpitd pair` prints a QR (ASCII blocks or terminal image) + a
`cockpit://pair?...` URL + 6-digit fallback code; QR is valid 5 minutes, one use.

**Phone side:** Settings → "Pair a Mac" or first-run onboarding → scanner (or paste URL / enter
code). On success: short success haptic + transition to Inbox with skeleton then data. App stores
device token in SecureStore; the daemon stores a hashed token + device name ("My iPhone"),
created date, last seen. Pairing can be revoked from phone or Mac (`cockpitd devices revoke`).

### 5.8 Lockscreen push & deep linking

Push payload (Expo): title/body + `data: { sessionId, kind: "needsYou" | "done" | "error" }`.
Lockscreen actions (via notification category, where feasible): *Allow once* for safe known
commands is **not** offered in v1 (must open the approval sheet — safety first); a "View" action
opens the session. Tapping push → deep link `cockpit://session/<id>` → app opens session and, if
there is a pending approval, presents the sheet automatically (if unlocked).

### 5.9 Empty / error / edge states catalogue

| State | Where | Design |
|---|---|---|
| Daemon unreachable | Global banner | Amber strip: "Mac offline — retrying in 2 s", spinner-less pulsing dot |
| Not paired | First run | Onboarding card with mark, "Pair your Mac", button opens scanner |
| All agents idle | Inbox | EmptyState: "Nothing needs you." + small mark animation |
| Agent binary missing | Settings → Agents row | Error chip + path hint ("`codex` not found in PATH") |
| Agent auth expired | Session/Inbox banner | Card "Codex needs you to log in on the Mac" + copy command |
| Approval expired | Session | Resolved row "Expired · agent continued" |
| Session deleted on Mac | Session open | Card "This session is no longer available" + Back to inbox |
| Transcript too large | Timeline | Virtualized; older messages load on pull-up with "Load earlier" |
| No network / airplane | Global | Top inset banner; cached data visible; actions disabled with reason |
| Context compacted | Timeline system notice | "pi compacted the conversation (saved 118k tokens)" |
| Retries happening | Timeline caption | "Retrying in 2 s · attempt 2/3" with subtle countdown |

---

## 6. Information architecture, navigation & state machines

### 6.1 Navigation map

```
Launch
 ├─ (not paired) Onboarding ──▶ Pairing scanner ──▶ Inbox
 ├─ (locked) Face ID gate ──▶ Inbox
 └─ Inbox  [tab: Inbox | Projects | Settings]
      ├─ tap NeedsYouCard ──▶ Approval sheet (modal, detents: large)
      ├─ tap SessionRow ──▶ Session (push, shared element)
      │      ├─ ⋯ menu ──▶ Rename / Model & thinking / Fork / Copy id / Help
      │      ├─ tap ToolCard ──▶ inline expand (or bottom sheet for full output)
      │      ├─ tap DiffCard ──▶ Diff sheet (full-screen, file list + hunks)
      │      ├─ tap image ──▶ Fullscreen viewer
      │      └─ pending approval ──▶ Approval sheet (auto)
      ├─ tap ⊕ ──▶ New Session sheet
      │      ├─ Agent tile (3 choices)
      │      ├─ Repo row ──▶ Repo picker sheet
      │      └─ Model row ──▶ Model picker sheet
      ├─ Projects tab ──▶ Repo detail (filtered sessions) ──▶ Session
      └─ Settings tab ──▶ Connection / Pairing / Notifications / Security / Agents / Appearance / About
```

Deep links:

| Link | Behaviour |
|---|---|
| `cockpit://pair?host=<ip:port>&token=<t>&fp=<sha256>` | Pair device (5 min TTL, single use) |
| `cockpit://session/<sessionId>` | Open session (after unlock); if approval pending and unlocked → present sheet |
| `cockpit://approval/<approvalId>` | Open session + approval sheet |
| `cockpit://inbox` | Home |

Push notification `data` carries `sessionId`, `kind`; the app routes through the same handler as deep links.

### 6.2 Session status state machine (unified)

```
                  ┌──────────┐
   create/attach  │  idle    │◀──────────────┐
  ──────────────▶ │          │               │
                  └────┬─────┘               │
                       │ user prompt         │ turn settles (agent_settled / turn.completed / result)
                       ▼                     │
                  ┌──────────┐      done     │
                  │ running  │───────────────┤
                  │          │               │
                  └────┬─────┘               │
        approval/question arrives            │
                       ▼                     │
                  ┌──────────────┐           │
                  │ needs_you    │───────────┘
                  │ (blocking)   │  resolved (allow/deny/timeout)
                  └──────┬───────┘
                         │ error / abort
                         ▼
                  ┌──────────┐
                  │  error   │── user retries ──▶ running
                  └──────────┘

 Special:  connecting ──▶ idle | error
           closed (session ended/removed) → terminal
```

**Derivation rule:** the daemon computes `status` from adapter primitives (below), and the phone
renders it verbatim. The phone never infers `running` vs `idle` from text.

| Agent | running | needs_you | idle | error |
|---|---|---|---|---|
| pi | after `prompt` disposition `started`/`queued` until `agent_settled` | pending `extension_ui_request` dialog (or pending approval if extension maps it) | before prompt, after `agent_settled(aborted=false)` | `auto_retry_end.success=false`, `extension_error` (non-fatal → notice), process exit |
| Codex | `turn/started` … `turn/completed` | pending server request (`item/*/requestApproval`, `item/tool/requestUserInput`, `applyPatchApproval`, `execCommandApproval`, `mcpServer/elicitation/request`) | `thread/status/changed` idle / `turn/completed` | `error` notification / `turn/completed` failed |
| Claude | after prompt accepted until `result`/`error` | pending permission prompt / tool request | no active turn | `result` is_error / process exit |

### 6.3 Approval lifecycle state machine

```
  created ──▶ pending ──▶ answered (allow_once | allow_always | deny | deny_with_message)
     │            │
     │            ├──▶ expired (timeout by agent or daemon policy)
     │            └──▶ cancelled (turn aborted / agent exited / session closed)
     └──▶ superseded (should not happen; guarded)
```

Rules:

- The daemon MUST keep an approval record until the adapter confirms it was accepted (or the
  agent's request was withdrawn via `serverRequest/resolved` on Codex; pi's dialog receives a
  response; Claude's callback resolves).
- **Exactly-once answer delivery.** Pressing a button sends `POST /approvals/:id/resolve` with an
  idempotency key; the daemon dedupes; the phone disables the button immediately with optimistic
  state and reconciles from the event stream.
- **Timeout policy:** if the agent provides a timeout, display it; the daemon never answers on the
  user's behalf except to `cancel`/`false` when the session dies (pi: `cancelled:true`; Codex:
  respond denied; Claude: deny), so agents never hang forever.
- **Offline policy:** if the phone is disconnected for > 60 s and the approval is a low-risk
  `confirm` with a safe default (none in v1), keep pending. Otherwise push again after 90 s once.

### 6.4 Inbox ordering rules

1. `needs_you` sessions first, sorted by earliest pending approval time (oldest first).
2. `running`, sorted by most recent event (newest activity first).
3. `idle` / `done` / `error`, sorted by last activity descending.
4. Hidden/muted sessions excluded from the top sections but visible under their repo.

### 6.5 Event ordering & consistency

- Every event has a monotonically increasing `seq` **per daemon** (global) and carries
  `sessionId`. The phone stores `lastSeq`.
- On reconnect the phone sends `{type:"resume", lastSeq}`; daemon replays events with
  `seq > lastSeq` from a ring buffer (last 5,000 events in memory) and falls back to `GET
  /sessions/:id/transcript?afterSeq=` from sqlite.
- The app dedupes by `(sessionId, seq)`. Optimistic local events (e.g., user message) are appended
  immediately with negative temporary seq and replaced when the daemon echoes the authoritative
  event (`clientMsgId` correlation).

---

## 7. Unified domain model

### 7.1 TypeScript types (source of truth in `packages/protocol/src/types.ts`)

```ts
// ─────────────────────────────────────────────────────────────────────────────
// Cockpit unified protocol types (v1)
// Shared by daemon (Bun) and app (Expo). No runtime deps; pure types + zod-free
// (daemon validates inbound JSON with manual guards in v1).
// ─────────────────────────────────────────────────────────────────────────────

export type AgentKind = "pi" | "codex" | "claude";

export type SessionStatus =
  | "connecting"     // adapter is spawning/attaching
  | "idle"           // ready, no active turn
  | "running"        // turn in progress
  | "needs_you"      // blocked on an approval/question
  | "error"          // last turn/process failed
  | "closed";        // session removed or agent process gone

export type TurnStatus = "running" | "completed" | "failed" | "aborted";

export interface Repo {
  id: string;            // stable hash of normalized path
  name: string;          // basename, e.g. "crypt"
  path: string;          // absolute path on Mac, e.g. /Users/you/Documents/Code/crypt
  branch?: string;
}

export interface Session {
  id: string;                  // cockpit session id (stable across reconnects)
  agent: AgentKind;
  nativeId: string;            // pi session id / codex thread id / claude session id
  title: string;               // session name or derived from first prompt
  repo?: Repo;
  cwd: string;
  status: SessionStatus;
  unread: boolean;             // has activity since last opened (phone-side, daemon may echo)
  createdAt: number;           // epoch ms
  updatedAt: number;
  model?: string;              // display id, e.g. "claude-fable-5"
  modelDisplay?: string;       // "Claude Fable 5"
  thinking?: string;           // pi thinking level / codex effort / claude effort
  contextPct?: number;         // 0..100 (if agent reports it)
  contextTokens?: number;      // current context usage (if known)
  costUsd?: number;            // cumulative for session (if known)
  pendingApprovalId?: string;
  lastLine?: string;           // one-line status for inbox ("Editing src/auth.ts…")
  error?: string;              // last error summary
}

export interface Approval {
  id: string;
  sessionId: string;
  agent: AgentKind;
  createdAt: number;
  kind: "command" | "file_change" | "permissions" | "confirm" | "select" | "input" | "editor" | "question";
  title: string;               // "Run migrations?"
  message?: string;            // agent's message/reason
  // command
  command?: string;
  cwd?: string;
  // file changes
  files?: Array<{ path: string; additions?: number; deletions?: number; diff?: string }>;
  // permissions
  permissions?: Array<{ resource: string; access: "read" | "write" | "network" | "execute" | "deny"; detail?: string }>;
  // select / input / editor
  options?: string[];
  placeholder?: string;
  prefill?: string;
  // safety metadata
  risk: Array<"runs_command" | "writes_files" | "network" | "destructive" | "outside_repo">;
  destructive?: boolean;
  timeoutMs?: number;          // agent-enforced timeout, if any
  allowAlways?: boolean;       // whether agent supports "always in this repo"
  status: "pending" | "resolved" | "expired" | "cancelled";
  resolution?: ApprovalResolution;
}

export interface ApprovalResolution {
  decision: "allow_once" | "allow_always" | "deny" | "deny_with_message" | "cancel" | "expired";
  message?: string;            // for deny_with_message / input/select/editor answers
  value?: string;
  confirmed?: boolean;
  by: "phone" | "daemon" | "timeout";
  at: number;
}

// ── Timeline items (what the session screen renders) ────────────────────────

export type ItemKind =
  | "user_message"
  | "assistant_text"
  | "thinking"
  | "tool_call"
  | "diff"
  | "image"
  | "notice"       // compaction, retry, model change, aborted, system info
  | "error"
  | "approval"     // resolved approval record in timeline
  | "turn_summary"; // completed/failed/aborted footer

export interface TimelineItem {
  id: string;                  // stable per item
  sessionId: string;
  seq: number;                 // daemon seq of creation/first delta
  kind: ItemKind;
  createdAt: number;
  status?: "streaming" | "done" | "error";
  // user/assistant text (delta-accumulated server-side)
  text?: string;
  // thinking
  durationMs?: number;
  // tool_call
  tool?: {
    callId: string;
    name: string;             // normalized: edit | read | bash | search | test | web | mcp | plan | other
    rawName?: string;         // e.g. "apply_patch", "Bash", "mcp__foo"
    title: string;            // "Edited 2 files" / "Ran bun test"
    subtitle?: string;        // command line, file path, server name
    argsPreview?: string;     // truncated serialized args for detail sheet
    resultPreview?: string;   // truncated output
    output?: string;          // full output (capped at 64 KB; older rows can be fetched)
    truncated?: boolean;
    isError?: boolean;
  };
  // diff
  diff?: {
    files: Array<{ path: string; additions: number; deletions: number; hunks?: DiffHunk[] }>;
    additions?: number;
    deletions?: number;
  };
  // image
  image?: { mime: string; dataBase64?: string; localPath?: string; width?: number; height?: number };
  // notice/error/approval
  notice?: { code: string; text: string; severity: "info" | "warn" | "error" };
  approvalId?: string;
  turnId?: string;
}

export interface DiffHunk {
  oldStart: number; oldLines: number; newStart: number; newLines: number;
  lines: Array<{ type: "ctx" | "add" | "del"; text: string }>;
}

// ── Events streamed over WS (server → app) ───────────────────────────────────

export type DaemonEvent =
  | { seq: number; type: "session_upsert"; session: Session }
  | { seq: number; type: "session_status"; sessionId: string; status: SessionStatus; lastLine?: string; error?: string }
  | { seq: number; type: "session_patch"; sessionId: string; patch: Partial<Session> }
  | { seq: number; type: "item_start"; item: TimelineItem }
  | { seq: number; type: "item_delta"; sessionId: string; itemId: string; delta: string; channel: "text" | "thinking" }
  | { seq: number; type: "item_update"; sessionId: string; itemId: string; patch: Partial<TimelineItem> }
  | { seq: number; type: "item_end"; sessionId: string; itemId: string; item: TimelineItem }
  | { seq: number; type: "approval_request"; approval: Approval }
  | { seq: number; type: "approval_resolved"; approvalId: string; sessionId: string; resolution: ApprovalResolution }
  | { seq: number; type: "session_removed"; sessionId: string }
  | { seq: number; type: "daemon_status"; connected: boolean; agents: Record<AgentKind, AgentHealth> }
  | { seq: number; type: "heartbeat"; at: number };

export interface AgentHealth {
  available: boolean;
  version?: string;
  path?: string;
  authed?: boolean | "unknown";
  detail?: string;
}

// ── Phone → daemon REST/WS commands ─────────────────────────────────────────

export interface CreateSessionInput {
  agent: AgentKind;
  cwd: string;
  title?: string;
  prompt?: string;
  images?: Array<{ mime: string; base64: string }>;
  model?: string;
  thinking?: string;
  mode?: "new" | "resume";
  nativeId?: string;           // when resuming an existing native session
}

export interface SendMessageInput {
  sessionId: string;
  clientMsgId: string;
  text: string;
  images?: Array<{ mime: string; base64: string }>;
  disposition: "auto" | "steer" | "follow_up";  // auto = prompt if idle, steer if running
}
```

### 7.2 Field-level normalization rules

| Unified field | pi source | Codex source | Claude source |
|---|---|---|---|
| `Session.nativeId` | pi session id (session file header / `get_state`) | `threadId` (`thread/start` / `thread/list` / `thread/resume`) | Claude session id (`--session-id`/`--resume`, `claude agents --json`) |
| `Session.title` | `session_info_changed.name` or first prompt | `thread/name/updated` / `thread/start` name / first prompt | first prompt (or session summary metadata if available) |
| `Session.model` | `get_state.model.id` + `get_available_models` map | `model/list` + thread model | chosen `--model` / result metadata `[UNVERIFIED]` |
| `Session.thinking` | `get_state.thinkingLevel`; `thinking_level_changed` | reasoning effort (thread config) `[UNVERIFIED]` | effort from CLI option `[UNVERIFIED]` |
| `Session.contextPct` | `get_session_stats` (tokens/context window) | `thread/tokenUsage/updated` | usage in result metadata `[UNVERIFIED]` |
| `Session.costUsd` | `get_session_stats` | `thread/tokenUsage/updated` (if costs present) | result metadata `[UNVERIFIED]` |
| `Session.lastLine` | last `tool_execution_*` summary | last `item/*` summary | last tool/assistant summary |
| `Approval.kind=command` | extension `confirm` with shell tool, or pi permission extension `[UNVERIFIED]` | `item/commandExecution/requestApproval` / `execCommandApproval` | permission prompt (stream-json control or SDK `canUseTool`) |
| `Approval.kind=file_change` | extension `confirm`/`select`, or edit tool request `[UNVERIFIED]`; pi auto-applies edits under its own tool permissions | `item/fileChange/requestApproval` / `applyPatchApproval` | `canUseTool` for Edit/Write tools |
| `Approval.kind=permissions` | n/a | `item/permissions/requestApproval` | n/a |
| `Approval.kind=select/input/editor/confirm` | `extension_ui_request` methods verbatim | `item/tool/requestUserInput` / `mcpServer/elicitation/request` | `AskUserQuestion`-style tool calls / SDK input requests `[UNVERIFIED]` |

### 7.3 Tool-name normalization table

| Canonical `tool.name` | pi tool names | Codex item types/tools | Claude tool names |
|---|---|---|---|
| `edit` | `edit`, `write`, `apply_patch`, `str_replace` | `fileChange`, `apply_patch` | `Edit`, `Write`, `MultiEdit`, `NotebookEdit` |
| `read` | `read`, `read_file` | `fs/readFile` item? (read item type) | `Read` |
| `bash` | `bash`, `shell`, `terminal` | `commandExecution`, `execCommand` | `Bash`, `BashOutput`, `KillShell` |
| `search` | `grep`, `find`, `search` | `fuzzyFileSearch` result? `[UNVERIFIED]` | `Grep`, `Glob` |
| `test` | bash tool whose command matches `test`/`pytest`/`cargo test`/… (heuristic on `argsPreview`) | same heuristics on commandExecution | same heuristics on Bash |
| `web` | `web_search`, `fetch`, MCP web tools | `webSearch` item | `WebFetch`, `WebSearch` |
| `mcp` | `mcp__*` | `mcpToolCall` | `mcp__*` |
| `plan` | plan-mode extension entries | `plan` item / `turn/plan/updated` | TodoWrite / plan mode |
| `other` | anything else | anything else | anything else |

The daemon performs this normalization; the phone only ever sees canonical values plus `rawName`
for the detail sheet.

### 7.4 Session ownership & concurrency rules

1. **One live owner per native session.** The daemon is the owner while a session is attached.
   Starting the same native session from the laptop TUI while attached on the phone is undefined
   behaviour in all three tools — Cockpit MUST prevent it by surfacing a warning on the laptop
   when the phone owns a session (documented workflow: close phone session or use "Fork" first;
   in practice, the user simply avoids opening the same session in two places).
2. **The phone may open the same session from two devices** (future): read/write events are
   broadcast to all paired devices; approvals are first-answer-wins (daemon resolves once).
3. **Resume flow:** when the user wants the laptop, `GET /sessions/:id/handoff` returns the exact
   CLI command to run on the Mac (e.g., `pi --session <id>`, `codex resume <threadId>`,
   `claude --resume <sessionId>`), and the daemon detaches (kills its child process for that
   session) after the phone says "Hand off". The desktop TUI attaches cleanly.
4. **Detach vs kill:** `POST /sessions/:id/detach` stops the daemon's child process (pi/claude
   subprocess) without deleting the transcript. On next attach, the adapter resumes by native id.
   For Codex, the daemon uses `thread/resume`.
5. **Session identity in Cockpit** is its own `Session.id` mapped 1:1 to `nativeId` inside a
   `sessions` table. Native id changes on fork are handled by creating a new Cockpit session.

---

## 8. System architecture

### 8.1 High-level diagram

```
                     ┌──────────────────────────────────────────────────────┐
                     │                    MacBook (always on)                │
                     │                                                      │
   ┌───────────┐     │   ┌──────────────┐    WebSocket (JSON, seq)           │
   │   iPhone  │◀────┼───│ cockpitd     │◀──────────────┐                    │
   │  Cockpit  │     │   │ (Bun/TS)     │               │                    │
   │  app      │     │   │              │               │                    │
   └─────┬─────┘     │   │  ┌─────────┐ │   ┌───────────┴──────────┐         │
         │           │   │  │ HTTP/WS │ │   │ Adapters             │         │
         │           │   │  │ server  │ │   │  pi.ts    ──▶ pi --mode rpc ──▶│
         │           │   │  └────┬────┘ │   │  codex.ts ──▶ codex app-server │
         │           │   │       │      │   │  claude.ts──▶ claude -p / SDK  │
         │           │   │  ┌────▼────┐ │   └───────────────────────────────┘
         │           │   │  │  Store  │ │             │ stdout JSONL / JSON-RPC
         │           │   │  │ sqlite  │ │             ▼
         │           │   │  └─────────┘ │      ┌─────────────┐
         │           │   │  push sender │─────▶│ Expo Push   │──▶ APNs/FCM ──▶ phone
         │           │   │  auth/pair   │      └─────────────┘
         │           │   └──────────────┘
         │           │        ▲ binds 127.0.0.1 + tailnet/zerotier IP only
         │           └────────┼──────────────────────────────────────────────┘
         │                    │
         └── Tailscale / ZeroTier private overlay (encrypted L3) ──┘
```

### 8.2 Components

| Component | Runs on | Responsibility | Tech |
|---|---|---|---|
| **Cockpit app** | iPhone/Android | UI/UX, timeline rendering, approvals, push handling, voice, local cache | Expo 58 / React Native 0.89 / TypeScript |
| **cockpitd** | Mac | process supervision, adapters, unified event bus, WS/REST, SSE? no, push, sqlite, pairing/auth | Bun 1.3 + TypeScript |
| **Adapter: pi** | inside cockpitd | spawn/monitor `pi --mode rpc` children, JSONL framing, command/event mapping, extension UI | Bun child_process |
| **Adapter: codex** | inside cockpitd | spawn `codex app-server` (stdio) or connect to daemon socket; JSON-RPC; map 110/10/88 methods | Bun + generated TS types from schema |
| **Adapter: claude** | inside cockpitd | spawn `claude -p --input-format stream-json --output-format stream-json` per session (or Agent SDK helper) | Bun child_process or Node SDK |
| **Store** | Mac | sessions, items, approvals, devices, audit, kv | `bun:sqlite` (WAL) |
| **Push** | Mac → Expo Push API | notification fan-out; coalescing; quiet hours | HTTPS POST to `exp.host` |
| **Overlay network** | Mac + phone | private reachability | Tailscale (recommended) or ZeroTier |
| **launchd agent** | Mac | keep cockpitd alive at login | plist in `~/Library/LaunchAgents` |

### 8.3 Process model

- **One daemon process** (`cockpitd`) per Mac user. Single Bun process, single-threaded event loop
  with async I/O; no worker threads in v1 (crypto-free; JSON and child_process are async).
- **One child process per attached session** for pi (persistent, long-lived, one session per
  process — pi RPC is one session per process) and Claude. For Codex, **one** `codex app-server`
  child can host multiple threads; the daemon multiplexes by `threadId`.
- **Idle eviction:** sessions idle > 6 h may be detached (child killed, transcript kept) to bound
  memory; reattached on next interaction. Configurable (`idleDetachMinutes: 360`).
- **Crash isolation:** adapter child crash must not crash the daemon (handle exit codes, mark
  session `error`, allow reattach). Daemon crash: launchd restarts; state is in sqlite; children
  are killed via `process.kill` on orphan detection or parent-death signal (macOS: no
  `PR_SET_PDEATHSIG`; use a startup sweep that kills recorded child pids not owned by a live
  daemon; record `daemon.pid` + children pids).

### 8.4 Ports, binding, discovery

- Default port: **4318** (configurable). Bind addresses: `127.0.0.1` and the detected overlay IP
  (Tailscale `100.x.y.z` or ZeroTier `10.x`). NEVER `0.0.0.0` unless config explicitly allows
  (dev only, with an amber warning in logs + app).
- mDNS/Bonjour discovery is **out of scope** for v1 (QR carries the address). The pairing QR shows
  all candidate overlay addresses (tailnet IPv4) so the phone picks a reachable one.
- TLS: transport is already encrypted by the overlay network (WireGuard-based for Tailscale,
  ZeroTier's own for ZeroTier). Overlay-only binding + token auth is acceptable for v1. Optional
  TLS with self-signed cert pinned by QR `fp` is Phase 7 hardening (defense in depth for untrusted
  LANs if overlay misconfigured).
- Health endpoint: `GET /health` (no auth) returns `{ok:true, version, time}` on loopback only?

### 8.5 Data flow: prompt → stream → approval → done

1. Phone `POST /sessions/:id/messages` (REST, idempotency `clientMsgId`).
2. Daemon maps to adapter command:
   - pi: write `{"type":"prompt","message":...}` (or `steer`/`follow_up` if running) to child stdin.
   - codex: `turn/start` (or `turn/steer`) on the thread.
   - claude: write stream-json user message to child stdin (or SDK `prompt()`).
3. Adapter emits normalized events → daemon event bus → assigns `seq`, persists, broadcasts to WS
   clients, evaluates notification rules.
4. Adapter encounters an approval/question → daemon creates `Approval`, emits `approval_request`,
   triggers push (if phone not connected/foreground or if preferences say always-push) →
   phone shows sheet → `POST /approvals/:id/resolve` → daemon calls adapter response →
   emits `approval_resolved` + status back to `running`.
5. Turn ends → adapter emits settle → daemon updates status → pushes "done" (coalesced).

### 8.6 Failure domains

| Failure | Detection | Behaviour |
|---|---|---|
| Phone loses network | WS close/ping timeout (15 s) | Reconnect loop w/ backoff (0.5→8 s); on resume send `lastSeq`; show top banner |
| Mac sleeps | no pings; daemon timers pause | On wake: reconnect; missed events replayed from sqlite; agents keep running (caffeinate prevents most sleep) |
| Adapter child exits unexpectedly | `exit`/`close` handler | Session → `error`; transcript preserved; "Reattach" action |
| Agent binary missing | spawn ENOENT | Agent health unavailable; New Session blocks with clear error |
| Agent auth expired | adapter error text / codex `account/read` / pi auth check / claude error | Surface "Agent needs login on the Mac" card with copyable command |
| sqlite busy/locked | write error | Retry with backoff; WAL mode; single writer (daemon) |
| Push API fails | HTTP error | Log, retry 2× with backoff; phone still gets WS if foregrounded |
| Daemon crashes | launchd restarts | On start: sweep orphan children, mark in-flight turns as `interrupted`, rebuild state from sqlite + reattach where possible |
| Disk full | write errors | Refuse new sessions; prune old item outputs > 30 days (configurable) |

---

## 9. Daemon specification

### 9.1 Directory layout on the Mac

```
~/.cockpit/
  config.json                # daemon config (see Appendix H)
  state.db                   # sqlite (WAL): sessions, items, approvals, devices, audit, kv
  logs/
    cockpitd.log             # rotating JSON lines (stdout redirected by launchd)
  attachments/               # images uploaded from phone or saved from sessions
  children.json              # pid ledger {pid, sessionId, agent, startedAt} for orphan sweep
  cockpitd.lock              # single-instance lock (flock)
```

Source repo layout (`~/Documents/Code/cockpit/`):

```
cockpit/
  package.json                 # bun workspaces
  bun.lockb
  README.md
  docs/
    COCKPIT_PLAN.md            # this document (copied in when drafted)
    PROTOCOL.md                # generated from packages/protocol
    DESIGN.md                  # design tokens + component notes
  packages/
    protocol/                  # shared TS types + event constructors + guards
      package.json
      src/types.ts
      src/ids.ts               # makeId(), seq helpers
      src/guards.ts            # isDaemonEvent(), isApproval(), ...
    daemon/
      package.json
      src/main.ts              # boot: config, store, server, adapters, push, launchd self-heal
      src/config.ts
      src/store.ts             # sqlite wrappers + migrations
      src/events.ts            # event bus, seq allocator, ring buffer, persistence
      src/server.ts            # Bun.serve HTTP + WS upgrade, auth middleware
      src/pairing.ts           # QR payload, one-time tokens, device tokens
      src/push.ts              # expo push sender, coalescing, quiet hours
      src/notifications.ts     # rules: needs_you / done / error
      src/health.ts
      src/audit.ts
      src/adapters/types.ts    # AgentAdapter interface
      src/adapters/registry.ts
      src/adapters/pi.ts
      src/adapters/pi-map.ts   # pure mapping functions (unit-testable)
      src/adapters/codex.ts
      src/adapters/codex-rpc.ts
      src/adapters/codex-map.ts
      src/adapters/claude.ts
      src/adapters/claude-map.ts
      src/util/jsonl.ts        # strict LF JSONL reader/writer (pi requirement)
      src/util/diff.ts         # unified diff parser for diff cards
      src/util/redact.ts
      src/util/ring.ts
      test/
        pi-map.test.ts
        codex-map.test.ts
        claude-map.test.ts
        events.test.ts
        approvals.test.ts
        pairing.test.ts
        fixtures/
          pi/*.jsonl
          codex/*.jsonl
          claude/*.jsonl
      scripts/
        gen-codex-types.ts     # runs `codex app-server generate-ts` → packages/daemon/src/adapters/codex-gen/
        capture-spike.ts       # phase-0 capture scripts
        pair-qr.ts             # render QR in terminal
  apps/
    mobile/
      package.json
      app.json                 # expo config (name Cockpit, scheme cockpit)
      app/
        _layout.tsx            # root stack, providers, biometric gate
        index.tsx              # Inbox
        session/[id].tsx       # Session timeline
        repo/[id].tsx          # Repo detail
        settings/index.tsx
        settings/connection.tsx
        settings/notifications.tsx
        settings/security.tsx
        settings/agents.tsx
        settings/appearance.tsx
        settings/about.tsx
        onboarding.tsx
        pair.tsx               # QR scanner / manual code
      src/
        theme/tokens.ts        # generated from design tokens JSON
        theme/ThemeProvider.tsx
        components/            # AgentBadge, StatusChip, SessionRow, NeedsYouCard, ApprovalSheet,
                               # CodeBlock, DiffCard, ToolCard, MessageBubble, ThinkingDisclosure,
                               # Composer, VoiceOverlay, EmptyState, Skeleton, SegmentedControl,
                               # ModelPicker, RepoPicker, Toast, Banner, QRPairScanner, SessionHeader
        state/store.ts         # zustand: connection, inbox, sessions (normalized), approvals, settings
        state/ws.ts            # WS client w/ reconnect, resume(lastSeq), dedupe
        state/api.ts           # typed fetch wrappers
        state/notifications.ts # expo-notifications setup, token registration, handler
        state/voice.ts         # recording + transcription pipeline
        util/haptics.ts
        util/format.ts         # time, tokens, cost, files
        util/diff.ts
  scripts/
    dev.sh                     # start daemon + expo concurrently
    capture-all.sh
```

### 9.2 Daemon configuration (`~/.cockpit/config.json`)

```json
{
  "version": 1,
  "bind": { "port": 4318, "hosts": ["127.0.0.1", "auto:overlay"] },
  "pairing": { "ttlSeconds": 300, "requireLocalConfirm": true },
  "repos": { "roots": ["~/Documents/Code"], "pinned": [] },
  "agents": {
    "pi":     { "binary": "pi",     "defaultThinking": "high",  "extraArgs": [] },
    "codex":  { "binary": "codex",  "home": "~/.codex",         "extraArgs": [] },
    "claude": { "binary": "claude", "extraArgs": [], "adapter": "stream-json" }
  },
  "idleDetachMinutes": 360,
  "limits": { "maxAttachedSessions": 8, "maxOutputBytes": 65536, "ringEvents": 5000 },
  "push": { "provider": "expo", "quietHours": null, "perAgentMute": [] },
  "security": { "biometricForDestructive": true, "allowPlainHttp": false },
  "log": { "level": "info", "redact": true }
}
```

Config is read at boot and on `SIGHUP`; the app's Settings shows a read-only view via
`GET /config/sanitized`.

### 9.3 REST API (all under `/v1`, auth required except `/health` and `/pair/exchange`)

| Method | Path | Body | Returns | Notes |
|---|---|---|---|---|
| GET | `/health` | — | `{ok, version, time}` | Loopback + overlay only; no secrets |
| POST | `/v1/pair/exchange` | `{code, deviceName, pushToken?}` | `{deviceToken, daemon:{name,version}, hosts:[...]}` | One-time pairing code, TTL 5 min |
| GET | `/v1/me` | — | `{device:{id,name,createdAt}, daemon}` | Validates token |
| GET | `/v1/sessions` | ?repo=&agent= | `{sessions: Session[]}` | Sorted per inbox rules |
| POST | `/v1/sessions` | `CreateSessionInput` | `{session: Session}` | Creates + attaches; returns quickly; events follow |
| GET | `/v1/sessions/:id` | — | `{session, items: TimelineItem[]}` | Full transcript (paged; ?limit&before) |
| GET | `/v1/sessions/:id/items` | ?afterSeq=&beforeSeq=&limit= | `{items}` | For scrollback / replay |
| POST | `/v1/sessions/:id/messages` | `SendMessageInput` | `{accepted:true, disposition}` | Idempotent by `clientMsgId` |
| POST | `/v1/sessions/:id/abort` | `{}` | `{ok}` | pi `abort` / codex `turn/interrupt` / claude interrupt |
| POST | `/v1/sessions/:id/rename` | `{title}` | `{ok}` | pi `set_session_name` / codex `thread/name/set` |
| POST | `/v1/sessions/:id/model` | `{model?, thinking?}` | `{ok}` | Best effort; agent-dependent |
| POST | `/v1/sessions/:id/fork` | `{}` | `{session}` | pi `fork`/`clone`; codex `thread/fork`; claude unsupported → 501 |
| POST | `/v1/sessions/:id/detach` | `{}` | `{ok}` | Kill child, keep transcript |
| POST | `/v1/sessions/:id/reattach` | `{}` | `{session}` | Resume by native id |
| GET | `/v1/sessions/:id/handoff` | — | `{command}` | CLI command to continue on laptop |
| POST | `/v1/sessions/:id/read` | `{}` | `{ok}` | Clears unread flag |
| GET | `/v1/approvals` | — | `{approvals: Approval[]}` | All pending |
| POST | `/v1/approvals/:id/resolve` | `ApprovalResolution` | `{ok}` | Idempotent (`Idempotency-Key` header) |
| GET | `/v1/repos` | — | `{repos: Repo[]}` | Scanned + pinned |
| GET | `/v1/models` | ?agent= | `{models:[...]}` | pi `get_available_models`; codex `model/list`; claude static+config |
| GET | `/v1/agents/health` | — | `{pi,codex,claude: AgentHealth}` | |
| POST | `/v1/agents/:agent/check` | `{}` | `AgentHealth` | Runs lightweight version/auth check |
| GET | `/v1/devices` | — | `{devices}` | Paired devices (no token hashes) |
| DELETE | `/v1/devices/:id` | — | `{ok}` | Revoke |
| POST | `/v1/devices/current/push-token` | `{token, platform}` | `{ok}` | Register/refresh Expo push token |
| GET | `/v1/audit` | ?limit=50 | `{entries}` | Recent approvals/resolutions |
| GET | `/v1/diagnostics` | — | `{...}` | Versions, uptime, counts, last errors; copied by app |

Error shape: `{ "error": { "code": "not_found" | "unauthorized" | "bad_request" | "agent_unavailable" | "conflict" | "internal", "message": "human text", "detail"?: {...} } }` with proper HTTP status.

### 9.4 WebSocket protocol

- Upgrade at `GET /v1/ws` (header `Authorization: Bearer <deviceToken>` or `?token=` for
  first-connect only; prefer header).
- On connect, server sends `{"type":"hello","seq":<current>,"daemon":{...},"agents":{...}}`.
- Client sends `{"type":"resume","lastSeq":<n>}` → server replays buffered events `seq > n` (or
  instructs client to fetch via REST if gap too large: `{"type":"resync","fromSeq":x}`).
- Server streams `DaemonEvent` frames (Section 7.1), plus `{"type":"heartbeat","at":...}` every
  15 s; client may send `{"type":"ping"}` → `{"type":"pong"}`.
- Client → server commands over WS are **limited to subscriptions** (`{"type":"subscribe","sessionId":...}`
  optional for bandwidth, `{"type":"unsubscribe"}`). All mutations go through REST to keep
  idempotency, retries, and error codes simple. (Fewer states to desync.)
- Backpressure: if a client's socket buffer exceeds 1 MB, the daemon sends
  `{"type":"resync_required"}` and drops deltas for that client until it reconnects with
  `resume`/REST fetch.
- Frame size cap 256 KB (images are not sent over WS; they are stored and referenced by item id,
  fetched via `GET /v1/items/:id/image`).

### 9.5 Push notifications

- Provider: **Expo push** (`https://exp.host/--/api/v2/push/send`) using Expo push tokens
  registered by the app. Internet outbound only; payload contains no sensitive text beyond a short
  generic body (privacy: lock-screen preview can be disabled in settings; default body generic:
  "pi needs your approval" / "Claude finished" + repo name).
- Triggers:
  - **needs_you**: when an approval/question is created and (a) no WS client is connected, or (b)
    app is backgrounded (client sends `POST /v1/presence {foreground:boolean}` — simplest), or (c)
    `alwaysPushNeedsYou` setting.
  - **done**: when a turn settles while app not foreground. Coalesce: max 1 push per session per
    30 s; a new push with same `collapseKey=session:<id>` replaces the old one.
  - **error**: turn failed while backgrounded.
- Quiet hours: suppress "done" pushes inside the window; "needs_you" still delivered (configurable).
- Retry: 2 attempts; log failures; never block event pipeline on push (fire-and-forget queue).

### 9.6 Authentication & pairing (detailed in Section 12 but protocol here)

- `cockpitd pair` generates a random 32-byte pairing secret + 6-digit code, prints QR:
  `cockpit://pair?host=<ip:port>&token=<secret>&fp=<certfp>&code=<6digit>`, TTL 5 minutes, single
  use. The daemon prints "Waiting for pairing…" and also shows a local confirm step (`pairing.requireLocalConfirm`
  default true → daemon prompts "Approve iPhone pairing? [y/N]" in the terminal; non-interactive
  mode relies on the one-time secret).
- Phone `POST /v1/pair/exchange` with `{token, deviceName, pushToken}` → daemon verifies token,
  creates device record `{id, name, tokenHash (argon2/bun.password.hash), createdAt}`, returns
  `deviceToken` (32 random bytes, base64url). Daemon stores only the hash.
- All later requests: `Authorization: Bearer <deviceToken>`; WS uses same. Rate limit:
  10 failed auths/min per IP → 429 + backoff. Constant-time comparison on hashes (`Bun.password.verify`).
- Revocation: delete device row + close its WS connection immediately.
- Local-only guarantee: server refuses requests from non-loopback/non-overlay addresses unless
  `security.allowPlainHttp` true (dev). Implemented by checking `server.requestIP()` against
  config host list + loopback.

### 9.7 Store (sqlite)

`bun:sqlite` with `PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;`
Migrations table `schema_version`. Tables (DDL in Appendix G):

- `sessions` (id, agent, native_id, title, repo_path, cwd, status, model, thinking, context_pct,
  context_tokens, cost_usd, last_line, unread, error, created_at, updated_at, hidden)
- `items` (id, session_id, seq, kind, created_at, status, data JSON, text, tool_name, tool_json)
- `approvals` (id, session_id, agent, kind, created_at, status, payload JSON, resolution JSON,
  resolved_at, expires_at)
- `events` (seq INTEGER PRIMARY KEY AUTOINCREMENT, session_id, type, data JSON, created_at) —
  full event log for replay/resync (pruned to last 7 days / 200k rows)
- `devices` (id, name, token_hash, push_token, platform, created_at, last_seen_at, revoked_at)
- `audit` (id, at, device_id, session_id, approval_id, action, payload JSON)
- `kv` (key PRIMARY KEY, value)

### 9.8 Startup, shutdown, and self-healing

**Startup sequence:** acquire lock → load config → open sqlite (migrate) → orphan sweep (kill
pids in `children.json` not alive/owned) → init adapters (check binaries/versions asynchronously)
→ restore sessions with `status in (running, needs_you)` as `interrupted` (or attempt reattach per
adapter policy: pi/claude reattach = resume session and mark idle; codex `thread/resume`) → start
HTTP/WS server → register launchd keepalive/caffeinate → ready.

**Caffeinate:** daemon spawns `/usr/bin/caffeinate -dims -w <daemon pid>` as child (or launchd
plist wrapper) while sessions are `running`/`needs_you`; idle = no assertion. Config
`keepAwake: "whileRunning" | "always"`.

**Shutdown (SIGTERM):** stop accepting new connections → ask adapters to flush/close stdin (pi
`stdin.close()` = orderly shutdown per docs; claude close stdin; codex send proper shutdown or
terminate) → checkpoint sqlite (WAL checkpoint) → release lock.

**Self-heal:** launchd `KeepAlive=true`, `RunAtLoad=true`, `ThrottleInterval=3`. If daemon dies
mid-turn: on restart, mark turn `interrupted`, notify phone (`session_status: idle` with notice
"Daemon restarted — reattach to continue"), and for pi/claude allow "Reattach" (resume by native
id, continuing the same session file). Note: the in-flight *turn* cannot be automatically
resumed; the transcript is intact and the user can send "continue".

**Logging:** JSON lines to stdout (launchd captures to `logs/cockpitd.log`); fields `ts, level,
msg, sessionId?, agent?, reqId?`; redact authorization headers, tokens, API keys; rotation via
launchd/logrotate-free size check on boot (rename when > 10 MB, keep 3). A `GET /v1/diagnostics`
returns the last 50 warn/error lines (redacted).

### 9.9 Idempotency and exactly-once behaviour

- Message send: dedupe on `(sessionId, clientMsgId)` for 10 min.
- Approval resolve: dedupe on `approvalId`; first resolution wins; later attempts return 409 with
  current state.
- Session create: dedupe on `(agent, cwd, title, clientReqId)` for 1 min; otherwise creates new.
- Push: `collapseKey` per session/kind; dedupe identical payload within 5 s.

---

## 10. Agent adapters

Each adapter implements the same TypeScript interface (in `packages/daemon/src/adapters/types.ts`):

```ts
export interface AgentAdapter {
  readonly agent: AgentKind;

  /** Check binary presence/version/auth without starting a session. */
  health(): Promise<AgentHealth>;

  /** List models/thinking levels this agent offers (for pickers). */
  models(): Promise<{ models: ModelInfo[]; thinkingLevels?: string[] }>;

  /** Discover native sessions on disk for the inbox/history (best effort). */
  listNativeSessions(): Promise<NativeSessionRef[]>;

  /** Create or attach a session and start streaming. Must resolve once the
   *  session has a nativeId + session row; events flow through `sink`. */
  attach(input: AttachInput, sink: AdapterSink): Promise<AttachedSession>;

  /** Send a user message / prompt / steer / follow-up. */
  send(msg: SendInput): Promise<SendResult>;

  /** Abort the active turn. */
  abort(sessionId: string): Promise<void>;

  /** Rename / model / thinking changes where supported (best effort). */
  configure(sessionId: string, patch: ConfigurePatch): Promise<void>;

  /** Fork/clone a session (optional). */
  fork?(sessionId: string): Promise<{ nativeId: string }>;

  /** Kill the child and keep the transcript; next attach resumes by nativeId. */
  detach(sessionId: string): Promise<void>;

  /** Answer a pending approval/question; adapter validates shape. */
  resolveApproval(approvalId: string, resolution: ApprovalResolution): Promise<ResolveResult>;

  /** The exact CLI command a human can run on the Mac to continue this session. */
  handoffCommand(session: Session): string;
}

export interface AdapterSink {
  /** Upsert session metadata. */
  sessionUpsert(session: Partial<Session> & { id: string }): void;
  status(sessionId: string, status: SessionStatus, extra?: { lastLine?: string; error?: string }): void;
  itemStart(item: TimelineItem): void;
  itemDelta(sessionId: string, itemId: string, channel: "text" | "thinking", delta: string): void;
  itemUpdate(sessionId: string, itemId: string, patch: Partial<TimelineItem>): void;
  itemEnd(sessionId: string, itemId: string, item: TimelineItem): void;
  approvalRequest(approval: Approval): void;
  approvalResolved(approvalId: string, sessionId: string, resolution: ApprovalResolution): void;
  notice(sessionId: string, code: string, text: string, severity?: "info" | "warn" | "error"): void;
  /** Log adapter-level diagnostic (redacted). */
  log(level: "debug" | "info" | "warn" | "error", msg: string, meta?: Record<string, unknown>): void;
}
```

All mapping functions MUST be pure and unit-testable from captured fixtures
(`adapters/pi-map.ts` etc. take raw records and return `DaemonEvent`-shaped intents). The
spawning/IO layer is thin and separately testable with fake child processes.

---

### 10.1 pi adapter

**Why pi first:** it has the cleanest, officially documented, JSONL RPC protocol, supports
mid-run steering and image prompts, and exposes an extension-UI sub-protocol that maps naturally
to phone dialogs. Verified live on this machine.

#### 10.1.1 Spawn & environment

```
pi --mode rpc \
   --session-dir ~/.pi/agent/sessions   (default; omit to use default) \
   [--session <path|id> | --session-id <uuid>] \
   [--model <pattern> --provider <name>] \
   [--thinking <off|minimal|low|medium|high|xhigh|max>] \
   [--name <display name>] \
   [--approve | --no-approve] \
   [--no-extensions | --extension <path>...] \
   [--no-skills | --skill <path>...] \
   [--no-mcp] \
   [--offline]
```

- `cwd`: the repo path. (Pi uses the working directory for project resource discovery, session
  grouping and tool paths — from `[DOCS] sdk.md`.)
- Use `--mode rpc`; do **not** pass `--print`. Do not pass `--no-session` (we want persistence).
- Default: keep the user's installed extensions and skills (so pi behaves like *their* pi);
  config flag `agents.pi.extraArgs`.
- Spawn with `stdio: ["pipe","pipe","pipe"]`. `stdout` is protocol-only; `stderr` is diagnostics
  (log it; never parse as protocol — `[DOCS] rpc.md`).
- **One pi child process per attached session.** Pi's RPC mode owns a single session per process;
  parallelism = multiple children. (We may reuse `switch_session` inside one process only if we
  decide to optimize child count later; v1 keeps one-per-session for isolation.)
- **Startup readiness:** after spawn, send `{"id":"boot-1","type":"get_state"}`. The response
  gives the active model, thinking level, session identity, and confirms the pipeline is alive.

#### 10.1.2 JSONL framing (strict, `[DOCS] rpc.md`)

- Write **one complete JSON object per line**, terminated with `\n` (LF). Flush immediately.
- Read stdout as a UTF-8 byte stream, split **only on LF** (`\n`), strip an optional preceding
  `\r`. Do **not** use Node `readline` (it splits on U+2028/U+2029 which are valid inside JSON
  strings).
- Read stdout continuously; honor backpressure (pi honors stdout backpressure but a stalled
  reader can stall the process). Cap line length (e.g. 16 MiB) to protect the daemon.
- Correlate `response` records by `id` (we generate `crypto.randomUUID()`); allow multiple
  outstanding commands; use per-command timeouts (5 s) and treat timeout as adapter error.
- Diagnostics/logging from extensions go to stderr; stdout is reserved.

#### 10.1.3 Commands used by Cockpit (full 35 in Appendix A)

| Cockpit action | pi RPC command | Notes |
|---|---|---|
| Greet / readiness | `get_state` | returns model/thinking/session info (captured live in Section 2.3) |
| List sessions / history | **file scan** of `~/.pi/agent/sessions/--<path>--/*.jsonl` + `switch_session` | `pi --resume` is TUI; RPC uses `switch_session` (per docs) |
| Create new | spawn child with `--session-id <uuid>` (or no id → new), then `get_state` | session id known to us before spawn when supplied |
| Attach existing | spawn child with `--session <id-or-path>` | or `switch_session` in a reused process |
| Send prompt | `prompt` `{message, images?}` | `streamingBehavior: "steer"\|"followUp"` required if streaming |
| Steer during run | `steer` `{message, images?}` | separate command; queue semantics from docs |
| Follow-up after run | `follow_up` `{message, images?}` | delivered when agent stops |
| Stop current run | `abort` | then wait for `agent_settled(aborted:true)` |
| Clear queued messages | `clear_queue` | shown when queue non-empty |
| Read transcript | `get_messages` / `get_entries` / `get_tree` | hydrate timeline after reconnect/attach |
| Last assistant text | `get_last_assistant_text` | quick preview for inbox |
| Session stats/cost/context | `get_session_stats` | contextPct, tokens, cost |
| Model picker | `get_available_models` | verified live: returns model objects incl. provider, contextWindow, cost, input types |
| Set model | `set_model` / `cycle_model` | `set_model` may fail if model unknown → surface error toast |
| Thinking picker | `get_available_thinking_levels`, `set_thinking_level`, `cycle_thinking_level` | verified live returns `["off","low","high","max"]` for the active model |
| Rename | `set_session_name` | triggers `session_info_changed` |
| Fork / clone | `fork`, `clone`, `get_fork_messages` | create new cockpit session mapped to returned native id |
| Switch session (reuse) | `switch_session` | optional |
| New session (reuse) | `new_session` | optional |
| Compaction | `compact`, `get_entries`, `set_auto_compaction` | expose "Compact now" in ⋯ menu (writes notice) |
| Auto-retry controls | `set_auto_retry`, `abort_retry` | surface retry state in timeline |
| Raw bash (power feature) | `bash`, `abort_bash` | exposes `bash_execution_update` streamed output; keep behind ⋯ menu "Run command…" |
| Export / share | `export_html` | out of scope for phone UI v1 |
| Session tree | `get_tree` | view/restore branches (nice-to-have) |
| Commands list | `get_commands` | slash commands / templates picker (v2) |

#### 10.1.4 Event → unified mapping

| pi event | Unified handling |
|---|---|
| `agent_start` | `status(running)` (if not already) |
| `turn_start` | start a new turn context (`turnId` = generated) |
| `message_start` (user) | create `user_message` item (authoritative echo; correlate with `clientMsgId` if we attached a temp field) |
| `message_start` (assistant) | create `assistant_text` item with `status: streaming` |
| `message_update` + `assistantMessageEvent.type`… | • `text_delta` → `itemDelta(text)`  • `thinking_delta` → `itemDelta(thinking)` on a `thinking` item  • `toolcall_start/delta/end` → build `tool_call` item (`status: streaming`) with `rawName`, parsed args  • `error` → error notice |
| `message_end` | authoritative final message content (replace accumulated text; set status done); extract usage/cost if present |
| `tool_execution_start` | update/create `tool_call` item (running) with `toolCallId`, `toolName`, `args` |
| `tool_execution_update` | partial output preview (`resultPreview` truncated) |
| `tool_execution_end` | finalize tool card: `result`, `isError`, `durationMs`; if tool is edit/apply_patch → build/attach diff card (see 10.1.5) |
| `turn_end` | close turn's message/tool items; extract usage |
| `agent_end` | note low-level end (do **not** mark idle yet — retries/compaction/queued work may continue, `[DOCS] rpc.md`) |
| `agent_settled` | `status(idle)` (+ `aborted` → notice "aborted"); turn summary item (completed/aborted) |
| `queue_update` | session patch: pending steering/follow-up counts (UI shows composer queue chips) |
| `compaction_start` / `compaction_end` | notice items ("Compacting…" / "Compacted · saved X tokens"); update context stats |
| `auto_retry_start` / `auto_retry_end` | notice "Retrying (2/3)…"; if final failure → `status(error)` |
| `summarization_retry_*` | quiet notices (collapsed) |
| `session_info_changed` | `session_patch {title: name}` |
| `thinking_level_changed` | `session_patch {thinking: level}` |
| `entry_appended`, `CustomEntry`, `CustomMessageEntry`, `LabelEntry` | render as notice/custom card if meaningful; otherwise keep in transcript JSON only |
| `extension_ui_request` | see 10.1.6 (approvals & dialogs) |
| `extension_error` | notice (warn) with extension path + message |
| `bash_execution_update` | if a cockpit-initiated `bash` command id matches → stream to its output item |
| process `exit` / spawn error | `status(error, error: "pi exited (code X)")`; mark pending approvals `cancelled`; keep transcript |

#### 10.1.5 Diff extraction for pi

pi's built-in edit tools produce tool results that contain file change info in their `args`/
`result` payloads (exact shape to be captured in Phase 3 Spike U1). Strategy:

1. Prefer structured fields when present (paths + old/new text or patch text).
2. If the tool result contains a unified diff, parse with `util/diff.ts` into `DiffHunk[]`.
3. If only "before/after" text exists, compute a line diff in the daemon (small pure diff
   implementation; or use `git diff` for repo files only as a fallback — must declare capability
   honestly).
4. Store `diff` on the `tool_call` item → phone renders `DiffCard`; diff details may be fetched
   on expand if large.

#### 10.1.6 Approvals & dialogs from pi's extension UI

pi extensions can call UI helpers; in RPC mode those become `extension_ui_request` records. This
is how Cockpit answers them from the phone:

| `extension_ui_request.method` | Phone presentation | Response (`extension_ui_response`) |
|---|---|---|
| `confirm` (`title`, `message`, `timeout?`) | `ApprovalSheet` kind `confirm` (title = title, message = message; if title/message look like a command approval, detect heuristics and show as `command` with risk chips) | `{type:"extension_ui_response", id, confirmed: true|false}` or `{cancelled:true}` |
| `select` (`title`, `options`, `timeout?`) | `ApprovalSheet` kind `select` with stacked option buttons | `{…, value: "<option>"}` or `{cancelled:true}` |
| `input` (`title`, `placeholder`) | `ApprovalSheet` kind `input` with text field + Send | `{…, value: "<text>"}` or `{cancelled:true}` |
| `editor` (`title`, `prefill`) | `ApprovalSheet` kind `editor` full-screen editor sheet | `{…, value: "<text>"}` or `{cancelled:true}` |
| `notify` (`message`, `notifyType`) | `notice` toast in app; no push unless it looks like an error | no response |
| `setStatus` | session `lastLine` update (transient) | no response |
| `setWidget` | render as small key-value strip card if simple; else ignore | no response |
| `setTitle` | session title patch | no response |
| `set_editor_text` | ignore (RPC mode limitation noted in docs) | no response |

**Important nuance:** pi core's built-in tools do not themselves raise `extension_ui_request` for
every file/bash action unless an extension (e.g., a permissions extension or plan-mode) chooses
to prompt. So in pi, "approval requests" are whatever the user's pi extensions ask via the dialog
methods. Cockpit treats every dialog request as an approval/question uniformly, and *also*
surfaces pi's tool activity as cards (visible, not blocking). The adapter marks dialogs as
`needs_you` until answered. If the user wants strict per-command approval in pi, they can enable
one of their existing pi permission prompt extensions; Cockpit will surface it identically to
Codex/Claude approvals. `[UNVERIFIED]` which of the user's installed pi extensions
(pi-computer-use, etc.) raise dialogs; Phase 3 capture will record real ones.

**Blocking/timeout rules:** a dialog request blocks the agent until a response arrives. If the
phone is offline, the daemon keeps the request pending (and pushes when connectivity returns via
the normal `needs_you` push/pending list) — it must not auto-answer. If the request includes
`timeout`, show countdown; when it expires the agent defaults (documented), and we mark
`expired`.

#### 10.1.7 Images, models, and session metadata

- **Images in prompts:** supported (`{type:"prompt", message, images:[{type:"image", data, mimeType}]}`)
  — the phone uploads via `POST /v1/sessions/:id/images` (multipart) → daemon stores in
  `~/.cockpit/attachments/<id>` and base64s into the prompt. (v1.1; text first in v1.)
- **Model list:** `get_available_models` verified returns objects with `id`, `name`, `api`,
  `baseUrl`, `provider`, `reasoning`, `input: ["text","image"]`, `cost:{input,output,cacheRead,cacheWrite}`,
  `contextWindow`, `maxTokens`, `compat`. ModelPicker shows provider group + cost/context captions.
- **get_state** verified returns current `model` object, `thinkingLevel` (or equivalent), and
  session info — we capture the full response in Phase 3 fixtures to freeze field names.

#### 10.1.8 pi session discovery & handoff

- **Sessions on disk:** `~/.pi/agent/sessions/--<escaped-cwd>--/<timestamp>_<session-id>.jsonl`.
  For listing/history we read the JSONL header + tail (cheap streaming scan): session id,
  timestamp, cwd, name, last message preview, message count. `[UNVERIFIED]` exact header field
  names beyond docs list → capture in Phase 3. Also `~/.pi/agent/sessions` may contain sessions
  from other cwds — we group by repo.
- **Attach existing:** spawn with `--session <session-id-or-path>` (RPC), then `get_messages` to
  hydrate the timeline if needed.
- **Handoff command:** `pi --session <nativeId>` (plus `--continue` not needed); print in "Open on
  Mac" sheet.

#### 10.1.9 pi failure modes & edge cases

- Child emits malformed JSON line → log, skip line, emit `notice(warn)` after 3 bad lines.
- `response.success=false` → map `error` text; for `set_model`/`prompt` show toast; for prompt
  rejection (e.g., busy + no `streamingBehavior`) retry once with `steer` if disposition wanted
  steer.
- Provider error mid-stream → pi surfaces `message_end` error block and/or `auto_retry_*`; wait
  for `agent_settled`; show error card with Retry (resend last prompt as follow-up).
- Extension dialog with a `timeout` → show countdown, default on expiry.
- Pi process killed by user on Mac → `exit` handler marks session error; transcript persists;
  "Reattach" available.
- RPC mode version drift: pin adapter behavior to `pi --version` (log it); contract tests run
  against fixtures and a live smoke check in `cockpitd doctor`.

---

### 10.2 Codex adapter

**Why it's tractable:** `codex app-server` is a real local JSON-RPC server with a generated,
versioned schema. We generated it today: 39 top-level schema files, `v2/` with 294 files,
110 client methods, 10 server→client request methods, 88 notifications. The adapter code can be
generated from the schema instead of hand-written blind.

#### 10.2.1 Connection & framing

- **Preferred:** spawn our own `codex app-server` child per daemon (stdio JSON-RPC), so Cockpit
  owns lifecycle and never competes with the user's desktop Codex daemon. Framing (Content-Length
  vs newline JSON-RPC) is `[UNVERIFIED]` → Phase 0 Spike B captures the first bytes.
  - If stdio framing is not directly usable, alternative: let `codex app-server` manage its
    daemon and talk to its control socket via `codex app-server proxy` (documented: "Proxy stdio
    bytes to the running app-server control socket") or directly to
    `~/.codex/app-server-control/app-server-control.sock`.
  - Multi-thread multiplexing over one app-server connection is supported by the protocol
    (`thread/start` returns `threadId`; notifications carry `threadId`). One daemon = one
    app-server connection = many threads.
- **Initialize sequence:** send `initialize` (v1 `InitializeParams` schema) with client info +
  capabilities; expect `InitializeResponse`; send client notification `initialized`. Exact
  params/response fields captured in Spike B; codegen types into
  `packages/daemon/src/adapters/codex-gen/` with:
  `bun run scripts/gen-codex-types.ts` → `codex app-server generate-ts --out packages/daemon/src/adapters/codex-gen`
  and `codex app-server generate-json-schema --out packages/daemon/src/adapters/codex-schema`.

#### 10.2.2 Core RPC calls used by Cockpit (names verified in schema)

| Cockpit action | Codex method (client → server request) | Notes |
|---|---|---|
| Handshake | `initialize` + notification `initialized` | see 10.2.1 |
| Health / account | `account/read`, `account/usage/read`, `account/rateLimits/read` | for Settings → Agents |
| Model list | `model/list`, `modelProvider/list`, `modelProvider/capabilities/read` | ModelPicker |
| Thread list | `thread/list`, `thread/loaded/list`, `thread/read`, `thread/items/list`, `thread/turns/list` | history/inbox/session hydrate |
| Start thread | `thread/start` | `{cwd, ...}` → `threadId`; triggers `thread/started` |
| Resume thread | `thread/resume` | attach existing thread by id |
| Rename thread | `thread/name/set` | triggers `thread/name/updated` |
| Fork thread | `thread/fork` | new thread from history |
| Send prompt / start turn | `turn/start` | `{threadId, input...}` → `turnId`, `turn/started` |
| Steer running turn | `turn/steer` | queues steering into active turn |
| Interrupt turn | `turn/interrupt` | stop button |
| Queue msg | `turn/start` while running or `turn/steer` (choose based on desired semantic) | Codex has no separate follow-up command in list; use steer/interrupt+start |
| Compact | `thread/compact/start` | `thread/compacted` |
| Archive/delete | `thread/archive`, `thread/delete`, `thread/unarchive` | keep hidden locally in v1 |
| Plan/goal | `thread/goal/get/set/clear`; notifications `turn/plan/updated` | display plan card |
| Config info | `config/read`, `permissionProfile/list`, `mcpServerStatus/list`, `skills/list`, `hooks/list` | Settings + diagnostics |
| File browsing (optional) | `fs/readFile`, `fs/readDirectory`, `fs/getMetadata` | maybe for repo picker; not required v1 |
| Review | `review/start` | "Code review" action (v2) |
| Fuzzy search | `fuzzyFileSearch` | repo/file picker (v2) |
| Command exec (direct) | `command/exec`, `command/exec/write`, `command/exec/resize`, `command/exec/terminate` | optional "Run command" feature |
| Approvals response | respond to the server request `id` (see 10.2.3) | critical path |
| Cancel auth flows | `account/login/cancel`, `account/logout` | diagnostics/settings |

#### 10.2.3 Server → client requests (the approvals/questions the app must answer)

These are JSON-RPC requests **from Codex to Cockpit** (the daemon answers; the phone decides).
There are exactly 10 in the schema; the 5 approval/question ones are the product-critical ones:

| Server request method | Params schema | Cockpit `Approval.kind` | Phone UI | Response schema |
|---|---|---|---|---|
| `item/commandExecution/requestApproval` | `CommandExecutionRequestApprovalParams` (includes command/exec details + permission profile with fs/network entries; exact fields captured in Spike B) | `command` | ApprovalSheet with exact command + risk chips + Allow once / Always / Deny | `CommandExecutionRequestApprovalResponse` |
| `item/fileChange/requestApproval` | `FileChangeRequestApprovalParams { itemId, threadId, turnId, startedAtMs, grantRoot?, reason? }` | `file_change` | file list + diff preview + Allow edits / Deny | `FileChangeRequestApprovalResponse` |
| `item/permissions/requestApproval` | `PermissionsRequestApprovalParams` (AdditionalPermissionProfile: fileSystem read/write/deny entries, network enabled) | `permissions` | delta rows + Allow / Deny | `PermissionsRequestApprovalResponse` |
| `item/tool/requestUserInput` | `ToolRequestUserInputParams` | `select`/`input`/`question` | question sheet(s) | `ToolRequestUserInputResponse` |
| `mcpServer/elicitation/request` | `McpServerElicitationRequestParams` | `input`/`select` (dynamic form) | form sheet | `McpServerElicitationRequestResponse` |
| `applyPatchApproval` (legacy/v1) | `ApplyPatchApprovalParams` | `file_change` | as above | `ApplyPatchApprovalResponse` |
| `execCommandApproval` (legacy/v1) | `ExecCommandApprovalParams` | `command` | as above | `ExecCommandApprovalResponse` |
| `item/tool/call` | `DynamicToolCallParams` | (only if dynamic tools advertised; respond unsupported in v1) | — | `DynamicToolCallResponse` |
| `account/chatgptAuthTokens/refresh` | `ChatgptAuthTokensRefreshParams` | (only if we manage auth; respond error/unavailable in v1) | — | `ChatgptAuthTokensRefreshResponse` |
| `attestation/generate` | `AttestationGenerateParams` | (respond unsupported in v1) | — | `AttestationGenerateResponse` |

Rules:

- Always respond to every server request (even unsupported ones) with a valid JSON-RPC error or
  the schema's "denied/unsupported" shape; never leave a request dangling.
- `serverRequest/resolved` notification tells us when a pending server request was resolved or
  withdrawn (e.g., turn interrupted) → mark the approval `cancelled` if still pending.
- Map the approval's response fields from the generated schema (we will generate literal TS
  response builders; do not guess). **Spike B's definition of done:** capture one real
  command-approval request + a successful allow response, and one file-change approval, and freeze
  them as fixtures.

#### 10.2.4 Server notifications → unified mapping

| Codex notification | Unified handling |
|---|---|
| `thread/started` | `session_upsert` (title from thread name/first prompt; cwd) |
| `thread/status/changed` | `session_status` (derive idle/running from status payload; exact shape captured in spike) |
| `turn/started` | `status(running)`; new turn context with `turnId` |
| `turn/completed` | close turn; `status(idle)` or `error`; turn_summary item; push "done" |
| `item/started` | create TimelineItem by item type (`agentMessage`? → text item; `commandExecution` → bash tool card; `fileChange` → diff card; `reasoning` → thinking item; `mcpToolCall` → mcp tool card; `plan` → plan card; `webSearch`/others → generic) |
| `item/agentMessage/delta` | `itemDelta(text)` |
| `item/reasoning/summaryTextDelta`, `item/reasoning/textDelta`, `item/reasoning/summaryPartAdded` | `itemDelta(thinking)` on thinking item |
| `item/commandExecution/outputDelta` | bash tool card `resultPreview` streaming (append, truncate to cap) |
| `item/commandExecution/terminalInteraction` | terminal interaction card (stdin prompt indicator) |
| `item/fileChange/outputDelta`, `item/fileChange/patchUpdated` | live diff card update |
| `item/mcpToolCall/progress` | mcp tool card progress line |
| `item/plan/delta`, `turn/plan/updated` | plan card (steps + status) |
| `item/completed` | finalize item; attach final fields (status, aggregated output, diff, duration) |
| `turn/diff/updated` | overall turn diff summary (used for turn footer / diff sheet) |
| `thread/tokenUsage/updated` | session context tokens/contextPct/cost patch |
| `thread/name/updated` | title patch |
| `thread/compacted` | notice "compacted" + context patch |
| `model/rerouted` | notice "model rerouted to X" + model patch |
| `error`, `configWarning`, `deprecationNotice`, `warning` | notice/error item; `status(error)` only for fatal turn errors |
| `process/outputDelta`, `process/exited` | if a direct `command/exec` item exists → stream into its card |
| `hook/started`, `hook/completed` | quiet notice (collapsed) or ignore |
| `remoteControl/status/changed` | ignore in v1 (we are our own remote) |
| `thread/closed`, `thread/archived`, `thread/deleted` | session status/removal handling |
| `thread/environment/connected|disconnected` | notice "environment connected" / warn |
| `serverRequest/resolved` | resolve/cancel matching pending approval |
| `thread/queue/changed` | composer queue chip state |
| `fuzzyFileSearch/session*` | ignore (only for repo picker requests) |
| `account/*` | update settings → Agents health/cost display |

The full 88 list is in Appendix D; anything not mapped above defaults to: log at debug level,
ignore unknown fields (forward-compatible), never crash on unknown notification types.

#### 10.2.5 Codex session discovery & handoff

- Listing history: `thread/list` (with pagination), `thread/loaded/list`, or read
  `~/.codex/session_index.jsonl` + `sessions/` folders as a fallback (verified those files
  exist). Prefer RPC so titles/status are accurate.
- Attach: `thread/resume {threadId}`. New: `thread/start {cwd}`.
- Detach: `thread/unsubscribe` (per schema) or just stop listening locally; the thread persists
  in Codex's store and can be resumed later.
- Handoff command: `codex resume <threadId>` (also `codex resume --last` picker; document
  `codex resume <id>`).

#### 10.2.6 Fallback path (if app-server proves flaky)

`codex exec --json` + `codex exec resume <id>` + `codex queue` are simpler but do not expose
interactive approval requests (they run with a chosen sandbox/approval policy). Use only as a
fallback for "press play" sessions with `--sandbox read-only|workspace-write` and no interactive
approvals; not acceptable for the core UX. Primary path remains app-server.

#### 10.2.7 Open verification tasks (Spike B)

1. Start a private child: `codex app-server` (capture framing & handshake).
2. Send `initialize` + `initialized`; capture response.
3. `thread/start {cwd: /tmp/cockpit-spike}` → capture `threadId` + notifications.
4. `turn/start` with a harmless prompt that runs one shell command → capture delta notifications,
   `turn/diff/updated`, `item/completed`, `turn/completed`.
5. Trigger an approval (prompt that runs a command under default approval policy) → capture
   approval server request + params; answer allow; confirm `serverRequest/resolved` and turn
   continuation.
6. Trigger a file-change approval (prompt that edits a file) → capture params + response.
7. Save all JSONL frames under `packages/daemon/test/fixtures/codex/`.

---

### 10.3 Claude adapter

#### 10.3.1 Two implementation options

**Option A — CLI stream-json duplex (no extra runtime).**

Spawn per session:

```
claude -p \
  --input-format stream-json \
  --output-format stream-json \
  --include-partial-messages \
  --replay-user-messages \
  [--resume <sessionId> | --session-id <uuid>] \
  [--fork-session] \
  --model <model> \
  [--permission-mode default|acceptEdits|plan|bypassPermissions] \
  [--allowedTools ...] [--disallowedTools ...] \
  [--add-dir <dir>] [--settings <json>] [--mcp-config <file>]
```

- Input: newline-delimited JSON user messages / control frames on stdin (schemas to capture in
  Spike C).
- Output: newline-delimited JSON events on stdout (assistant text deltas, tool use blocks,
  result with usage/cost, etc. — schemas to capture).
- `--replay-user-messages` echoes our stdin messages on stdout for acknowledgment (useful for
  correlating `clientMsgId`).
- Resume: `--resume <sessionId>` rebuilds the conversation; `--fork-session` gives a new session
  id.
- **Open question (U5):** how interactive permission prompts surface in this mode without a TTY
  (hypothesis: a control request frame like `control_request` subtype `can_use_tool`; or they are
  auto-denied unless allowed via `--allowedTools`/`--permission-mode`). Spike C resolves this. If
  stream-json cannot carry permission callbacks, use Option B for approvals, or a hybrid:
  Option A with `--permission-mode acceptEdits` + `--allowedTools` allowlists for safe flows.

**Option B — Agent SDK helper (cleanest for approvals).**

- npm `@anthropic-ai/claude-agent-sdk@0.3.358` [VERIFIED available].
- A tiny Node helper (`packages/daemon/helpers/claude-helper.mjs`, spawned once per daemon or
  per session) imports the SDK and exposes our JSONL protocol: `prompt`, `interrupt`, `setModel`,
  `setPermissionMode`, `resume`, plus callbacks (`canUseTool`) that forward permission requests to
  the daemon as our unified `Approval` and await resolution. Events are forwarded as normalised
  JSONL to the daemon.
- Runs under Node 26 (verified present) to avoid any Bun/Node API incompatibility; the daemon
  (Bun) talks to it like any other child process. This keeps the daemon language choice free of
  SDK runtime quirks.
- Also supports hooks, MCP config, custom tools, `options.resume`, etc. (SDK docs locally under
  `node_modules/@anthropic-ai/claude-agent-sdk` once installed).

**Decision rule:** Spike C tries Option A first (capture 1 stream-json session, 1 permission
prompt). If permission control is not cleanly available without TTY, adopt Option B as the
default for Claude and keep Option A only for "no-approval" headless runs.

#### 10.3.2 Session lifecycle & discovery

- **List sessions:** `claude agents --json` returns active interactive + background sessions as
  JSON (verified it runs without TTY; returned `[]` on this machine). For historical sessions,
  read `~/.claude/projects/<escaped-cwd>/*.jsonl` (verified folders exist, e.g.
  `-Users-you-Documents-Code-crypt`). `[UNVERIFIED]` exact JSONL record shape → capture.
- **New session:** spawn with `--session-id <uuid>` (Claude requires a UUID; we generate).
- **Resume:** `--resume <sessionId>` (or SDK resume).
- **Background sessions:** `claude --bg <prompt>` creates a background agent managed by
  `claude agents`; v1: treat as normal sessions owned by our adapter (we spawn our own child
  instead of `--bg`); optionally add "dispatch background" later.
- **Handoff command:** `claude --resume <sessionId>`.

#### 10.3.3 Event → unified mapping (target shape; exact field names frozen in Spike C)

| Claude stream event (expected) | Unified handling |
|---|---|
| `system/init` (session metadata: session_id, model, cwd, tools) | session_upsert (nativeId = session_id, model) |
| `assistant` message with content blocks | assistant_text item (or deltas if `--include-partial-messages` yields `stream_event`/`content_block_delta`) |
| partial text delta events | `itemDelta(text)` |
| thinking blocks / deltas | `itemDelta(thinking)` on thinking item |
| `tool_use` block (name, input) | `tool_call` item (normalize name; edit/write/read/bash/test/search/web/mcp) |
| `tool_result` block (content, is_error) | finalize tool card; for Edit/Write, derive diff from input/tool result |
| permission control request / `canUseTool` callback | `Approval` (`command` for Bash, `file_change` for Edit/Write, `input` for AskUserQuestion, etc.) → answer via control response / SDK return |
| `result` (success/error, usage, cost, duration, session_id) | turn complete: `status(idle|error)`; turn_summary (duration, cost, context); push "done" |
| `user` echo (replayed) | correlate `clientMsgId`; mark user message acknowledged |
| stderr diagnostics | log only (never parse) |
| process exit | mark session error if unexpected; approvals cancelled |

**Steering in Claude:** Claude Code supports interrupting an active turn (`interrupt` in SDK /
control frame in stream-json) and then sending a new prompt on the same session. v1 implements
"Steer now" = interrupt + send; "Follow up" = queue locally until result then send. (Mark as
`[UNVERIFIED]` until Spike C; SDK option has first-class `interrupt()`.)

#### 10.3.4 Approvals in Claude: what the approval cards show

- **Bash tool** → `command` approval with exact `command` string from tool input + cwd; risk
  chips (destructive heuristics, network if command contains curl/wget).
- **Edit / Write / MultiEdit / NotebookEdit** → `file_change` approval listing paths with
  +/- counts and diff preview (derived from tool input: file_path + old_string/new_string or
  content).
- **AskUserQuestion** (if surfaced) → `select`/`question` sheet with the question text + options.
- **Other tools** (WebFetch, MCP tools) → generic `confirm` approval with tool name + args
  preview, unless allowed by `--allowedTools` policy.
- **Allow always:** map to "add tool to allowedTools for this session" where possible; otherwise
  button hidden (`allowAlways: false`).

#### 10.3.5 Claude failure modes & edge cases

- Login/expired auth: CLI exits with message on stderr/stdout → surface "Claude needs login on
  the Mac: run `claude` in a terminal".
- `--dangerously-skip-permissions` is **forbidden** in Cockpit; never pass it, never expose a
  toggle for it from the phone.
- Background/foreground agents listed by `claude agents --json` but not owned by our daemon:
  show them in inbox as "external (unmanaged)" rows with read-only attach? v1: show count in
  Settings, not in inbox; v2 may attach via `claude agents --json` + resume.

#### 10.3.6 Spike C (definition of done)

1. Run one `claude -p --input-format stream-json --output-format stream-json --include-partial-messages --replay-user-messages`
   session with a prompt that reads a file and edits a scratch file in `/tmp/cockpit-spike`.
2. Capture all stdout frames to `fixtures/claude/stream-json-basic.jsonl`.
3. Trigger a Bash permission prompt under `--permission-mode default`; capture what happens
   without a TTY; then repeat with the Agent SDK helper and capture the `canUseTool` callback
   payload for Bash + Edit + AskUserQuestion.
4. Capture `claude agents --json` output for one running session.
5. Inspect `~/.claude/projects/<cwd>/*.jsonl` record shapes for history listing.
6. Freeze field names into `claude-map.ts` and its unit tests.

---

## 11. Mobile app specification

### 11.1 Stack (verified versions)

| Concern | Choice | Version (verified on npm 2027-01-01) |
|---|---|---|
| Framework | Expo (managed workflow) | `expo 58.1.5` |
| Runtime | React Native | `0.89.1` |
| Language | TypeScript (strict) | same as tools |
| Navigation | Expo Router (file-based, native stack + sheets) | `expo-router 58.1.2` |
| Motion | Reanimated (worklets, springs, shared element transitions) | `react-native-reanimated 4.9.0` |
| Lists | FlashList (session timeline + inbox virtualization) | `@shopify/flash-list 2.3.3` |
| Notifications | Expo Notifications (APNs/FCM via Expo) | `expo-notifications 58.1.12` |
| Haptics | expo-haptics | `58.0.8` |
| Blur / material | expo-blur | `58.0.7` |
| Secure storage | expo-secure-store (Keychain/Keystore) | `58.0.4` |
| Images | expo-image | `58.0.19` |
| Files | expo-file-system | `58.0.18` |
| Clipboard | expo-clipboard | `58.0.4` |
| Deep links | expo-linking | `58.0.18` |
| Optional glass | expo-glass-effect | `58.0.6` |
| Optional TTS | expo-speech | `58.0.4` |
| Server state cache | @tanstack/react-query | `5.109.0` |
| Local UI state | zustand | `5.1.1` |
| Icons | SF Symbols on iOS via expo-symbols / `@expo/vector-icons` fallback on Android | install at scaffold time |

**Why not native SwiftUI first:** no Xcode is installed (only CommandLineTools), Expo Go gives an
instant dev loop on the phone with no simulator, and the eventual local install can be done with
Xcode later or EAS Build. The design system is custom components on top of React Native
primitives, so the app will not look like a stock kit. If after v1 we want truly native haptics/
Live Activities, we can add a tiny native module or port the shell to SwiftUI without changing the
daemon protocol.

**Development targets:** iOS first (owner's phone; confirm), Android automatically works in Expo
Go. If the owner is on Android, swap priority — the code is identical.

### 11.2 App project configuration

`app.json` (excerpt):

```json
{
  "expo": {
    "name": "Cockpit",
    "slug": "cockpit",
    "scheme": "cockpit",
    "version": "0.1.0",
    "orientation": "portrait",
    "userInterfaceStyle": "dark",
    "newArchEnabled": true,
    "ios": { "supportsTablet": false, "bundleIdentifier": "dev.raunak.cockpit" },
    "android": { "package": "dev.raunak.cockpit" },
    "plugins": [
      "expo-router",
      "expo-secure-store",
      ["expo-notifications", { "color": "#FFC53D" }]
    ],
    "experiments": { "typedRoutes": true }
  }
}
```

- `scheme: "cockpit"` enables `cockpit://pair?...` and `cockpit://session/<id>` deep links.
- Notification handler configured to show banners while foregrounded for `needs_you` only.

### 11.3 Source layout & modules

```
apps/mobile/
  app/                        # routes (expo-router)
    _layout.tsx               # providers (Theme, Query, Store, NotificationGate), root Stack
    index.tsx                 # Inbox
    session/[id].tsx          # Session
    repo/[id].tsx             # Repo detail
    settings/…                # settings sub-pages
    onboarding.tsx            # first-run
    pair.tsx                  # QR scanner / code entry
  src/
    theme/
      tokens.ts               # typed design tokens (dark/light), spacing, radii, motion presets
      ThemeProvider.tsx       # system/dark/light, dynamic type scale, reduce-motion
      typography.ts
    components/
      AgentBadge.tsx
      StatusChip.tsx
      SessionRow.tsx
      NeedsYouCard.tsx
      ApprovalSheet.tsx
      RiskChip.tsx
      CodeBlock.tsx
      DiffCard.tsx
      ToolCard.tsx
      MessageBubble.tsx
      ThinkingDisclosure.tsx
      Composer.tsx
      VoiceOverlay.tsx
      EmptyState.tsx
      Skeleton.tsx
      SegmentedControl.tsx
      ModelPicker.tsx
      RepoPicker.tsx
      Toast.tsx
      Banner.tsx
      QRPairScanner.tsx
      SessionHeader.tsx
      Sheet.tsx               # shared bottom sheet primitive (backdrop blur + grabber + spring)
      PressableScale.tsx      # 0.97 press scale + haptic hook
    state/
      connection.ts           # zustand slice: daemon address, token, status, latency, agents health
      inbox.ts                # normalized sessions + ordering + unread
      timeline.ts             # items per session, delta accumulation, scroll anchor logic
      approvals.ts            # pending + resolving states
      settings.ts             # notification prefs, biometric prefs, theme
      ws.ts                   # WS client: connect, auth, heartbeat, resume(lastSeq), dedupe, backoff
      api.ts                  # typed REST client (fetch) with timeouts + error mapping
      optimistic.ts           # temp items, clientMsgId reconciliation
      push.ts                 # expo-notifications: permissions, token registration, tap routing
      voice.ts                # mic recording, transcription (see 11.9)
    util/
      haptics.ts              # semantic wrappers (approve, deny, send, stop, done, error)
      format.ts               # relative time, duration, tokens, cost, file counts
      diff.ts                 # parse hunks for DiffCard
      ids.ts
      guards.ts               # runtime validation of WS/REST payloads (mirror of protocol guards)
```

### 11.4 State management rules

- **Server state** (sessions, timeline items, approvals, agents health, repos, models) comes from
  the daemon and is stored in zustand stores updated by the WS event reducer and REST hydrators.
  React Query is used only for one-shot fetches/caches that don't stream (repos, models, devices,
  diagnostics) and can be dropped if zustand-only is simpler.
- **Streaming reducer:** WS events are applied synchronously to stores; components subscribe with
  fine-grained selectors (zustand `useStore(selector)`), so a text delta for session A re-renders
  only session A's timeline item.
- **Delta batching:** deltas are batched per animation frame (16 ms) with a max of 8 KB
  accumulated text before a flush; avoids per-token re-renders. Reanimated shared values drive
  the streaming cursor without React re-renders.
- **Timeline storage:** per-session `items: TimelineItem[]` in a map; `itemsById` for O(1) delta
  updates; `FlashList` gets a stable `keyExtractor` by item id; deltas mutate a mutable text
  buffer within an item object that is versioned by a counter to trigger re-render of just that
  row (or keep the actively streaming item outside FlashList in a footer component to avoid
  re-rendering the list at all — recommended: streaming footer rendered separately, committed to
  the list on `item_end`).
- **Reconnect:** on WS close, exponential backoff 0.5 s → 8 s with jitter; on `open`, send
  `resume{lastSeq}`; if server replies `resync`, refetch `GET /sessions` + transcript of the open
  session.
- **App lifecycle:** on foreground, immediately `ping` + resume; register push token if missing;
  POST `/v1/presence {foreground:true}`. On background: `presence foreground:false`, keep WS open
  up to OS suspension; rely on push.

### 11.5 WebSocket client algorithm (pseudocode)

```ts
async function connect() {
  let attempt = 0;
  while (!disposed) {
    const url = `${wsBase(daemon)}/v1/ws`;
    const ws = new WebSocket(url, { headers: { Authorization: `Bearer ${token}` } });
    try {
      await opened(ws);
      attempt = 0;
      setStatus("online");
      send(ws, { type: "resume", lastSeq: store.lastSeq });
      startHeartbeat(ws);      // ping every 15s; expect pong; 2 misses -> close
      for await (const raw of messages(ws)) {
        const msg = parseServerMessage(raw); // guard validates shape; unknown types ignored
        if (msg.type === "heartbeat") continue;
        if (msg.type === "resync") { await resyncAll(); continue; }
        if (msg.seq <= store.lastSeq) continue;   // dedupe
        store.lastSeq = msg.seq;
        reducer.apply(msg);                        // updates stores
      }
    } catch (e) { /* fallthrough to retry */ }
    setStatus(attempt > 2 ? "reconnecting" : "connecting");
    await sleep(Math.min(8000, 500 * 2 ** attempt++) + Math.random() * 250);
  }
}
```

- Optional session subscription (`subscribe` to only the open session's deltas) is a v1.1
  bandwidth optimization; default is all events (small JSON, fine on LAN/cellular).
- HTTP calls use `AbortController` with 8 s timeout; errors map to `ApiError{code,message}` and
  surface via toast.

### 11.6 Screen implementation notes

**Inbox (`app/index.tsx`).**

- Data: `inbox.sessions` derived: `needsYou`, `running`, `recent`.
- Header: large title collapses into small title on scroll; right side daemon dot (green online,
  amber connecting, red offline) tappable → Connection sheet (address, latency, "Reconnect").
- `NeedsYouCard`: accent left border 2 pt, `bg.surface`, `radius 20`, padding 16, title 16
  semibold, command in mono 13 in a `bg.surface2` rounded 10 box (1 line ellipsis), quick action
  buttons (36 pt height pills). Tap card body → `ApprovalSheet`; tapping buttons resolves
  directly (optimistic, disabled state with 400 ms spinner in button, then card animates out
  180 ms).
- `SessionRow`: 64 pt min height, badge 28, title 15.5 semibold 1 line, subtitle caption
  `repo · time`, right side: status chip (running shows elapsed timer ticking every second only
  while visible) or cost/context; chevron hidden; press scale 0.985 + `selection` haptic on tap
  (haptic optional).
- Floating action button: 56 pt white circle, black `+`, bottom-right 20 pt inset, subtle shadow;
  spring scale on press.
- Pull-to-refresh triggers `GET /sessions` and reconciles (keeps WS events that arrived during
  fetch by seq comparison).
- Skeletons: 3 rows with shimmering blocks; never a full-screen spinner.

**Session (`app/session/[id].tsx`).**

- Route param `id` (cockpit session id). On mount: read from store (cache) → render immediately;
  fetch `/v1/sessions/:id` if not present/older than 30 s → merge.
- Header: custom collapsing header using Reanimated scroll handler: expanded 112 pt (badge, repo,
  status line, title) → collapsed 44 pt (back, badge, title, ⋯). Back chevron uses native stack
  gesture.
- Timeline: `FlashList` inverted=false with `maintainVisibleContentPosition` for prepend
  ("Load earlier"). Items rendering:
  - `user_message`: right-aligned bubble `bg.surface2`, radius 18, 16/23 text, max width 82%.
  - `assistant_text`: full-width text 16/23, `text.primary`, markdown rendered with a lightweight
    renderer (headings/lists/code/links/bold); code blocks collapsed after 12 lines with "Show
    more"; copy button appears on long-press or as small icon.
  - `thinking`: collapsed row "✦ Thought for 6s" (caption, secondary) with chevron; expanded shows
    mono-ish secondary text 13/19 in `bg.surface2` card; shimmer while running.
  - `tool_call`: card 64 pt collapsed: icon 22, title 15 semibold ("Edited 2 files"), subtitle
    caption (paths/command), right: duration caption + chevron. Running state: title shimmer +
    subtle progress bar; error state: red icon; tap → expand inline (output block, mono 12,
    max height 320 with fade, "Open full output" sheet); copy button.
  - `diff`: `DiffCard` header "2 files +38 −4"; tap → expand file rows with +/− counts; tap file
    → Diff sheet (full-screen) with syntax-coloured hunks (`+` lines on `diff.add.bg`, `−` on
    `diff.del.bg`, context `text.secondary`), monospace 13/19, horizontal scroll off (wrap or
    trim), file header sticky.
  - `image`: rounded 16 image with aspect ratio; tap → fullscreen viewer with pinch/pan
    (expo-image `contentFit="contain"` + gesture handler).
  - `notice`: centered caption with small icon; subtle divider above/below; collapsed by default
    for retries/compaction.
  - `error`: card with red tint 12%, icon, message, "Retry" button (re-sends last prompt as
    follow-up) + "Copy error".
  - `turn_summary`: caption row "Completed · 2m 14s · 142k tokens · $0.41" with a subtle hairline.
- **Streaming footer:** the currently streaming assistant text and tool card are rendered in a
  dedicated footer component (outside FlashList) driven by Reanimated/shared text buffer at ≤ 60
  fps; when the item ends, it is committed to the list and the footer clears. This avoids list
  thrash during streaming.
- **Approval sticky card:** when `session.pendingApprovalId` is set, render above composer: card
  with title, one-line command, buttons Allow once / Deny (tap card → sheet). On resolve, animate
  out (height + opacity, 200 ms) and timeline shows resolved approval row.
- **Composer:** safe-area bottom inset; container padding 12; blur background `expo-blur` on iOS
  with 1 px top hairline; pill input `bg.surface2` radius 22 height 44: placeholder "Message
  {agent}…", `+` (attach) on the left when empty; mic button when empty text; send arrow
  (white circle 32) when text. While running: right side shows Stop (red rounded square 32) and
  a small Steer/Follow-up segmented pill above the input when text is non-empty ("Steer now" /
  "Follow up"). Keyboard avoiding view; input grows to 5 lines.
- **Voice:** hold mic to record (haptic start), overlay at bottom showing waveform (animated bars
  from metering) + live partial text; release → transcribe and place text into input (not
  auto-send; user reviews and hits send). See 11.9.
- **Scroll & new activity:** track `isNearBottom`; if user scrolls up > 120 pt and a new item
  arrives, show floating pill "↓ New activity" (bottom center above composer) with count; tap
  scrolls to end.

**ApprovalSheet.**

- Presented with `presentationStyle: "formSheet"`-like custom Sheet component: React Native
  modal + Reanimated translateY spring (damping 0.88) + backdrop `expo-blur` + dim. Grabber 36×4
  rounded. Max height 86% of screen; content scrolls if long (diff preview).
- Content sections: header (agent badge + title + repo/session), RiskChip row, content block
  (CodeBlock / file list / permissions rows / options / text field), optional reason caption,
  timeout ring if applicable, buttons stack: primary 52 pt full width; secondary row (Always /
  Deny); text disclosure "Deny with a message…" expands a 2-line field + Send deny.
- On button press: `PressableScale` + haptic; disabled while awaiting REST; optimistic resolved
  state; on error revert with toast.
- Face ID gate: if destructive and setting enabled, call `expo-local-authentication` before
  sending; on failure show caption "Authentication required".

**New Session sheet.**

- Modal sheet (large detent feel). Sections: Agent tiles (3, 96×84, accent ring on selected,
  glyph + name), Repo row → RepoPicker sheet (search + recents + branch caption), Model row →
  ModelPicker sheet (grouped by provider, caption "in $x / out $y per 1M · 200k ctx" where
  available), prompt input (auto-grow), bottom row: mic + primary "Start" button (52 pt, white,
  disabled until repo selected). While creating: button shows inline progress and sheet dismisses
  immediately into the new session with skeleton (optimistic navigation).

**Repo detail (`repo/[id]`).** Header repo name + path caption; list of sessions in that repo
(all statuses, including muted/hidden); "New session here" button sticky at bottom.

**Settings.** Standard inset grouped lists (custom rows on `bg.surface` with hairlines). Connection
page shows daemon address, latency (measured via ping/pong), and a big inline "Reconnect" button.
Pairing page has "Pair a new device" instructions (run `cockpitd pair` on Mac) + scanner entry.
Agents page: three rows with health chips (available ✓ / not found ! / needs login !), version,
path, tap → detail with "Test" + copy login command. Security page: Face ID toggles, auto-lock
segmented, audit log list (icon + action + time + session title), "Revoke all other devices".
Appearance: theme segmented (System/Dark/Light), text size preview slider, haptics toggle.

### 11.7 Design tokens implementation

Tokens live in `src/theme/tokens.ts` (exact values in Appendix I) and are consumed only through
semantic names (`color("surface")`, `space(4)`, `radius("card")`, `motion("sheet")`). A tiny
`useTheme()` hook returns the active palette; components never hardcode hex values. Light theme
mapping is a second palette object with the same keys (asserted by a unit test that compares key
sets).

Typography uses system fonts (SF Pro on iOS via `fontFamily: undefined` + `fontWeight`, SF Mono
via `fontFamily: "Menlo"` fallback) so that Dynamic Type and platform optical sizes work
natively. Type scale is implemented as a `typography` map of `{fontSize, lineHeight, fontWeight,
letterSpacing}` per role; text elements use `<Text role="body">`.

### 11.8 Accessibility checklist

- Every icon button has `accessibilityLabel`; cards are grouped (`accessible` + label summarizing
  state) or use explicit labels per action.
- Dynamic Type: test at default and AX2; composer and cards grow; timeline text wraps.
- Contrast: verify AA for secondary text on all surfaces (compute in tests with color utils).
- Reduce Motion: hooks read `AccessibilityInfo.isReduceMotionEnabled`; springs replaced by
  120 ms cross-fades; no shimmer (use static skeleton).
- VoiceOver focus order: Inbox → Needs you cards → Running → Recent → FAB. ApprovalSheet focuses
  title on appear and announces "Approval requested".
- Haptics respect system reduce-motion? (No — separate toggle in Settings → Appearance → Haptics.)

### 11.9 Voice input

Two options; v1 picks the least fragile:

- **Option 1 (recommended v1):** OS keyboard dictation. The composer uses the normal TextInput;
  the user taps the mic on the iOS keyboard (or Android Gboard) to dictate. Zero extra code,
  premium behaviour, no audio permissions. The composer's own mic button opens the keyboard and
  focuses input with a hint tooltip the first time ("Use the keyboard mic to dictate").
- **Option 2 (v1.1):** in-app recording via `expo-audio`/`expo-av` + on-device speech
  (iOS `SFSpeechRecognizer` via `expo-speech-recognition` community module) or server-side
  transcription on the Mac (Whisper binary, out of
  scope). Adds permissions + complexity; defer.

Reserve the `VoiceOverlay` component for Option 2; ship v1 with Option 1 and hide the custom mic
button (or make it focus the input and show a toast).

### 11.10 Notifications setup

- `expo-notifications` requests permission on first launch after pairing (explain why before the
  OS prompt with a small sheet: "Get notified when an agent needs you or finishes").
- `Notifications.getExpoPushTokenAsync({ projectId })` → `POST /v1/devices/current/push-token`.
- Foreground handler: for `needs_you` show banner + sound if enabled; `done` show nothing (subtle
  in-app toast) while foregrounded.
- Tap handler → `Linking` route to `session/<id>` and if `kind === "needsYou"` open the approval
  sheet after a 250 ms delay (after navigation).
- Note on Expo Go limits `[UNVERIFIED U7]`: push tokens in Expo Go can be restricted on newer SDKs
  (deprecated Android push in Expo Go). Plan: while developing in Expo Go, use local
  notifications + WS in-app alerts; Phase 2 includes creating a **development build** (needs
  Xcode or EAS Build cloud) if push doesn't work in Expo Go. Fallback for v1: daemon can also
  send a **Telegram bot message / ntfy** as an optional parallel channel (config
  `push.fallback: "ntfy" | "telegram" | null`) — trivial to implement, removes all push risk.

### 11.11 App performance budgets & techniques

| Metric | Budget | Technique |
|---|---|---|
| Cold start | ≤ 1.5 s to interactive inbox | Hermes engine (default), lazy route loading, no heavy libs at boot, cached sessions from MMKV/AsyncStorage? (zustand persist to AsyncStorage small snapshot) |
| Text delta render | ≤ 8 ms per frame | Streaming footer outside list, Reanimated for cursor, batched deltas |
| List scroll | 60 fps | FlashList, memoized rows (`React.memo` with id-based props), no inline closures in row items |
| Memory | ≤ 120 MB with 500 timeline items | Cap in-memory items per session (keep 300, fetch older from daemon), strip image base64 (use local cache path) |
| JS bundle | ≤ 3 MB initial | Tree-shake icons (import individual SF symbols), defer voice/Skia |
| Battery | no background timers | No polling; WS + push |

### 11.12 Testing the app

- Unit: reducer tests (pure functions from WS events → store state), formatting utils, diff
  parser, token palette key parity, guard validation.
- Component: render tests for SessionRow, ApprovalSheet states, DiffCard (react-native-testing-library
  when installed).
- Manual QA script per phase (Section 14).
- Optional E2E later with Maestro (YAML flows) once native builds exist; not required for v1.

---

## 12. Security & privacy model

### 12.1 Threat model

| Asset | Threat | Mitigation |
|---|---|---|
| Mac shell/code access (agents can execute commands and edit files) | Anyone who reaches the daemon API can run work as the user | Private overlay only (Tailscale/ZeroTier) + loopback; device token auth; never bind 0.0.0.0; pairing requires one-time code on the Mac; revoke devices |
| Device token | Phone stolen/unlocked by someone else | Token in Keychain via SecureStore; Face ID app lock; auto-lock; revoke from Mac (`cockpitd devices revoke`) |
| Approval decisions | Malicious/accidental approve of destructive command | Approval sheet shows exact command + risk chips + destructive heuristics; Face ID gate for destructive and "always"; deny-with-message; audit log; no remote "bypass permissions" |
| Agent prompts/outputs | Secrets (API keys, tokens, file contents) sent to phone/push | Push bodies generic (no content); logs redacted; audit stores command strings (local only); no third-party analytics; HTTPS only to providers; overlay encryption |
| Mac compromise | Local attacker reads sqlite/config | macOS user file permissions (0700 dirs, 0600 files); no secrets stored in sqlite except token hashes; agent credentials stay in agents' own stores |
| Network attacker on same Wi-Fi | Intercept/spoof | Overlay network provides authenticated encryption; optional pinned self-signed TLS (fp in QR) in Phase 7; reject cleartext beyond loopback |
| Malicious web page on phone | CSRF/drive-by to daemon | Daemon requires `Authorization` header (not cookies), checks `Origin` (none for native app), WS requires token; no CORS headers; loopback endpoints don't trust browser context |
| Prompt injection from agent output | Agent asks to run dangerous command and phone auto-approves | Never auto-approve; approval shows exact command; destructive heuristics highlight; agent's own sandbox modes recommended (`codex` sandbox, Claude permission modes) |

### 12.2 Network design

**Recommended: Tailscale** (install on Mac + iPhone; free personal tier). Pros: WireGuard mesh,
NAT traversal, MagicDNS (`mac.tailnet.ts.net`), stable IPs, ACLs, no open ports. **ZeroTier** is
equally valid (use `zerotier-cli listnetworks` to get the
assigned IP); if the phone already uses ZeroTier, keep it. **ngrok** is fine for a 5-minute demo
but it puts the daemon behind a public URL — do not use beyond dev with `security.allowPlainHttp`
and a throwaway token; prefer overlay.

Daemon binding rules (enforced in code):

```ts
const bindHosts = config.bind.hosts.filter(h =>
  h === "127.0.0.1" ||
  h === "::1" ||
  (config.bind.allowNonLoopback && isOverlayIp(h))  // 100.64.0.0/10 (CGNAT/Tailscale), 10.x/172.16-31.x for ZeroTier — configurable allowlist
);
if (config.bind.hosts.includes("auto:overlay")) {
  const ip = detectOverlayIp(["utun*", "feth*", "tailscale*", "zt*"]); // ifconfig parse
  if (ip) bindHosts.push(ip);
}
```

The pairing QR lists every candidate overlay address so the app can pick one that responds
(try all, first success wins, cache chosen).

### 12.3 Pairing & token lifecycle (concrete)

1. `cockpitd pair` (CLI) → checks daemon running → creates one-time secret `S` (32 random bytes
   base64url), 6-digit code `C` (for manual entry), expiry now+300 s → prints terminal QR with
   payload `cockpit://pair?host=<h1,h2>&token=<S>&code=<C>&v=1` (hosts comma-separated, includes
   loopback? no — overlay + LAN IP if user wants; default overlay only).
2. Phone scanner parses QR → shows "Pair with <Mac name>?" → `POST /v1/pair/exchange {token:S,
   code:C, deviceName, pushToken?}` to each candidate host until one answers 200.
3. Daemon validates `S` (constant-time), TTL, single use; if `pairing.requireLocalConfirm` and
   the daemon has a TTY, it asks the human `Approve pairing from "My iPhone"? [y/N]`;
   otherwise (launchd, no TTY) it accepts (the secret was only visible on the Mac terminal).
4. Daemon creates `deviceToken = base64url(randomBytes(32))`; stores `argon2id`/`bcrypt` hash
   (`Bun.password.hash`), device row; returns token + daemon info + hosts.
5. Phone stores `{daemonId, baseUrl candidates, deviceToken}` in SecureStore, sets Authorization
   header in API/WS clients, shows Inbox.
6. Auth middleware: extract Bearer token → lookup device by id prefix (token format
   `deviceId.secret`) → `Bun.password.verify(secret, hash)`; reject if revoked; update
   `last_seen_at` (throttled to 1/min). Rate-limit auth failures per IP.
7. Revoke: `DELETE /v1/devices/:id` (from phone's settings for other devices, or CLI
   `cockpitd devices revoke <id>`); closes WS sockets for that device immediately.

Token format note: to avoid hashing every request being expensive, tokens are high-entropy random
(32 bytes) — we could store a SHA-256 hash and compare with `timingSafeEqual` instead of argon2
(fast, still safe for random 256-bit secrets). Use SHA-256(token) in sqlite (no salt needed for
high-entropy random secrets) + constant-time compare. (Document decision in code.)

### 12.4 Approval safety policy

- **Risk chips computed by daemon** (shown on sheet):
  - `runs_command` for any shell/bash/exec approval.
  - `destructive` when command matches patterns: `rm -rf`, `git reset --hard`, `git push --force`,
    `sudo`, `chmod -R`, `:(){` fork bomb, `dd if=`, `mkfs`, commands piping to `sh`/`bash`
    (`curl ... | sh`), `kill -9`, writing to `/etc`, `~/.ssh`, `~/.aws`, `~/.config`, keychains,
    or paths outside the repo.
  - `writes_files` for file_change approvals and edit tools.
  - `network` when command includes curl/wget/nc/ssh/scp or permissions include network.
  - `outside_repo` when any path is outside the session cwd.
- **Face ID gate** for `destructive` and for `Allow always` (toggleable, default on).
- **"Always in repo"** semantics: only offered when the underlying agent supports persisting a
  rule (Codex `grantRoot`/permission profile; Claude allowedTools; pi extension-specific). When
  used, daemon records the scope in audit log and session state; phone shows a subtle "auto-allow
  in this repo" indicator in the session header (tap to revoke for the session).
- **Never offer** "skip all permissions" in the app.
- **Audit log entries:** `{at, deviceName, sessionId, agent, approvalKind, commandPreview (first
  200 chars), decision, resolution, durationMs}`. Stored locally; shown in Settings → Security →
  Audit log (last 50); `cockpitd audit --json` on Mac.

### 12.5 Data handling & privacy

- No analytics SDKs in the app. No crash reporting by default. No accounts.
- Outbound network connections:
  - Phone → Mac (overlay only) + Expo Push (to fetch token); push notifications flow via Expo's
    push service to APNs/FCM (payload metadata only — we send session id/repo name/kind; body
    generic; option `push.includeTitle: false` to send even less).
  - Mac daemon → agent providers (whatever the agents themselves call), Expo Push API (push
    send), nothing else. No telemetry.
- Logs: JSONL; redact Authorization headers, tokens, `api_key=...` patterns, `sk-...`,
  `ghp_...`, `AKIA...`; `util/redact.ts` unit-tested. Item outputs containing obvious secrets are
  stored as-is locally (needed for the user) but never pushed or logged.
- Data retention: events table pruned to 7 days; item outputs >30 days truncated to previews;
  transcript core kept until user deletes session on Mac. Full wipe = delete `~/.cockpit/` and
  agent session dirs as usual.

### 12.6 macOS permissions & sandbox notes

- Daemon runs as the user via launchd; no root. It needs network client/server (overlay), FS
  access to `~/.cockpit`, `~/.pi`, `~/.codex`, `~/.claude`, and repos (all user-owned files — no
  TCC prompts for those, except if repos are in iCloud Drive/Desktop/Documents: Terminal-launched
  processes inherit Full Disk/Desktop/Documents permissions; a launchd-spawned binary may need
  Full Disk Access granted in System Settings → Privacy & Security → Full Disk Access for
  `cockpitd` if it reads protected folders). Document this in the runbook.
- Agents themselves already prompt for their own macOS permissions (e.g., computer-use) on the
  Mac; Cockpit doesn't change that.
- launchd plist runs `/usr/bin/caffeinate -dims -w $$`? Simpler: `KeepAlive`, plus daemon spawns
  `caffeinate -dims` while any session is `running`/`needs_you` (and kills it when none).

---

## 13. Phased delivery plan

Estimates are focused days. Each phase ends with a **demo** and a **definition of done (DoD)**;
do not start the next phase until the DoD checkboxes pass.

### 13.0 The commit & test gate (hard rule, every phase)

**No commit is made unless all tests pass.** The gate command is `bun run gate` (which invokes
`scripts/gate.sh`, Appendix P) and it MUST run inside the git `pre-commit` hook (fast gate) and
`pre-push` hook (full gate). A commit that fails any step is rejected by the hook.

| Gate step | Command | Blocks commit? |
|---|---|---|
| Typecheck (daemon + app + protocol) | `bun run typecheck` | yes |
| Lint/format check | `bun run lint` (Biome 2.6.12) | yes |
| Unit tests | `bun test packages/daemon/test` | yes |
| Contract/fixture tests | `bun test packages/daemon/test/contract` | yes |
| Fake-agent integration tests | `bun test packages/daemon/test/integration` | yes |
| App reducer/component tests | `bun test apps/mobile` | yes |
| Coverage thresholds (Section 14.10) | `bun run coverage:check` | yes |
| Mutation tests (critical modules, Section 14.14) | `bun run mutate:check` | yes |
| Build smoke (`bun build` daemon entry) | `bun run build:check` | yes |
| Chaos + performance + live smoke (Section 14.5/14.17) | `bun run gate:full` | pre-push only |

Rules for the agent and the human alike:

- `git commit --no-verify` is **forbidden**. If the gate is slow, fix the gate (parallelize, cache
  fixtures), never bypass it.
- Tests may only be **added** (see Testing Covenant, rule 2). Existing tests are frozen once
  committed; changing one requires a standalone `test:` commit with justification and a
  replacement test, and must not bundle the production change that would benefit.
- Every bug fix includes a new regression test in the same commit (named
  `regression: <bug short description>`), added before the fix (red → green).
- Every phase's DoD below includes **"gate green; all phase tests exist and pass"** — no phase is
  complete on a red gate, a skipped test, or a missing test category from the phase table.

**Per-phase minimum test deliverables (in addition to all previous phases' tests still passing):**

| Phase | Must add |
|---|---|
| 0 | Fixture-parse tests for pi/Codex/Claude capture files; schema-inventory count assertions (110/10/88); scrub-tests (no secrets in fixtures) |
| 1 | Protocol type-guard tests; event-bus seq/ring/ordering tests; token-palette parity test; reducer tests for mock flows; design-token contrast test |
| 2 | Pairing exchange tests (TTL, reuse, wrong token, local-confirm); auth middleware tests; WS resume/replay/dedupe/backpressure tests; idempotency tests; push coalescing/quiet-hour tests |
| 3 | pi JSONL reader fuzz tests; pi-map contract tests from every pi fixture; pi integration tests with `fake-pi` (approve, deny, timeout, crash, malformed line, steer, follow-up, abort, model switch); regression tests for any bug found |
| 4 | codex-map contract tests from every Codex fixture; `fake-codex` integration tests (all 5 approval server requests + 2 legacy, `serverRequest/resolved`, interrupt/steer, token usage, error); thread/resume/fork tests |
| 5 | claude-map contract tests from every Claude fixture; `fake-claude` integration tests (text/thinking/tool_use/tool_result/result, permission allow/deny, interrupt, resume, cost); adapter option parity tests |
| 6 | Timeline reducer tests (delta accumulation, item_end authority, scroll anchor); component tests for ApprovalSheet/ToolCard/DiffCard/Composer; e2e golden-path test with all three fake agents; a11y label tests; design checklist |
| 7 | Full chaos suite (Section 14.5); security suite (Section 14.16); performance regression suite (Section 14.17); crash-recovery tests; redaction tests; mutation kill-rate check |
| 8 | Fresh-clone smoke script test (runbook dry-run), docs link check, final `bun run gate:full` on clean checkout |

### Phase 0 — Spikes & protocol capture (1.5 days)

**Tasks**

- [ ] 0.1 Create repo `~/Documents/Code/cockpit` with bun workspaces layout (Section 9.1). Copy
      this plan to `docs/COCKPIT_PLAN.md`.
- [ ] 0.2 `scripts/capture-pi.ts`: spawn `pi --mode rpc --offline`, send `get_state`,
      `get_available_models`, `get_available_thinking_levels`, `get_commands`, `get_session_stats`,
      `new_session`, `get_messages`, `set_session_name`, `abort`; record every line to
      `test/fixtures/pi/basic.jsonl`. (We already smoke-tested the first three — formalize.)
- [ ] 0.3 **Spike B (Codex)**: spawn private `codex app-server`; capture framing + `initialize`;
      `thread/start` in `/tmp/cockpit-spike`; `turn/start` harmless prompt; capture all
      notifications until `turn/completed`; trigger command approval + file-change approval and
      answer them; save fixtures `codex/*.jsonl`; run `generate-ts` into
      `packages/daemon/src/adapters/codex-gen/`.
- [ ] 0.4 **Spike C (Claude)**: run stream-json duplex session in `/tmp/cockpit-spike`; capture
      frames; test permission prompt behavior with/without TTY; install
      `@anthropic-ai/claude-agent-sdk@0.3.358` in a scratch dir; capture `canUseTool` payloads
      for Bash/Edit/AskUserQuestion; capture `claude agents --json` while a session runs; inspect
      `~/.claude/projects/*.jsonl`; save fixtures `claude/*.jsonl`. Decide Option A vs B.
- [ ] 0.5 Write `docs/PROTOCOL.md` mapping tables filled with real field names; update Appendix
      D/E notes in this plan; set decisions in Section 17.
- [ ] 0.6 Verify U7/U8 basics: `expo-notifications` token behavior in Expo Go (if phone
      available) or note to do a dev build; confirm ZeroTier IP on Mac + phone reachability with
      a `curl http://<zt-ip>:4318/health` test server.

**DoD:** all three fixtures sets exist and parse; Codex TS types generated; Claude adapter option
decided; `bun test` passes on placeholder fixtures; zero unresolved unknowns blocking Phase 3.

### Phase 1 — Repo skeleton + daemon core + design system + mock screens (2 days)

**Tasks**

- [ ] 1.1 Protocol package: `types.ts`, ids, guards; unit tests.
- [ ] 1.2 Daemon core: config load, sqlite migrations, event bus with seq + ring buffer +
      persistence, `Bun.serve` HTTP + WS skeleton, `/health`, `/v1/me`, auth middleware stub,
      pairing module + `cockpitd pair` CLI (terminal QR using `qrcode-terminal` or tiny own
      renderer).
- [ ] 1.3 App scaffold: `npx create-expo-app` (SDK 58) in `apps/mobile`, TypeScript strict,
      expo-router; add deps (Section 11.1); theme provider + tokens; base primitives
      (`Sheet`, `PressableScale`, `Skeleton`, `AgentBadge`, `StatusChip`, `SessionRow`,
      `NeedsYouCard`, `ToolCard`, `DiffCard`, `Composer`, `ApprovalSheet`, `MessageBubble`,
      `ThinkingDisclosure`, `EmptyState`, `SegmentedControl`, `Toast`, `Banner`).
- [ ] 1.4 Mock mode: `src/state/mock.ts` feeding fake sessions/events through the same reducer;
      build Inbox, Session, ApprovalSheet, New Session screens fully animated and polished with
      mock data. Run on phone via Expo Go; review against Section 4/5 checklists; iterate until it
      feels premium (the design review gate).
- [ ] 1.5 Settings skeleton + pairing scanner UI (can use mock pairing accept).

**DoD:** app runs on the phone in Expo Go, shows beautiful mock Inbox/Session/Approval/New flows
with haptics + motion; daemon starts, serves `/health`, prints a pairing QR, WS echo works from
`wscat`/Bun script; unit tests green.

### Phase 2 — Pairing, WS, push, reconnect (2 days)

**Tasks**

- [ ] 2.1 Pairing end-to-end: QR scan on phone → `POST /v1/pair/exchange` → token stored →
      Inbox loads from daemon (empty state) → `GET /v1/me` works.
- [ ] 2.2 WS client with resume/heartbeat/reconnect + reducer wired to REST hydrators; presence
      endpoint; connection banner states.
- [ ] 2.3 Push: expo-notifications setup, token registration endpoint, daemon push sender with
      coalescing + quiet hours, notification tap deep link; test with a fake event via
      `cockpitd notify-test "needs you"`. (If Expo Go push fails: implement ntfy/Telegram
      fallback now.)
- [ ] 2.4 launchd plist + `caffeinate`-while-running + log rotation; `cockpitd status`.
- [ ] 2.5 Daemon integration tests: pairing flow, auth rejection, WS resume replay, approval
      idempotency (against fake adapter).

**DoD:** phone pairs with the running daemon over ZeroTier/Tailscale; receives a test push that
opens the app to a session route; killing the daemon restarts it via launchd and the app
reconnects and resumes without losing events.

### Phase 3 — pi adapter end-to-end (3 days) — the first real vertical slice

**Tasks**

- [ ] 3.1 `adapters/pi.ts` + `pi-map.ts`: spawn child per session with flags (10.1.1); strict LF
      JSONL reader/writer; id correlation + command timeouts; stderr logging.
- [ ] 3.2 Session discovery from `~/.pi/agent/sessions` (header/metadata scan) + attach via
      `--session`; create via `--session-id`; rename via `set_session_name`; hydrate via
      `get_messages`.
- [ ] 3.3 Streaming mapping: assistant text deltas → footer; thinking; tool_call items from
      `tool_execution_start/update/end`; diff extraction from edit/apply_patch args/result (test
      with a real edit in `/tmp/cockpit-spike`); turn summary from `get_session_stats`.
- [ ] 3.4 Approvals: map `extension_ui_request` `confirm/select/input/editor` → ApprovalSheet →
      `extension_ui_response`; `notify` → toast/notice; timeout countdown; verify with a small
      test extension (write a tiny pi extension that calls `ctx.ui.confirm(...)`, install with
      `pi -e` or in `~/.pi/agent/extensions/test-approve.ts` for dev only) — this is how we test
      approvals even if user's extensions rarely prompt.
- [ ] 3.5 Composer: prompt when idle; `steer`/`follow_up` while running; `abort`; images
      (upload → prompt images) if time; queue chips from `queue_update`; model/thinking pickers
      from `get_available_models` / `get_available_thinking_levels`.
- [ ] 3.6 Handoff sheet: `pi --session <id>` command; detach/reattach.
- [ ] 3.7 Contract tests from Phase 0 fixtures + live smoke `cockpitd doctor pi`; capture
      regression fixtures.

**DoD:** you complete a real coding task from the phone using pi only: start a session in a
repo, watch streaming, expand a diff card, approve a dialog from the phone, steer mid-run, see
"done" push, and resume the same session on the laptop afterwards. Screenshot/video saved.

### Phase 4 — Codex adapter (3 days)

**Tasks**

- [ ] 4.1 `codex-rpc.ts`: spawn `codex app-server` child (or `proxy` path if needed); JSON-RPC
      framing per spike; `initialize` + `initialized`; typed wrappers generated from schema.
- [ ] 4.2 `codex-map.ts`: map notifications from Appendix D's mapped list to unified items
      (agentMessage delta → assistant text; commandExecution → bash tool card with output delta;
      fileChange → diff card from patchUpdated/completed; reasoning → thinking; plan → plan card;
      mcpToolCall → mcp card; tokenUsage → session patch; turn lifecycle → status).
- [ ] 4.3 Threads: `thread/list` for inbox/history; `thread/start`; `thread/resume`;
      `thread/name/set`; `thread/fork`; `thread/items/list` hydrate.
- [ ] 4.4 Turns: `turn/start`, `turn/steer`, `turn/interrupt`; map composer steer/follow-up and
      stop.
- [ ] 4.5 Approvals: handle the 5 server requests (10.2.3) + legacy two; respond with generated
      response builders; handle `serverRequest/resolved`; Face ID/destructive heuristics shared.
- [ ] 4.6 `codex/mcpServerStatus/list` + `model/list` for pickers/health; `account/read` for auth
      status.
- [ ] 4.7 Contract tests from Codex fixtures + live smoke `cockpitd doctor codex`.

**DoD:** same phone task as Phase 3 works with a Codex thread, including a real command approval
and a file-change approval answered from the phone; interrupting and steering work; toggling
between pi and Codex sessions in the unified Inbox is seamless.

### Phase 5 — Claude adapter (3 days)

**Tasks**

- [ ] 5.1 Implement chosen path (A: stream-json duplex or B: `claude-helper.mjs` with Agent SDK)
      behind `adapters/claude.ts`; spawn/handshake; resume via `--resume`; new via `--session-id`.
- [ ] 5.2 `claude-map.ts`: assistant text/thinking/tool_use/tool_result/result → unified items;
      tool normalization (Bash/Edit/Write/Read/Grep/Glob/WebFetch/WebSearch/Task/AskUserQuestion/
      mcp__*); diff derivation for Edit/Write/MultiEdit.
- [ ] 5.3 Approvals: `canUseTool` (or control frames) → unified Approval (command/file_change/
      question) → resolve → continue; allowAlways mapping to allowedTools where possible;
      interrupt/steer.
- [ ] 5.4 Session discovery: `claude agents --json` + history scan from `~/.claude/projects`
      (Phase 0 fixture), map into Inbox; handoff command `claude --resume <id>`.
- [ ] 5.5 Result usage/cost → session patch (contextPct if derivable; costUsd if reported).
- [ ] 5.6 Contract tests from Claude fixtures + live smoke `cockpitd doctor claude`.

**DoD:** same phone task works with Claude, including a Bash permission approval and an Edit
approval; streamed text is smooth; result cost/duration shown; resume on laptop works.

### Phase 6 — Unified inbox, polish, voice, design pass #2 (3 days)

**Tasks**

- [ ] 6.1 Inbox final: mixed agents, section rules, NeedsYou quick actions, unread dot,
      elapsed timers, cost/context chips, "external session" handling, mute.
- [ ] 6.2 Timeline polish: token-level streaming smoothness, scroll anchor + "New activity"
      pill, collapsible thinking, tool/diff card final visuals, image viewer, error cards with
      retry, turn summary footer, session header collapse animation, shared-element transition
      from inbox card.
- [ ] 6.3 Approval sheet polish: risk chips, destructive Face ID, deny-with-message, timeout
      ring, resolved row animation, quick-approve from Inbox card.
- [ ] 6.4 New Session polish: recents, repo search (local filter + daemon `/repos`), model
      picker with costs, optimistic navigation, starter prompts (recent first messages?) —
      keep minimal.
- [ ] 6.5 Voice: OS keyboard dictation hint + (optional) in-app recorder if trivial.
- [ ] 6.6 Settings complete: connection, pairing, notifications, security (audit log), agents
      health, appearance, about + diagnostics copy.
- [ ] 6.7 Design QA: run the visual checklist (Section 4), contrast check, Dynamic Type test,
      Reduce Motion test, haptics audit, spacing audit, empty/error state pass; record a 60 s
      demo video of the golden path.

**DoD:** golden path (Section 3.9) feels premium end to end on the device; three agents appear
in one inbox; no rough edges in empty/loading/error states; design checklist signed off.

### Phase 7 — Hardening, security, background, tests (2.5 days)

**Tasks**

- [ ] 7.1 Security: auth rate limiting, SHA-256 token hashing + constant-time compare, origin
      checks, bind host guard tests, TLS-pinned option (self-signed cert + fp in QR) if time,
      redaction tests, audit log UI, revoke flows.
- [ ] 7.2 Resilience: daemon crash/restart test (kill -9 mid-turn → restart → state recovers),
      adapter crash tests, orphan sweep, ws backpressure/resync, sqlite busy handling, log
      rotation.
- [ ] 7.3 Performance: measure NFRs (Section 16) on device; optimize streaming footer/list;
      bundle/profile if slow; check battery drain over 30 min foreground.
- [ ] 7.4 Tests: unit + contract + a scripted integration test (`scripts/e2e-local.ts`) that
      uses fake agent binaries (deterministic) to exercise full flows in CI-less local runs;
      `cockpitd doctor` command checks all three agents.
- [ ] 7.5 Docs: README (what/why/install/run/pair), `docs/PROTOCOL.md`, `docs/DESIGN.md`,
      troubleshooting (Full Disk Access, sleep, overlay offline, Expo Go push), security notes.
- [ ] 7.6 Optional: dev build via Expo prebuild + local Xcode (if installed later) or EAS Build
      for reliable push + standalone app icon/splash.

**DoD:** all tests green; crash-recovery demo; security checklist complete; docs written; no
known P0/P1 bugs.

### Phase 8 — Release packaging & portfolio (1 day)

**Tasks**

- [ ] 8.1 Tag `v0.1.0`; create `CHANGELOG.md`; capture final screenshots + 60–90 s demo video
      (golden path with all three agents); clean install runbook (Appendix L).
- [ ] 8.2 README hero: one-liner, 3 GIFs, architecture diagram, feature list, "what I verified"
      summary, design notes.
- [ ] 8.3 Portfolio write-up: the design system rationale, the unified event model, the three
      protocol adapters (pi RPC, Codex app-server 110/10/88, Claude stream-json/SDK), the
      approval safety model, performance numbers; publish as blog post/X thread/GitHub README.
- [ ] 8.4 Optional later: port daemon to Blood (same WS/REST protocol) as a second showcase;
      not part of v1.

**DoD:** fresh clone → `bun install` → `bun run daemon` → pair → working app, following only the
README. Demo video + written post published (or ready).

### 13.1 Weekly calendar suggestion (part-time friendly)

| Week | Work |
|---|---|
| W1 (weekend) | Phase 0 + Phase 1 (spikes by Sat, design system + mock screens by Sun) |
| W2 | Phase 2 + Phase 3 (pairing/push + pi vertical slice) |
| W3 | Phase 4 + Phase 5 (Codex + Claude adapters) |
| W4 | Phase 6 + Phase 7 + Phase 8 (polish, hardening, release) |

### 13.2 Definition of Done (project level)

1. Three agents only (pi, Codex, Claude) work end to end from the phone over a private network.
2. Approval sheet covers command, file-change, permission, and dialog kinds; destructive actions
   are labelled and Face ID gated; decisions audited.
3. App has no terminal aesthetic: only structured cards, Markdown, diff cards, calm motion, one
   accent per agent; passes the design checklist.
4. Push notifications work for needs-you and done (or the documented fallback does).
5. Daemon survives Mac reboot, daemon crash, agent crash, phone network loss; resumes cleanly.
6. Handoff commands for all three agents verified (`pi --session`, `codex resume`,
   `claude --resume`).
7. Security checklist complete: overlay-only binding, token auth, pairing QR one-time, revoke,
   redaction, no bypass-permissions.
8. README + runbook + demo video + screenshots; `cockpitd doctor` passes.
9. **Tests (owner directive):** the full automated suite (**≥ 700 checks**, Appendix O) exists and
   passes; coverage thresholds met; mutation kill-rate met; **the last commit before any release
   passed `bun run gate:full` on a clean checkout**; no test was ever weakened or skipped to get
   there (audit of test-file diffs); `bun run scan:tests` returns zero findings.

---

## 14. Testing, quality gates & TDD covenant

> **Owner directive, non-negotiable:** tests are the major focus of this project. No commit is
> made before all tests pass; tests are never changed to bypass a failure; add as many tests as
> you want. See The Testing Covenant in Section 0, the gate mechanics in 13.0, and the full policy
> below.

### 14.1 Test pyramid

| Layer | What | Tooling | Where |
|---|---|---|---|
| Unit (pure) | adapter mapping functions (`pi-map.ts`, `codex-map.ts`, `claude-map.ts`), event bus seq/ring, diffs parser, redaction, guards, formatting, risk heuristics | `bun test` | `packages/daemon/test`, app reducer tests |
| Contract (golden fixtures) | Captured real JSON/JSONL from each agent (Phase 0) replayed through adapters; assert exact unified events/items/approvals | `bun test` + `fixtures/` | daemon |
| Fake-process integration | Fake agent binaries (small Bun scripts that speak each protocol) exercised through the real adapter spawn/IO layer to test timeouts, crashes, malformed lines, approvals | `bun test` / `scripts/e2e-local.ts` | daemon |
| Daemon HTTP/WS tests | Pairing, auth, WS resume replay, idempotency, backpressure | `bun test` against in-process server | daemon |
| App unit/component | WS reducer, optimistic reconciliation, formatting, token validation | `bun test` (jest-expo or vitest config) | mobile |
| Manual device QA | Golden path, state catalogue, a11y, Dynamic Type, reduce motion, haptics | checklist (14.4) | phone |
| Live smoke per agent | `cockpitd doctor pi|codex|claude` runs version + minimal live check | CLI | Mac |

### 14.2 Fixtures to capture in Phase 0 (definition of ready)

```
packages/daemon/test/fixtures/
  pi/
    state.json              # get_state response (captured live already)
    models.json             # get_available_models response
    thinking.json           # get_available_thinking_levels response
    session-basic.jsonl     # new session + prompt + text deltas + tool exec + agent_settled
    session-approval.jsonl  # extension_ui_request confirm/select/input/editor + responses
    session-steer.jsonl     # prompt while running + steer/follow_up + queue_update
    session-error.jsonl     # provider error + auto_retry_* + final failure
  codex/
    initialize.jsonl        # framing + initialize request/response + initialized
    thread-turn.jsonl       # thread/start + turn/start + notifications + turn/completed
    approval-command.jsonl  # item/commandExecution/requestApproval + response + resolved
    approval-file.jsonl     # item/fileChange/requestApproval + response + resolved
    permissions.jsonl       # item/permissions/requestApproval + response
    user-input.jsonl        # item/tool/requestUserInput + response
    error.jsonl
  claude/
    stream-basic.jsonl      # init + user + assistant deltas + tool_use/result + result
    permissions-bash.jsonl  # Bash permission prompt path (CLI or SDK)
    permissions-edit.jsonl  # Edit approval payload
    question.jsonl          # AskUserQuestion payload
    agents-list.json        # claude agents --json output
    history-sample.jsonl    # ~/.claude/projects/... sample (trimmed, no secrets)
```

**Redaction:** every captured fixture MUST be scrubbed of API keys/tokens/personal paths before
commit (`scripts/scrub-fixtures.ts`, regex list). Fixtures are test-only and clearly marked.

### 14.3 Fake agents for deterministic integration

Write three tiny fake agent binaries in `packages/daemon/test/fakes/`:

- `fake-pi`: reads JSONL commands, replies with canned `response` records, emits scripted event
  sequences (text delta burst, tool start/end, `extension_ui_request` confirm, `agent_settled`),
  can be told via env `FAKE_SCENARIO=approval|error|slow|crash` what to do.
- `fake-codex`: speaks JSON-RPC per spike framing; emits `thread/started`, deltas,
  `item/commandExecution/requestApproval` (waits for response), `turn/completed`.
- `fake-claude`: stream-json (or helper protocol) emitting init/deltas/tool_use/permission
  request/result.

These let the entire daemon + protocol test suite run without touching real agents and let us
inject failures (malformed line, mid-turn exit, never-answered approval). Config points
`agents.<a>.binary` at the fake in tests.

### 14.4 Manual QA checklist (run before each release; ~30 min)

**Pairing & security**

- [ ] Fresh install: onboarding → scan QR → Inbox loads.
- [ ] Wrong/expired QR shows clear error.
- [ ] Revoke device from Mac → phone shows unauthenticated state and returns to onboarding.
- [ ] Daemon bound only to loopback + overlay IP (`lsof -iTCP:4318 -sTCP:LISTEN`).
- [ ] Face ID gate triggers for destructive approval and for Allow always.
- [ ] Audit log shows recent resolutions.

**Inbox**

- [ ] Needs you sorts oldest first; Running shows live elapsed; Recent collapses done/error.
- [ ] Live reorder when approval arrives while viewing inbox (haptic + glow once).
- [ ] Quick allow/deny from card works; card animates out.
- [ ] Pull-to-refresh reconciles without duplicating events.
- [ ] Offline banner appears when overlay down; cached list visible dimmed.

**Session**

- [ ] Streaming text smooth at 60 fps for a long answer (no jank, no dot blinking off-sync).
- [ ] Thinking collapses/expands; shimmer while running.
- [ ] Tool card running → success morph; duration shows; expand shows output; copy works.
- [ ] Diff card counts match; diff sheet colors +/− legible; long diffs scroll.
- [ ] Error card shows message + Retry; retry sends follow-up and clears error state.
- [ ] Steer while running shows "will steer" and the agent receives it (verify in session).
- [ ] Follow-up queues and delivers after completion.
- [ ] Stop aborts within 1 s; timeline shows aborted summary.
- [ ] Scroll up during stream shows "New activity" pill; tap returns to bottom.
- [ ] Session header collapses correctly; back swipe works.
- [ ] Resume on laptop with handoff command continues the conversation.

**Approvals**

- [ ] Command approval shows exact command, risk chips, cwd; allow once continues turn.
- [ ] File-change approval lists files + counts; expand shows diff; allow edits continues.
- [ ] Permissions approval shows readable rows.
- [ ] Select/input/editor dialogs (pi) round-trip correct values.
- [ ] Deny with message reaches the agent (tool sees denial message).
- [ ] Timeout/expiry path (fake agent) marks expired.
- [ ] Offline during approval: no auto-answer; push when back; answer applies.

**New session / repo / settings**

- [ ] New session 3-agent tiles, repo picker recents, model picker costs, start navigates
      optimistically and streams.
- [ ] Empty prompt starts idle session with composer focused.
- [ ] Settings: connection shows latency; agents health accurate; appearance theme switch;
      notifications toggles respected; diagnostics copy works.

**Accessibility/motion**

- [ ] VoiceOver reads Inbox rows and Approval sheet buttons meaningfully.
- [ ] Dynamic Type at large size doesn't clip composer or buttons.
- [ ] Reduce Motion disables springs/shimmer.
- [ ] Haptics toggle silences haptics.

### 14.5 Chaos scenarios (daemon + fake agents, automated where possible)

1. Kill daemon mid-turn (SIGKILL) → launchd restarts → phone reconnects → session shows
   "interrupted" notice with transcript intact; Reattach works (fake resumes).
2. Kill adapter child mid-turn → session error; transcript intact; Reattach available.
3. Adapter emits 10 malformed lines → daemon logs, then marks session error with notice.
4. Approval left pending → daemon restarts → approval still pending and answerable after restart
   (persisted) or clearly expired/cancelled with notice (choose: persist pending; adapter on
   restart will re-issue or cancel; document behavior — v1 marks cancelled on restart and shows
   notice; test that).
5. Phone disconnects for 2 min while 500 events occur → reconnect with resume → no gaps, no dups.
6. WS buffer overflow simulation → server sends resync_required → client refetches transcript.
7. Overlay IP changes (Wi-Fi → cellular) → app tries candidate hosts and reconnects.
8. sqlite write contention (simulate lock) → daemon retries, no data loss.

### 14.6 `cockpitd doctor`

A CLI command that:

```
$ cockpitd doctor
cockpitd 0.1.0                    ok
sqlite ~/.cockpit/state.db        ok (schema v3, 12 sessions, 2 pending approvals)
bind 127.0.0.1:4318               ok
overlay ip 100.101.102.103        ok (utun4)
pairing                           ok (0 paired devices / 1 device)
pi    1.2.0  rpc                  ok (get_state responded in 84 ms)
codex 0.178.0 app-server          ok (initialize responded; schema v2 294 files)
claude 2.1.215 stream-json        ok (init frame in 210 ms; adapter=stream-json)
push  expo                        ok (last send 2h ago, 0 failures)
```

Exit non-zero if any agent is missing/unauth so scripts can alert. Also `cockpitd doctor --json`.

---

### 14.7 The commit gate — mechanics and policy

**Rule: no commit until the whole gate is green.** The gate is a script, not a feeling. It lives at
`scripts/gate.sh` (Appendix P) and is called from git hooks:

```
.githooks/pre-commit   →  bun run gate        (fast gate, ~20–45 s warm)
.githooks/pre-push     →  bun run gate:full   (adds chaos + perf + live smoke)
```

Hook installation is part of Phase 0 (`bun run hooks:install` → `git config core.hooksPath
.githooks`). The hook scripts are committed to the repo, reviewed like code, and never edited to
skip steps. Shelling out with `--no-verify` is forbidden by policy; if a hook is broken the fix is
to fix the hook (with a test), not to bypass it.

**Fast gate steps (pre-commit, in order, fail-fast):**

1. `bun run typecheck` — `tsc --noEmit` across `packages/protocol`, `packages/daemon`,
   `apps/mobile` (TypeScript 7.1.2 verified available).
2. `bun run lint` — Biome 2.6.12 check on all source + tests (errors block, warnings block in
   changed files).
3. `bun test packages/daemon/test --bail` — unit + contract + integration tests.
4. `bun test apps/mobile --bail` — reducer/component tests (jest-expo 58.0.18 +
   @testing-library/react-native 14.2.0 once native deps are added; pure reducer tests run under
   `bun test` from day one).
5. `bun run coverage:check` — line/branch thresholds from Section 14.10.
6. `bun run mutate:check` — mutation kill-rate on critical modules (Section 14.14).
7. `bun run build:check` — `bun build packages/daemon/src/main.ts --target=bun --outdir=/tmp/cockpit-build`
   must succeed (catches unresolved imports/runtime syntax issues bun test may not).
8. `bun run scan:tests` — static scan for forbidden patterns (`.skip`, `.only`, `expect(true)`,
   disabled lint comments, empty catches in tests, TODO/FIXME in tests) — fails on any hit.

**Full gate (pre-push + release):** everything above **plus** chaos suite (14.5), performance
suite (14.17), security suite (14.16), fixture scrub check, and live smoke `cockpitd doctor`
(which may be skipped **only** on machines without the agents, via explicit env
`COCKPIT_SKIP_LIVE=1` recorded in the gate log — and never on the owner's Mac).

**Gate output** is written to `.gate/last-run.json` (git-ignored) with timestamps, counts, and
status per step; the pre-commit hook prints a one-line summary. A red gate prints the failing test
names and does not commit.

**What counts as "all tests pass":**

- Zero failing tests, zero skipped/todo tests, zero unhandled errors, zero console errors in
  component tests.
- Coverage thresholds met (14.10).
- Mutation kill-rate met (14.14).
- Typecheck + lint clean.
- No pending/only tests (scanner enforces).

---

### 14.8 Test immutability rule (never change tests to pass)

This is the owner's explicit rule and it outranks convenience:

**Allowed**

- Adding new test files and new cases anywhere (including edge cases, fuzz cases, property tests).
- Adding fixtures from real captures (after scrubbing secrets).
- Adding new assertions to a test that was authored in the *same uncommitted change* (still WIP).
- Fixing a test's own genuine typo **only** if the test has never been committed (WIP).
- Adding a new regression test that reproduces a bug before fixing it.

**Forbidden, always**

- Deleting, skipping (`.skip`, `xit`, `test.todo`), or commenting out a failing test.
- Weakening assertions (turning `toEqual` into `toBeDefined`, removing fields, `expect.anything()`
  where a value is known, `>= 0` instead of exact counts).
- Changing expected fixtures/values to match broken implementation output without independently
  verifying the value is correct (protocol fact checked against capture/docs/schema).
- Auto-accepting snapshots (`-u`) without a manual line-by-line review; snapshot updates are a
  standalone commit with `test:` prefix and explanation.
- Raising timeouts / adding retries / adding `sleep` to hide flakiness. Flaky = bug; fix root
  cause or quarantine with an issue ID (see below).
- Wrapping failing calls in `try/catch` inside tests so failures disappear.
- Changing production code and the test that guards it in the same commit when the test change
  makes the test weaker.
- Silencing TypeScript with `any`/`@ts-ignore`/`@ts-expect-error` in tests to avoid fixing types.
- Adding eslint/biome disables to test files.
- Mocking the module under test (mocks are for *external* boundaries only: process spawn, HTTP,
  clock, fs).
- Modifying `scripts/scan:tests` patterns to permit a forbidden construct.

**If a committed test is genuinely wrong** (e.g., protocol field name learned in Phase 0 was
mis-captured): make a **standalone** commit whose message starts with `test: correct <name> —
reason`, containing (a) the corrected test, (b) a reference to the captured evidence (fixture
diff/docs/schema line), and (c) no production code change. The new behavior must be re-proven by
the corrected test plus at least one new test. Never in the same commit as a feature/fix.

**Flaky test quarantine policy:** a flaky test is a P0 bug in the harness. It may be marked
quarantined only via `test.quarantine("<name>", "<issue-url>")` wrapper which still runs it in
report-only mode and fails the full gate if the quarantine is older than 7 days or untracked.
Never `.skip`.

---

### 14.9 TDD workflow & naming conventions

**Loop for every task:**

1. Write the failing test(s) first (red) — named for observable behavior, not implementation.
2. Run `bun test -t "<name>"` to watch it fail for the right reason (assert the failure message is
   the expected one, not a crash/import error).
3. Implement the minimum to pass (green).
4. Refactor with tests staying green.
5. Run the gate (pre-commit hook does it), then commit.

**Bug fix loop:** reproduce in a new test named `regression: <what broke>` (red) → fix → test
green → gate → commit (test + fix together, since the test is *added*, not changed).

**Test file placement and naming:**

| Area | Location | Naming |
|---|---|---|
| Protocol types/guards | `packages/protocol/test/*.test.ts` | `guards.test.ts`, `ids.test.ts` |
| Daemon unit | `packages/daemon/test/*.test.ts` | `events.test.ts`, `pairing.test.ts`, `redact.test.ts` |
| Adapter pure mapping | `packages/daemon/test/map/*.test.ts` | `pi-map.test.ts`, `codex-map.test.ts`, `claude-map.test.ts` |
| Contract from fixtures | `packages/daemon/test/contract/*.test.ts` | `pi-contract.test.ts`, `codex-contract.test.ts`, `claude-contract.test.ts` |
| Integration with fakes | `packages/daemon/test/integration/*.test.ts` | `pi-flow.test.ts`, `codex-flow.test.ts`, `claude-flow.test.ts`, `approvals.test.ts` |
| API/WS | `packages/daemon/test/server/*.test.ts` | `pairing-flow.test.ts`, `ws-resume.test.ts`, `rest-idempotency.test.ts` |
| Chaos | `packages/daemon/test/chaos/*.test.ts` | `restart-mid-turn.test.ts`, … |
| Security | `packages/daemon/test/security/*.test.ts` | `bind-guard.test.ts`, `auth-rate-limit.test.ts`, … |
| Performance | `packages/daemon/test/perf/*.test.ts` | `reducer-budget.test.ts`, `ws-fanout.test.ts` |
| App reducers | `apps/mobile/src/state/*.test.ts` | `inbox.test.ts`, `timeline.test.ts`, `approvals.test.ts` |
| App components | `apps/mobile/src/components/*.test.tsx` | `ApprovalSheet.test.tsx`, `ToolCard.test.tsx`, … |
| Fakes | `packages/daemon/test/fakes/*.ts` | `fake-pi.ts`, `fake-codex.ts`, `fake-claude.ts` |
| Fixtures | `packages/daemon/test/fixtures/{pi,codex,claude}/*` | `.jsonl`/`.json` captured + scrubbed |

**Test naming:** `describe("<unit>")` + `test("<behavior> — <condition>")` in plain language
("approval resolve — denies when idempotency key replays a deny"). For contract tests include the
fixture name and record index ("codex contract — item/commandExecution/requestApproval maps to
command approval with exact command (fixture approval-command #12)").

**Commit convention:** `<type>(<scope>): <summary>` where type ∈ feat|fix|test|refactor|docs|chore;
body includes `Tests: +<n> (<suites touched>)` and `Gate: green`. A commit whose diff touches a
test file must also add at least one assertion or new test case (scanner rule: "no test-only
reductions").

**AGENTS.md (repo root)** carries a short version of the covenant (Appendix P.5) so any coding
agent working in the repo is bound by it.

---

### 14.10 Coverage thresholds (enforced)

Coverage is measured with `bun test --coverage` (Bun built-in) and checked by
`scripts/coverage-check.ts` against per-directory thresholds; below threshold = gate fails.

| Area | Lines | Branches | Functions | Notes |
|---|---:|---:|---:|---|
| `packages/protocol/src` | 95% | 90% | 95% | guards/ids are small and must be total |
| `packages/daemon/src/adapters/*-map.ts` | 95% | 90% | 95% | pure mapping functions |
| `packages/daemon/src/adapters/*.ts` (IO) | 80% | 70% | 80% | spawn/parse/exit paths via fakes |
| `packages/daemon/src/events.ts`, `store.ts`, `pairing.ts`, `push.ts`, `util/*` | 90% | 85% | 90% | critical core |
| `packages/daemon/src/server.ts` | 85% | 80% | 85% | REST/WS handlers |
| `packages/daemon/src/main.ts` | 60% | — | 60% | boot wiring; covered by integration boot test |
| `apps/mobile/src/state` | 90% | 85% | 90% | reducers are pure and must be total |
| `apps/mobile/src/util` | 95% | 90% | 95% | format/diff/haptics helpers |
| `apps/mobile/src/components` | 75% | 70% | 75% | behavior + a11y props (not pixel coverage) |
| `apps/mobile/src/theme` | 100% | 100% | 100% | token parity + contrast math |
| **Whole repo minimum** | **85%** | **80%** | **85%** | hard floor in `coverage:check` |

Coverage is a floor, not a goal: untested branches for error paths are added explicitly (the
section 14.11 inventory demands negative-path tests, not just line coverage). A PR/commit that
lowers coverage of a covered file below its threshold fails the gate. Coverage report is saved to
`.gate/coverage/` and summarized in the gate log.

---

### 14.11 Test inventory summary & target counts

Full named checklist in **Appendix O**. Summary of targets before v0.1.0:

| Category | Target count | Where |
|---|---:|---|
| Protocol guards/types | 25 | `protocol/test` |
| Core utilities (jsonl, diff parser, redact, ring, ids, format, risk, diff-heuristics) | 90 | `daemon/test` |
| Event bus + store (seq, ring, persistence, replay, dedupe, migrations, retention) | 45 | `daemon/test` |
| Pairing/auth/devices | 25 | `daemon/test/server` |
| REST API (all endpoints + errors + idempotency) | 45 | `daemon/test/server` |
| WebSocket (resume, replay, resync, heartbeat, backpressure, close codes, subscriptions) | 25 | `daemon/test/server` |
| Push (coalesce, quiet hours, foreground presence, retry, fallback) | 15 | `daemon/test` |
| pi contract (fixtures) | 40 | `daemon/test/contract` |
| Codex contract (fixtures) | 45 | `daemon/test/contract` |
| Claude contract (fixtures) | 40 | `daemon/test/contract` |
| Adapter integration with fakes (approvals, steer, abort, crash, malformed, models, rename, fork, detach/reattach, images) | 70 | `daemon/test/integration` |
| Chaos/resilience | 22 | `daemon/test/chaos` |
| Security | 36 | `daemon/test/security` |
| Performance regression budgets | 12 | `daemon/test/perf` |
| App state reducers | 55 | `apps/mobile/src/state` |
| App components (incl. a11y) | 45 | `apps/mobile/src/components` |
| App util/format/diff | 25 | `apps/mobile/src/util` |
| End-to-end fake-agent golden paths (3 agents × flows) | 14 | `daemon/test/e2e` |
| Design-system tests (tokens, contrast, motion config, copy lint) | 18 | `apps/mobile/src/theme`, scripts |
| Manual device QA checklist items | 40 | Section 14.4 |
| **Automated total target** | **≥ 700 checks** | gate runs all |

---

### 14.12 Per-adapter conformance suite (C1–C24)

Every adapter (pi, Codex, Claude) MUST pass the same conformance suite, written once against the
`AgentAdapter` interface and parameterized by agent. Where an agent lacks a capability, the
capability test asserts the documented degradation (e.g., Claude `fork` returns unsupported and
the UI hides it). Implemented in `packages/daemon/test/integration/conformance.test.ts` with
`fake-*` agents + the real mapping fixtures.

| ID | Conformance requirement | Asserts |
|---|---|---|
| C1 | `health()` reports available + version with the fake binary | returns {available:true, version} |
| C2 | `health()` reports unavailable when binary path is missing | returns {available:false}, detailed error |
| C3 | `models()` returns non-empty list and thinking levels when supported | shape + at least default |
| C4 | `attach(create)` spawns/resumes and yields a session with nativeId | session_upsert event emitted |
| C5 | `attach(resume)` reattaches an existing native id | transcript hydrated via adapter |
| C6 | `send` idle prompt starts a turn | status running → done; user item echoed |
| C7 | Streaming text deltas accumulate and `item_end` is authoritative | final text equals fixture |
| C8 | Thinking deltas create/collapse a thinking item | kind=thinking, duration when given |
| C9 | Tool call lifecycle: start → update → end maps to one tool card | status transitions, durationMs, result |
| C10 | Tool error marks card error and continues the turn | isError true + no status error |
| C11 | Edit/write tool produces a normalized diff card | files, +/- counts, hunks parse |
| C12 | Approval of kind command: request → phone resolve allow → agent unblocked | approval_resolved allow_once delivered to agent |
| C13 | Approval deny stops the action; deny-with-message forwards text when supported | resolution delivered; agent sees deny |
| C14 | File-change approval maps paths and allow/deny | fileChange approval kind + files list |
| C15 | Question dialogs (select/input/editor/confirm) round-trip values | adapter response payload matches |
| C16 | `steer` while running reaches the agent (or interrupt+send fallback documented) | fake records steer/interrupt |
| C17 | `follow_up` queues and delivers after settle | order preserved |
| C18 | `abort` stops active turn promptly; status returns idle with aborted notice | <= 1 s in fake, status idle |
| C19 | Model/thinking change (if supported) persists or returns clear unsupported error | session patch / 4xx error |
| C20 | Rename (if supported) updates session title | title patch event |
| C21 | Fork/clone (if supported) yields a new session mapping to new native id | new session row |
| C22 | Unexpected child exit marks session error, cancels pending approvals, keeps transcript | status error + approval cancelled |
| C23 | Malformed protocol line does not crash adapter; after threshold marks error | process alive, notice warn |
| C24 | `handoffCommand(session)` returns the exact verified CLI command | pi/codex/claude command string |

Plus **C25–C30** (cross-adapter unified behavior, tested in e2e): mixed inbox ordering (C25),
one-owner handoff/detach (C26), push on needs-you/done (C27), transcript hydration on reconnect
(C28), approval idempotency across devices (C29), cross-session isolation (turns in session A do
not mutate B) (C30).

---

### 14.13 Property-based testing plan (fast-check 5.0.1, verified on npm)

Use `fast-check` for pure modules; each property runs ≥ 200 cases in the fast gate (configurable),
with failures shrinking and printing a reproducible seed.

| Module | Properties |
|---|---|
| `util/jsonl.ts` reader | For any JSON value sequence, writing then reading yields identical values; LF-only splitting: strings containing U+2028/U+2029 never split records; a line with CRLF is accepted; oversized line (> cap) yields a structured error not a crash; truncated final line is reported |
| `events.ts` seq allocator | Seq strictly increases for any operation sequence; replay from any seq ≤ current yields exactly the suffix with no duplicates/gaps; ring buffer never exceeds bound and drop-oldest preserves contiguity |
| timeline reducer (app) | Applying `item_start`+any interleaving of deltas+`item_end` yields the authoritative item text; `item_end` always wins; applying duplicate seq is idempotent; reordering within same seq dedupe |
| inbox ordering | `needs_you` always before `running` before recent; within needs_you sorted oldest approval first; muted/hidden never in top sections |
| `util/diff.ts` | Parsing a unified diff then re-rendering preserves line counts and per-file add/del counts; arbitrary patch text never throws (returns structured error/null) |
| `util/redact.ts` | For any string containing token patterns (`sk-`, `ghp_`, `AKIA`, `Bearer`, `api_key=`), output contains no full token and keeps surrounding text length-capped; idempotent |
| risk heuristics | Any command containing `rm -rf`, `sudo`, `curl … | sh`, `git push --force`, `mkfs`, `dd if=`, writing `/etc`, `~/.ssh` is flagged destructive; safe commands (`ls`, `git status`, `bun test`) are not destructive; `outside_repo` iff any path escapes cwd (path normalization property) |
| `pairing` tokens | Generated tokens have ≥ 256 bits entropy shape (length/charset), never collide in 10k draws, expire after TTL, single-use; wrong token is rejected constant-time path |
| `ids.ts` | Unique across 100k, URL-safe charset, stable prefix per kind |
| approval resolution | Any sequence of resolutions for one approval yields exactly one accepted resolution (first wins); subsequent returns conflict; resolution JSON round-trips |
| guards | Valid generated DaemonEvents pass; mutating any required field to wrong type fails guard without throwing |

---

### 14.14 Mutation testing (critical modules)

Coverage says tests ran code; mutation testing says tests *notice* when code is wrong. We ship a
small dependency-free mutation runner (`packages/daemon/scripts/mutate.ts`) that:

1. Copies a target source file (`*-map.ts`, `events.ts`, `pairing.ts`, `util/redact.ts`,
   `util/diff.ts`, `risk.ts`, `apps/mobile/src/state/*.ts`) to a temp workspace.
2. Applies one mutant at a time from a deterministic operator set: flip comparison operators
   (`===`↔`!==`, `<`↔`<=`), swap boolean literals, replace numeric constants (+1/−1/0), remove a
   branch condition, swap two adjacent enum/string literals, drop an awaited call in mapping
   (where safe to parse), negate `some`/`every`, invert `includes` checks, change default values.
3. Runs the relevant targeted test file(s) against the mutant (`bun test <file> --bail`).
4. A mutant is **killed** if tests fail; **survived** if tests pass (meaning tests missed it).

**Threshold:** kill rate ≥ **80%** per target module; overall ≥ 85%. The gate fails listing every
surviving mutant (file + line + operator). Surviving mutants require adding tests (never
suppressing the mutant list). Mutation runs are parallelized and cached by file hash.

Mutants are also used to prove our test suite would catch real regressions before release;
results are printed in the gate summary and stored in `.gate/mutation.json`.

---

### 14.15 Design-system, visual & accessibility tests (automated + manual)

Automated (run in fast gate):

- **Token parity test:** dark and light palettes have identical key sets; every component accesses
  colours only via semantic tokens (static scan of `apps/mobile/src` for hex literals outside
  `tokens.ts`).
- **Contrast math test:** compute WCAG contrast ratios for all semantic pairs
  (`text.primary|secondary` on `surface|surface2`, chips, diff fg on diff bg, button text on
  primary/secondary/danger) in both themes; assert AA thresholds (primary ≥ 7:1 ideally ≥ 12:1;
  secondary ≥ 4.5:1; diff/fg ≥ 4.5:1; large text ≥ 3:1). Fails on any regression.
- **Typography test:** every `typography` role has size/line/weight/tracking; all `Text` usage uses
  roles (static scan for raw fontSize in components outside primitives).
- **Motion test:** all animation presets resolve to tokens; Reduce Motion mapping exists for every
  preset (static table assertion).
- **Copy lint:** banned words in UI strings ("terminal", "ANSI", raw "stderr", error strings
  without next action) — simple list-based scan; approval copy must contain "Allow"/"Deny".
- **Component behavior tests (RN testing library):** ApprovalSheet renders exact command + risk
  chips + triggers resolve with correct payload for allow/deny/always; denies disabled while
  pending; Face ID gate path mocked; ToolCard states; DiffCard counts/hunk colors classes; Composer
  steer/follow-up toggle; NeedsYouCard quick actions; SessionRow a11y label.
- **A11y static test:** every Pressable/Button component in the component library has
  `accessibilityLabel` or `accessibilityRole` + text child (render test queries for missing props).
- **Snapshot tests (reviewed, not auto-accepted):** only for pure presentational leaf components
  (AgentBadge, StatusChip) and guarded by the immutability rule.

Manual design gate (part of Phase 6 DoD and each release):

- [ ] Run the Section 4 checklist (colours, type, spacing, motion, haptics, iconography).
- [ ] Dynamic Type at large + AX2: no clipping; composer usable.
- [ ] Reduce Motion: no springs/shimmer; timeline still legible.
- [ ] VoiceOver pass on Inbox → Approval → Session → New Session (labels, focus order).
- [ ] Tap-target audit (≥ 44 pt) via dev overlay/measure script.
- [ ] Dark + light theme screenshots of every screen; visual review signed off.
- [ ] Golden-path demo recorded (Section 3.9) with all three agents.

---

### 14.16 Security test suite (detailed list in Appendix O; summary)

- Bind guard: server refuses to listen on non-loopback/non-overlay host unless dev flag; unit-test
  the address filter with IPv4/IPv6/overlay prefixes; integration test asserts listening sockets via
  `/lsof`-equivalent check in test (or inject bind function).
- Auth: missing token → 401; malformed → 401; wrong token → 401 with rate limit after 10 tries;
  revoked device → 401 + WS closed with 4001; token hash never logged.
- Pairing: expired TTL rejected; reused token rejected; wrong code rejected; local-confirm path
  (fake TTY) requires y; single-use race (two concurrent exchanges → exactly one wins).
- Origin/CORS: no `Access-Control-Allow-Origin`; browser-like Origin rejected for state-changing
  routes; GET /health exposes no secret.
- Authorization: device A cannot resolve approval on device B's session? (All devices are trusted
  peers of the same owner by design — test documents that any paired device can resolve, and
  revoked cannot.)
- Redaction: logger redacts `Authorization`, `token`, `api_key`, `sk-`, `ghp_`, `AKIA`, cookie,
  `proj_`, `ops_`, `xoxb-`; push payload contains no command text; audit stores only 200-char
  preview.
- Destructive heuristics: table-driven tests for ≥ 30 commands (positive and negative cases).
- Approval safety: no API/UI path can set bypassPermissions; `--dangerously-skip-permissions`
  never appears in any spawn args (static scan + integration assertion on fake spawn args);
  destructive approval requires biometric flag in resolution (daemon rejects destructive allow
  without `biometric:true` when setting enabled).
- Face ID gate: app tests for locked/failed/cancelled biometric → no resolve sent.
- Rate limits: pairing exchange 5/min per IP; auth failures 10/min then 429 backoff.
- File permissions: `~/.cockpit` created 0700; state.db 0600 (test via `fs.stat`).

---

### 14.17 Performance & regression guards (automated budgets)

Tests that fail if performance degrades beyond budgets (run in full gate; micro-benchmarks in fast
gate with generous margins):

| Budget test | Assertion |
|---|---|
| Event reducer throughput | Applying 10,000 mixed DaemonEvents < 150 ms (Bun, M2 baseline recorded) |
| Delta accumulation | 5,000 text deltas into one item < 30 ms |
| WS fan-out | 1 event broadcast to 3 connected clients < 2 ms p50 (in-process fake sockets) |
| Seq+persist | persist event + ring insert < 1 ms p95 (sqlite WAL) |
| Transcript hydrate | 2,000 items serialize+send < 120 ms |
| App reducer pure apply | 1,000 events < 20 ms (bun test on mobile state package) |
| JSONL reader | 1 MB of lines parsed < 50 ms; no catastrophic splitter behavior on 1 MB single line (structured error) |
| Diff parser | 5,000-line unified diff parsed < 40 ms |
| Startup (daemon boot, 20 sessions in sqlite) | < 250 ms to `/health` ready (integration measure) |
| Memory | 100k events ring + store RSS growth < 80 MB in soak test (fake agents, 60 s) |
| App bundle | `bunx expo export --platform ios` initial bundle ≤ 3 MB (script check) |
| Cold start (manual/device) | recorded in release checklist (≤ 1.5 s target) |

Baselines are stored in `packages/daemon/test/perf/baselines.json`; CI compares with 20% tolerance
for timing tests and fails on regression beyond that. Never delete a perf test; adjust baseline
only with an explanatory commit and recorded numbers.

---

### 14.18 Fixture golden rules

1. Fixtures come from **real captures** (pi RPC, Codex app-server, Claude stream-json/SDK) — never
   invented from memory; invented fixtures are allowed only for fakes (`fake-*`), clearly labeled.
2. Every fixture is **scrubbed** by `scripts/scrub-fixtures.ts` (regex list for keys/tokens/emails/
   home paths replaced with placeholders like `<HOME>`, `<TOKEN>`); `bun run scrub:check` fails if
   a fixture matches secret patterns.
3. Fixtures are **append-only**; changing a committed fixture requires a `test:` commit with the
   new capture command + diff summary + evidence that the agent protocol changed.
4. Each fixture set has a `README.md` describing how it was captured and the agent version;
   re-capture instructions are in `scripts/capture-*.ts`.
5. Fixture parse tests assert counts of key records (e.g., "pi fixture has ≥ 3 tool_execution_end
   with durationMs") so silent truncation is caught.
6. Goldens: mapping tests compare normalized `DaemonEvent` sequences against JSON golden files in
   `test/goldens/`; updating goldens is a reviewed `test:` commit (immutability rule).

---

### 14.19 Tooling & versions (verified on npm 2027-01-01)

| Tool | Version (verified) | Use |
|---|---|---|
| `bun` | 1.3.14 (installed) | runtime + `bun test` + coverage + `bun:sqlite` |
| `node` | 26.12.0 (installed) | Claude SDK helper runtime |
| `typescript` | 7.1.2 | typecheck (`tsc --noEmit`) |
| `@biomejs/biome` | 2.6.12 | lint/format check |
| `fast-check` | 5.0.1 | property-based tests |
| `jest-expo` | 58.0.18 | component test runner for Expo app |
| `@testing-library/react-native` | 14.2.0 | component/a11y tests |
| `husky` / `lint-staged` | not needed | we use committed `.githooks/` + `core.hooksPath` (no extra deps) |
| `bun test --coverage` | built-in | coverage report (lcov + text) |

`package.json` scripts (root):

```json
{
  "scripts": {
    "typecheck": "tsc -p packages/protocol --noEmit && tsc -p packages/daemon --noEmit && tsc -p apps/mobile --noEmit",
    "lint": "biome check packages apps scripts",
    "format": "biome format --write packages apps scripts",
    "test": "bun test packages/daemon/test && bun test apps/mobile",
    "test:watch": "bun test --watch packages/daemon/test",
    "coverage": "bun test --coverage packages/daemon/test && bun test --coverage apps/mobile",
    "coverage:check": "bun run scripts/coverage-check.ts",
    "mutate:check": "bun run packages/daemon/scripts/mutate.ts --check",
    "scan:tests": "bun run scripts/scan-tests.ts",
    "build:check": "bun build packages/daemon/src/main.ts --target=bun --outdir=/tmp/cockpit-build-check",
    "gate": "bash scripts/gate.sh",
    "gate:full": "bash scripts/gate.sh --full",
    "hooks:install": "git config core.hooksPath .githooks && chmod +x .githooks/*"
  }
}
```

---

### 14.20 Forbidden bypass patterns (static-scanned by `scan:tests`)

`scripts/scan-tests.ts` fails the gate on any of these in committed test/fixture files:

| Pattern | Why |
|---|---|
| `test.skip`, `describe.skip`, `it.skip`, `xtest`, `test.todo` | Skipping a failing test |
| `.only(` | Accidentally running one test; excludes others |
| `expect(true)`, `expect(1).toBe(1)`, empty `expect()` | Vacuous assertions |
| `try { … } catch {}` in tests without `fail()` | Swallowing failures |
| `vi.mock` / `mock.module` of a file inside the module under test | Testing the mock |
| `@ts-ignore`, `@ts-expect-error`, `as any` in test files | Hiding type contracts |
| `biome-ignore` / `eslint-disable` in test files | Hiding lint |
| `setTimeout` sleeps > 50 ms or `retry` loops in tests | Flaky hiding; use fake timers/events |
| `--no-verify` in any script/alias/docs as a committed instruction | Bypass of the gate |
| Committed fixture diff that removes lines without `test:` commit | Fixture weakening |
| `process.exit(0)` in tests/preload | Hiding failure |
| timeouts raised above the harness default (5 s unit / 15 s integration) without `test.slow()` annotation + issue link | Hiding hangs |
| deleting/renaming a test in the same commit as production code change | Test tampering |

If a legitimate need arises, the fix goes in the scanner's allowlist **with a comment, a test, and
a separate `chore:` commit** — never in the commit that needs it.

---

### 14.21 "All tests pass" — the release definition

A commit is allowed only when `bun run gate` exits 0. A push is allowed only when `bun run
gate:full` exits 0. A phase is complete only when:

1. All tests from this and earlier phases exist and pass (0 fail, 0 skip, 0 only, 0 todo).
2. Coverage thresholds met (14.10).
3. Mutation kill-rate thresholds met (14.14).
4. Typecheck + lint + build clean.
5. Manual device QA items for that phase checked on the real phone.
6. No uncommitted changes; gate log from the final commit stored/verified.
7. For phases 3–5: the real-agent smoke (`cockpitd doctor`) passes against installed pi/Codex/Claude.

**Reporting:** `bun run gate` prints a summary table:

```
gate 0.1.0  (fast)                    ✔ 19.4s
  typecheck .......................... ✔
  lint ............................... ✔
  unit+contract+integration .......... ✔ 412 passed (0 failed, 0 skipped)
  app tests .......................... ✔ 118 passed
  coverage ........................... ✔ 88.4% lines / 83.1% branches (floor 85/80)
  mutation ........................... ✔ 86.2% killed (floor 80%)
  build .............................. ✔
  scan:tests ......................... ✔ 0 findings
```

If any line is red, the commit is blocked and the failing test names are printed:

```
✘ gate failed: 2 failing
  packages/daemon/test/map/pi-map.test.ts > pi-map > tool_execution_end > marks tool error
  packages/daemon/test/integration/pi-flow.test.ts > steer > delivered while streaming
```

---

---

## 15. Risks & mitigations

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---:|---:|---|
| R1 | Vendor CLI/protocol churn (pi RPC commands/field names, Codex schema version, Claude stream-json) | High | High | Pin versions in `doctor`; contract fixtures catch drift; adapters isolate mapping in pure functions; schema codegen for Codex; fail loudly with "unsupported agent version" notice; record tested versions in README; upgrade checklist |
| R2 | Codex app-server framing/handshake differs from expectation | Medium | High | Phase 0 Spike B before any Codex UI work; fallback to `codex exec` (degraded) documented; generated TS types from schema |
| R3 | Claude permission prompts not cleanly available without TTY in stream-json | Medium | High | Option B Agent SDK helper with `canUseTool` (verified SDK version available); CLI option A only for allowlist flows |
| R4 | Push notifications in Expo Go unreliable (Android/iOS SDK constraints) | Medium | Medium | Dev build via EAS/Xcode; or ntfy/Telegram bot fallback from daemon (config) — implement early in Phase 2 |
| R5 | Mac sleeps / overlay drops / phone background suspends WS | High | Medium | `caffeinate` while sessions active; launchd KeepAlive; WS resume with seq; push for needs-you (works while suspended); connection banner |
| R6 | Approval fatigue or dangerous approvals | Medium | High | Risk chips + heuristics, Face ID for destructive, deny-with-message, audit, no bypass toggles, per-repo "always" scoped + visible + revocable |
| R7 | Session opened in two places causes corruption/confusion | Medium | High | One-owner rule; warn on laptop (`cockpitd status` + docs); Handoff flow that detaches daemon child before resuming on laptop; app shows "Open on Mac" only after detach |
| R8 | Streaming text jank on low-end device | Medium | Medium | Streaming footer outside FlashList; batched deltas; Reanimated; measure on device; reduce re-renders with selectors |
| R9 | Design creep / scope creep (more agents, editors, etc.) | High | Medium | This document's "No more no less (3 agents)" freeze; phases gate; ideas go to "v2 backlog" list |
| R10 | Daemon memory growth with many long sessions | Medium | Medium | Idle detach after 6h; cap attached sessions (8); cap output bytes (64 KB); prune events 7d; ring buffer bounded |
| R11 | Security exposure (misconfigured bind 0.0.0.0, token leak) | Low | Critical | Bind guard code + tests; overlay-only default; token in Keychain; redaction; no cookies; auth rate limit; docs warning |
| R12 | macOS TCC / launchd permission issues (Full Disk Access) | Medium | Medium | Document Full Disk Access for cockpitd; `cockpitd doctor` detects EPERM on key dirs and prints instructions; testing on target Mac |
| R13 | Agent auth expiry (codex/pi/claude tokens) | Medium | Medium | Health checks (`account/read`, `pi auth`/`get_state` failure, claude stderr), Settings shows "needs login on Mac" + copy command; never silently fail |
| R14 | Time sink on visual polish | High | Medium | Timebox design pass #2 to 1.5 days; use the checklist; ship a version then iterate on real use; the mock-first Phase 1 catches quality bar early |
| R15 | iPhone vs Android dev loop mismatch (owner's device) | Low | Low | Decide device in Section 17; both work in Expo Go; push setup differs |
| R16 | `bun` runtime quirks with Node-oriented libs (SDK, ws) | Low | Medium | Claude helper runs on Node 26 child; daemon uses Bun built-ins (Bun.serve, bun:sqlite); avoid exotic deps |
| R17 | Session transcripts contain secrets shown on phone | Medium | Medium | Phone is trusted device; push payloads generic; optional blur on app switcher (expo-screen-capture in later phase); Face ID lock |

---

## 16. Metrics & performance budgets

### 16.1 Instrumentation (local only)

- Daemon logs include timing fields: `spawnMs`, `firstByteMs`, `approvalRoundTripMs`, `wsSendMs`,
  `pushSendMs`.
- App measures with `performance.now()` around: WS event → store apply → frame render (log in dev
  builds only; no analytics).
- `cockpitd stats` CLI prints counters: sessions created, events emitted, approvals
  resolved/denied, push sent/failed, avg event size, RSS.

### 16.2 Targets to verify in Phase 7

| Metric | Target | How measured |
|---|---|---|
| Prompt → first assistant delta (pi, local provider) | ≤ 1.5 s (provider dependent) | daemon log `firstByteMs` |
| WS event → phone render (Wi-Fi) | p50 ≤ 60 ms / p95 ≤ 150 ms | app dev timings |
| Approval tap → agent unblocked | ≤ 250 ms | daemon log `approvalRoundTripMs` |
| App cold start to interactive inbox | ≤ 1.5 s | dev build launch timer |
| Session screen open from push (warm) | ≤ 400 ms | app timing |
| Daemon RSS (idle, 6 sessions) | ≤ 120 MB | `cockpitd stats` |
| Daemon CPU idle | ≤ 1% | Activity Monitor / `ps` sample |
| Binary/app bundle size | initial JS ≤ 3 MB | Expo export stats |
| Battery | < 4% / 30 min foreground streaming | device battery stats |
| Approval sheet open animation | 300–380 ms settle, 60 fps | Reanimated devtools |

### 16.3 Quality metrics

- Unit test coverage of adapter mapping + reducer ≥ 85% (line coverage on those files).
- Zero unhandled promise rejections / uncaught exceptions in 30 min soak test with fake agents.
- Chaos scenarios (14.5) all pass.
- Manual QA checklist (14.4) 100% pass on device.

---

## 17. Open questions & decisions needed

| # | Decision | Options | Recommendation | Needed by |
|---|---|---|---|---|
| D1 | Owner's phone platform (iPhone or Android) | iOS / Android | iOS first (assumed iPhone; Expo covers both) | Phase 2 (push/dev build) |
| D2 | Daemon language | Bun/TypeScript (fast) vs Blood (portfolio, slower) | **Bun/TS for v1**; optional Blood port of daemon later behind same WS protocol | now |
| D3 | App stack | Expo/RN vs SwiftUI (no Xcode currently) vs PWA | **Expo/RN** | now |
| D4 | Overlay network | Tailscale (install) vs ZeroTier vs ngrok (dev only) | Use **ZeroTier** or Tailscale | Phase 2 |
| D5 | Push provider | Expo push vs ntfy vs Telegram bot | Expo push + **ntfy fallback** (5 lines) | Phase 2 |
| D6 | App name | Cockpit / Halo / Orbit / Helm / Relay | Cockpit for now | Phase 8 |
| D7 | Bundle ID | `dev.raunak.cockpit` etc. | `dev.raunak.cockpit` | Phase 8 |
| D8 | Claude adapter | CLI stream-json (A) vs Agent SDK helper (B) | Decide after Spike C; default B if A lacks permission callbacks | Phase 0 |
| D9 | Codex connection | spawn own `codex app-server` vs use existing daemon socket | **spawn own child** (lifecycle ownership); proxy only if needed | Phase 0 |
| D10 | Session ownership policy when laptop uses same session | one-owner + handoff detach vs allow both | **one-owner + handoff** | Phase 3 |
| D11 | Store approval history on restart | persist pending & re-issue vs cancel on restart | cancel pending on restart with notice (simpler, no lying) | Phase 3 |
| D12 | Whether to copy this plan into repo `docs/` | yes | copy at Phase 0 | Phase 0 |
| D13 | Voice input v1 | OS keyboard dictation vs in-app recorder | **OS keyboard dictation** v1 | Phase 6 |
| D14 | App icon/brand | design later | sketch simple 3-lobe aperture mark | Phase 1 |
| D15 | Which repos are pinned | scan `~/Documents/Code` roots | default root `~/Documents/Code` + recents | Phase 2 |
| D16 | Test gate enforcement (owner directive — decided, not open) | hooks + gate script only vs manual | **Enforced:** `core.hooksPath=.githooks`, pre-commit `bun run gate`, pre-push `bun run gate:full`; `--no-verify` forbidden | now |
| D17 | Test-change policy (owner directive — decided, not open) | allow/deny | **Tests are immutable to bypass:** only additive; corrections only in standalone `test:` commit with evidence + replacement test | now |
| D18 | Coverage + mutation thresholds (owner directive) | see Section 14.10/14.14 | **Enforced:** whole-repo floor 85% lines / 80% branches; critical modules ≥ 90–95%; mutation kill ≥ 80% per critical module | now |
| D19 | Test runner for the Expo app | `bun test` (pure reducers) + jest-expo/RNTL (components) | jest-expo 58.0.18 + @testing-library/react-native 14.2.0 for components; bun test for pure TS modules | Phase 1 |

---

## 18. Appendices

---

### Appendix A — pi RPC command reference (verified)

Source: `/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent/docs/rpc-commands.md` (installed pi 1.2.0). All commands are JSON objects written to stdin with `\n`; every command accepts optional `id`; a matching `response` repeats it.

| # | Command | Purpose (from docs) | Key fields |
|---:|---|---|---|
| 1 | `prompt` | Send user prompt; response when accepted/queued/handled | `message`, `images?`, `streamingBehavior?` (`steer`\|`followUp`) |
| 2 | `steer` | Queue a steering message while running | `message`, `images?` |
| 3 | `follow_up` | Queue a follow-up delivered after the agent finishes | `message`, `images?` |
| 4 | `abort` | Abort the current operation | — |
| 5 | `clear_queue` | Clear pending steering/follow-up messages | — |
| 6 | `new_session` | Start a new session in the same process | (see docs) |
| 7 | `get_state` | Current state: model, thinking level, session info | — (verified live) |
| 8 | `get_messages` | Transcript messages | (see docs) |
| 9 | `set_model` | Change model | provider/model pattern |
| 10 | `cycle_model` | Cycle through configured models | — |
| 11 | `get_available_models` | List models with metadata | — (verified live) |
| 12 | `set_thinking_level` | Set thinking level | `level` |
| 13 | `cycle_thinking_level` | Cycle thinking level | — |
| 14 | `get_available_thinking_levels` | List levels for current model | — (verified live: off/low/high/max for deepseek-flash) |
| 15 | `set_steering_mode` | How steering messages are processed | (see docs) |
| 16 | `set_follow_up_mode` | How follow-ups are processed | (see docs) |
| 17 | `compact` | Compact the conversation | optional instructions |
| 18 | `set_auto_compaction` | Toggle auto compaction | boolean |
| 19 | `set_auto_retry` | Toggle auto retry | boolean |
| 20 | `abort_retry` | Abort pending retry | — |
| 21 | `bash` | Run a shell command in the session (RPC power feature) | command; emits `bash_execution_update` streamed chunks; response may truncate output |
| 22 | `abort_bash` | Abort running bash command | — |
| 23 | `get_session_stats` | Session token/cost/context stats | — |
| 24 | `export_html` | Export session as HTML | — |
| 25 | `switch_session` | Switch active session (by id/path) | session id/path |
| 26 | `fork` | Fork from an earlier user message | (see docs) |
| 27 | `clone` | Clone active branch into a new session | (see docs) |
| 28 | `get_fork_messages` | List forkable messages | — |
| 29 | `get_entries` | Session entries (raw) | — |
| 30 | `get_tree` | Session tree | — |
| 31 | `get_last_assistant_text` | Last assistant response text | — |
| 32 | `set_session_name` | Rename session | `name` |
| 33 | `get_commands` | List slash commands/templates | — |
| 34 | `prompt` variants / extension commands | Messages starting with `/` run extension commands immediately (even during streaming) | — |
| 35 | (extension UI responses) | `extension_ui_response` records sent to stdin to answer dialogs | `id`, `value`\|`confirmed`\|`cancelled` |

**Framing rules (from `rpc.md`):**

1. Strict JSONL: one JSON object per line terminated by `\n` (LF).
2. Read stdout as bytes/UTF-8 and split **only on LF**; strip optional preceding `\r`.
   Do not use Node `readline` (splits on U+2028/U+2029).
3. Read stdout continuously; pi honors stdout backpressure but a stalled client can stall pi.
4. Honor stdin backpressure when writing.
5. Stdout is reserved for protocol; diagnostics go to stderr — do not parse stderr as protocol.
6. Correlate by `id`; handling is asynchronous; don't assume response order.
7. `prompt` success means accepted/queued/handled, **not** completion. Wait for `agent_settled`
   to know pi won't continue automatically (retries/compaction/queue considered).
8. Close stdin for orderly shutdown; pi disposes active runtime before exiting.

---

### Appendix B — pi JSON event reference (verified)

Source: `docs/json.md` of installed pi 1.2.0.

**Agent/turn events**

| Event | Fields | Meaning |
|---|---|---|
| `agent_start` | — | low-level agent run started |
| `agent_end` | `messages`, `willRetry` | low-level run ended (not final — retries/compaction/queue may continue) |
| `agent_settled` | `aborted` | pi will not continue automatically; `aborted: true` if aborted |
| `turn_start` | — | one assistant turn started |
| `turn_end` | `message`, `toolResults` | one assistant response + tool calls finished |

**Message events**

| Event | Fields | Meaning |
|---|---|---|
| `message_start` | `message` | message started |
| `message_update` | `usage`, `assistantMessageEvent` | streaming content-block update |
| `message_end` | `message` | authoritative final message |

`assistantMessageEvent.type` values:

| Type | Extra fields | Meaning |
|---|---|---|
| `start` | — | provider stream started (cumulative `partial` removed on wire) |
| `text_start` | `contentIndex` | text block started |
| `text_delta` | `contentIndex`, `delta` | append text |
| `text_end` | `contentIndex`, `content` | authoritative block content |
| `thinking_start` | `contentIndex` | thinking block started |
| `thinking_delta` | `contentIndex`, `delta` | append thinking |
| `thinking_end` | `contentIndex`, `content` | authoritative thinking content |
| `toolcall_start` | `contentIndex`, `id`, `toolName` | tool-call block started |
| `toolcall_delta` | `contentIndex`, `delta` | append serialized argument data |
| `toolcall_end` | `contentIndex`, `toolCall` | complete ToolCall object |
| `done` | `reason`, `message` | provider stream completed |
| `error` | `reason`, `error` | provider stream error/abort |

**Tool execution events**

| Event | Fields |
|---|---|
| `tool_execution_start` | `toolCallId`, `toolName`, `args` |
| `tool_execution_update` | `toolCallId`, `toolName`, `args`, `partialResult` |
| `tool_execution_end` | `toolCallId`, `toolName`, `result`, `isError`, `durationMs?` |

**Queue/state events**

| Event | Fields | Meaning |
|---|---|---|
| `queue_update` | `steering`, `followUp` | complete current queues |
| `entry_appended` | `entry` | extension appended custom session entry |
| `session_info_changed` | `name` | session display name changed (absent = cleared) |
| `thinking_level_changed` | `level` | active thinking level changed |

**Compaction events**

| Event | Fields |
|---|---|
| `compaction_start` | `reason: "manual" \| "threshold" \| "overflow"` |
| `compaction_end` | `reason`, `result?` `{summary, firstKeptEntryId, tokensBefore, estimatedTokensAfter, usage, details}`, `aborted`, `willRetry`, `errorMessage?` |

**Retry events**

| Event | Fields |
|---|---|
| `auto_retry_start` | `attempt`, `maxAttempts`, `delayMs`, `errorMessage` |
| `auto_retry_end` | `success`, `attempt`, `finalError?` |
| `summarization_retry_scheduled` | `attempt`, `maxAttempts`, `delayMs`, `errorMessage` |
| `summarization_retry_attempt_start` | `source` (`compaction` \| `branchSummary`), `reason?` |
| `summarization_retry_finished` | — |

**RPC-only events**

| Event | Fields | Meaning |
|---|---|---|
| `bash_execution_update` | `id?`, `delta` | one output chunk for RPC `bash` command; repeats command id if given |
| `extension_error` | `extensionPath`, `event`, `error` | extension handler threw |

**Session header/version note:** session files are JSONL; entries form a tree via `id`/`parentId`;
versions 1–3 (v3 current, auto-migrated). Entry types: `SessionHeader`, `SessionMessageEntry`,
`ModelChangeEntry`, `ThinkingLevelChangeEntry`, `UsageEntry`, `CompactionEntry`,
`ContextEditEntry`, `BranchSummaryEntry`, `CustomEntry`, `CustomMessageEntry`, `LabelEntry`,
`SessionInfoEntry`.

---

### Appendix C — pi extension-UI protocol (verified)

Source: `docs/rpc-extension-ui.md` (installed pi 1.2.0). Two categories:

- **Dialog methods** (`select`, `confirm`, `input`, `editor`): emit `extension_ui_request` on
  stdout and **block until** the client sends `extension_ui_response` on stdin with the matching
  `id`.
- **Fire-and-forget** (`notify`, `setStatus`, `setWidget`, `setTitle`, `set_editor_text`): emit
  `extension_ui_request` with no response expected.

All requests: `{ "type": "extension_ui_request", "id": "<unique>", "method": "<name>", ... }`.

**select**

```json
{"type":"extension_ui_request","id":"uuid-1","method":"select","title":"Allow dangerous command?","options":["Allow","Block"],"timeout":10000}
```

Response: `{"type":"extension_ui_response","id":"uuid-1","value":"Allow"}` or
`{"type":"extension_ui_response","id":"uuid-1","cancelled":true}`.

**confirm**

```json
{"type":"extension_ui_request","id":"uuid-2","method":"confirm","title":"Clear session?","message":"All messages will be lost.","timeout":5000}
```

Response: `{"type":"extension_ui_response","id":"uuid-2","confirmed":true}` (or `false` /
`cancelled:true`).

**input**

```json
{"type":"extension_ui_request","id":"uuid-3","method":"input","title":"Enter a value","placeholder":"type something..."}
```

Response: `{"type":"extension_ui_response","id":"uuid-3","value":"typed text"}` or cancelled.

**editor**

```json
{"type":"extension_ui_request","id":"uuid-4","method":"editor","title":"Edit some text","prefill":"Line 1\nLine 2\nLine 3"}
```

Response: `{"type":"extension_ui_response","id":"uuid-4","value":"edited text"}` or cancelled.

**notify** (no response)

```json
{"type":"extension_ui_request","id":"uuid-5","method":"notify","message":"Command blocked by user","notifyType":"warning"}
```

**setStatus**

```json
{"type":"extension_ui_request","id":"uuid-6","method":"setStatus","statusText":"..."}
```
(exact extra fields per docs; fire-and-forget)

**setWidget**, **setTitle**, **set_editor_text** — fire-and-forget; see docs. In RPC mode some
`ExtensionUIContext` methods are degraded/unsupported because they need direct terminal UI
(`ctx.mode === "rpc"`, `ctx.hasUI === true` for dialogs). Timeouts: if a dialog includes
`timeout`, the agent auto-resolves with a default when it expires; the client need not track
timeouts (we show a countdown for UX).

Cockpit mapping to `Approval` (see 10.1.6):

| Method | Approval.kind | allowAlways |
|---|---|---|
| `confirm` | `confirm` (or `command` if heuristics detect a command in title/message) | false |
| `select` | `select` (options array) | false |
| `input` | `input` | false |
| `editor` | `editor` | false |
| `notify` | notice/toast (not an approval) | — |

---

### Appendix D — Codex app-server protocol inventory (verified)

Generated on 2027-01-01 with:

```sh
codex app-server generate-json-schema --out /tmp/codex-schema
# 39 top-level schema files; v1/: 2 files; v2/: 294 files
# also available: codex app-server generate-ts --out <DIR>
```

Counts (parsed from the generated JSON Schemas):

- **110** client → server request methods (`ClientRequest.json`)
- **10** server → client request methods (`ServerRequest.json`) — the approvals/questions
- **88** server → client notification methods (`ServerNotification.json`)
- **1** client notification method (`ClientNotification.json`): `initialized`

**Key schema files seen** (top-level): `ApplyPatchApprovalParams/Response`,
`AttestationGenerateParams/Response`, `ChatgptAuthTokensRefreshParams/Response`,
`ClientNotification`, `ClientRequest`, `CommandExecutionRequestApprovalParams/Response`,
`DynamicToolCallParams/Response`, `ExecCommandApprovalParams/Response`,
`FileChangeRequestApprovalParams/Response`, `FuzzyFileSearchParams/Response`,
`FuzzyFileSearchSessionCompletedNotification`, `FuzzyFileSearchSessionUpdatedNotification`,
`JSONRPCError`, `JSONRPCErrorError`, `JSONRPCMessage`, `JSONRPCNotification`, `JSONRPCRequest`,
`JSONRPCResponse`, `McpServerElicitationRequestParams/Response`,
`PermissionsRequestApprovalParams/Response`, `RequestId`, `ServerNotification`, `ServerRequest`,
`ToolRequestUserInputParams/Response`, `codex_app_server_protocol.schemas.json`,
`codex_app_server_protocol.v2.schemas.json`, `v1/InitializeParams.json`,
`v1/InitializeResponse.json`.

**Approval params observed in schema:**

- `FileChangeRequestApprovalParams`: `{ itemId: string, threadId: string, turnId: string,
  startedAtMs: int64, grantRoot?: string|null, reason?: string|null }` (required: `itemId`,
  `startedAtMs`, `threadId`, `turnId`).
- `PermissionsRequestApprovalParams`: includes `AdditionalPermissionProfile` with
  `fileSystem: { entries?, globScanMaxDepth?, read?, write? }`, `network: { enabled? }`,
  `FileSystemAccessMode: "read" | "write" | "deny"`, `FileSystemPath` unions.
- `CommandExecutionRequestApprovalParams`: carries command/exec details + permission profile
  structures (exact serialized JSON to be captured in Spike B).

**Full method lists extracted from the generated schemas:**

```text
CLIENT REQUESTS (110)
account/gatewayOAuth/cancel
account/gatewayOAuth/login
account/gatewayOAuth/read
account/login/cancel
account/login/start
account/logout
account/rateLimitResetCredit/consume
account/rateLimits/read
account/read
account/securitySetup/read
account/sendAddCreditsNudgeEmail
account/usage/read
account/workspaceMessages/read
app/installed
app/list
app/read
command/exec
command/exec/resize
command/exec/terminate
command/exec/write
config/batchWrite
config/mcpServer/reload
config/read
config/value/write
configRequirements/read
experimentalFeature/enablement/set
experimentalFeature/list
externalAgentConfig/detect
externalAgentConfig/import
externalAgentConfig/import/readHistories
externalAgentConfig/import/recordHistory
feedback/save
feedback/upload
fs/copy
fs/createDirectory
fs/getMetadata
fs/readDirectory
fs/readFile
fs/remove
fs/unwatch
fs/watch
fs/writeFile
fuzzyFileSearch
hooks/list
initialize
marketplace/add
marketplace/remove
marketplace/upgrade
mcpServer/oauth/login
mcpServer/resource/read
mcpServer/tool/call
mcpServerStatus/list
model/list
modelProvider/capabilities/read
modelProvider/config/write
modelProvider/default/set
modelProvider/list
permissionProfile/list
plugin/install
plugin/installed
plugin/list
plugin/read
plugin/reconcile
plugin/share/checkout
plugin/share/delete
plugin/share/list
plugin/share/save
plugin/share/updateTargets
plugin/skill/read
plugin/uninstall
review/start
skills/config/write
skills/extraRoots/set
skills/list
thread/approveGuardianDeniedAction
thread/archive
thread/attachment/add
thread/attachment/list
thread/attachment/remove
thread/attachmentOwner/list
thread/compact/start
thread/delete
thread/fork
thread/goal/clear
thread/goal/get
thread/goal/set
thread/inject_items
thread/items/list
thread/list
thread/loaded/list
thread/metadata/update
thread/name/set
thread/read
thread/resume
thread/revert
thread/section/move
thread/shellCommand
thread/start
thread/turns/list
thread/unarchive
thread/unsubscribe
threadSection/create
threadSection/delete
threadSection/list
threadSection/update
turn/interrupt
turn/start
turn/steer
windowsSandbox/readiness
windowsSandbox/setupStart

SERVER REQUESTS (10)
account/chatgptAuthTokens/refresh
applyPatchApproval
attestation/generate
execCommandApproval
item/commandExecution/requestApproval
item/fileChange/requestApproval
item/permissions/requestApproval
item/tool/call
item/tool/requestUserInput
mcpServer/elicitation/request

SERVER NOTIFICATIONS (88)
account/gatewayOAuth/changed
account/login/completed
account/rateLimits/updated
account/updated
app/list/updated
autoApprovalReview/strictReviewRequired
command/exec/outputDelta
configWarning
deprecationNotice
error
externalAgentConfig/import/completed
externalAgentConfig/import/progress
fs/changed
fuzzyFileSearch/sessionCompleted
fuzzyFileSearch/sessionUpdated
guardianWarning
hook/completed
hook/started
item/agentMessage/delta
item/autoApprovalReview/completed
item/autoApprovalReview/started
item/commandExecution/outputDelta
item/commandExecution/terminalInteraction
item/completed
item/fileChange/outputDelta
item/fileChange/patchUpdated
item/mcpToolCall/progress
item/plan/delta
item/reasoning/summaryPartAdded
item/reasoning/summaryTextDelta
item/reasoning/textDelta
item/started
mcpServer/event/stream/notification
mcpServer/oauthLogin/completed
mcpServer/startupStatus/updated
model/rerouted
model/safetyBuffering/updated
model/verification
modelProvider/authRecoveryCompleted
modelProvider/authRecoveryStarted
process/exited
process/outputDelta
project/changed
remoteControl/status/changed
serverRequest/resolved
skills/changed
thread/archived
thread/attachment/updated
thread/closed
thread/compacted
thread/deleted
thread/environment/connected
thread/environment/disconnected
thread/goal/cleared
thread/goal/updated
thread/name/updated
thread/prediction/updated
thread/project/updated
thread/queue/changed
thread/readState/changed
thread/realtime/closed
thread/realtime/error
thread/realtime/item/completed
thread/realtime/item/started
thread/realtime/item/transcript/delta
thread/realtime/itemAdded
thread/realtime/outputAudio/delta
thread/realtime/sdp
thread/realtime/started
thread/realtime/transcript/delta
thread/realtime/transcript/done
thread/reverted
thread/sample/textDelta
thread/search/partial
thread/section/changed
thread/settings/updated
thread/started
thread/status/changed
thread/tokenUsage/updated
thread/unarchived
turn/completed
turn/diff/updated
turn/moderationMetadata
turn/plan/updated
turn/started
warning
windows/worldWritableWarning
windowsSandbox/setupCompleted
```

**Framing note:** JSON-RPC framing for `codex app-server` (Content-Length headers vs newline-
delimited) is `[UNVERIFIED]`; Spike B records the first bytes. The protocol uses JSON-RPC
(`JSONRPCRequest`/`JSONRPCResponse`/`JSONRPCNotification`/`JSONRPCError` schemas exist), a
client notification `initialized` after `initialize`, and request ids typed as `RequestId`.

---

### Appendix E — Claude Code CLI flags & SDK notes (verified)

Installed binary: `/opt/homebrew/bin/claude`, version `2.1.215`.

**Core non-interactive/streaming flags (from `claude --help`):**

| Flag | Notes |
|---|---|
| `-p, --print` | Print response and exit (non-interactive) |
| `--input-format <format>` | `text` (default) or `stream-json` (realtime streaming input); only with `--print` |
| `--output-format <format>` | includes `stream-json`; only with `--print` |
| `--include-partial-messages` | partial message chunks as they arrive (only with `--print` + `--output-format=stream-json`) |
| `--replay-user-messages` | re-emit user messages from stdin back on stdout for acknowledgment (only with `--input-format=stream-json` + `--output-format=stream-json`) |
| `--resume [value]` | resume conversation by session ID or picker |
| `--continue, -c` | continue most recent conversation in current directory |
| `--fork-session` | when resuming, create a new session ID instead of reusing |
| `--session-id <uuid>` | use a specific session ID (must be valid UUID) |
| `--model <model>` | model alias or full name |
| `--fallback-model <model>` | automatic fallback model(s) |
| `--permission-mode <mode>` | permission mode for the session |
| `--allowedTools, --allowed-tools <tools...>` | allowed tools allowlist |
| `--disallowedTools, --disallowed-tools <tools...>` | denylist |
| `--settings <file-or-json>` | settings JSON |
| `--mcp-config <configs...>` | MCP server configs |
| `--add-dir <directories...>` | additional directories to allow tool access |
| `--append-system-prompt <prompt>` | append to system prompt |
| `--bg, --background` | start as background agent and return immediately (manage with `claude agents`) |
| `--remote-control [name]` | start interactive session with Remote Control enabled |
| `--remote-control-session-name-prefix <prefix>` | prefix for auto-generated remote control session names (default hostname) |
| `--bare` | minimal mode (skips hooks, LSP, plugins, CLAUDE.md discovery, etc.) |
| `--dangerously-skip-permissions` | **forbidden in Cockpit** (bypasses all permission checks) |
| `--allow-dangerously-skip-permissions` | makes bypass available; also not used by Cockpit |

**Commands:**

- `claude agents [options]` — manage background agents; `--json` prints active sessions
  (interactive + background) as JSON without needing a TTY; options include `--all`, `--cwd`,
  `--model`, `--permission-mode`, `--effort`, `--mcp-config`, `--settings`, `--add-dir`,
  `--setting-sources`, `--plugin-dir`, `--agent`.
- `claude ultrareview [options] [target]` — cloud-hosted multi-agent code review (out of scope).
- `claude mcp`, `claude auth`, `claude doctor`, `claude plugin(s)`, `claude update`, `claude
  gateway`, `claude install`, `claude project`, `claude auto-mode`, `claude setup-token`.

**Agent SDK (npm):**

- `@anthropic-ai/claude-agent-sdk@0.3.358` [VERIFIED via npm view].
- Plan: Phase 0 Spike C installs it in a scratch directory and captures the message stream +
  permission callback (`canUseTool`) payloads. If the SDK is the chosen path, Cockpit ships a
  small `claude-helper.mjs` running under Node 26 (verified installed) that:
  1. reads our JSONL commands from stdin (`prompt`, `interrupt`, `setModel`, `resume`, `allowTool`),
  2. calls the SDK `query()` with `resume`, `cwd`, `model`, `permissionMode`, `mcpServers`,
     `abortController`, and a `canUseTool` callback that sends `{type:"approval_request", ...}`
     to the daemon and awaits `{type:"approval_resolve", id, decision}`,
  3. forwards SDK messages (`system/init`, `assistant`, `stream_event`, `user`, `result`) as
     JSONL to the daemon.

**Session storage on this machine (verified existence):** `~/.claude/projects/<escaped-cwd>/`
folders (e.g. `-Users-you-Documents-Code-crypt`), `~/.claude/sessions/`, `history.jsonl`,
`settings.json`, `skills/`, `tasks/`. Exact record shape captured in Spike C.

**Permission flows to verify in Spike C:**

1. `claude -p --permission-mode default` with input-format stream-json: what happens when the
   model calls Bash without allowlist? (Expect a control request frame or an auto-deny.)
2. Same with `--permission-mode acceptEdits` (auto-accept edits, still ask for Bash?).
3. Agent SDK `canUseTool(toolName, input, {signal, suggestions})` payloads for `Bash`, `Edit`,
   `AskUserQuestion`, `WebFetch`, `mcp__*`.
4. Whether `--include-partial-messages` emits `stream_event` frames with `content_block_delta`
   (`text_delta`, `input_json_delta`, `thinking_delta`).

---

### Appendix F — Unified WebSocket protocol schema

**Server → client frames** (all frames are JSON objects with `type` and (except hello/heartbeat)
`seq`):

```jsonc
// 1. On connect
{"type":"hello","seq":1234,"daemon":{"id":"d_ab12","name":"My MacBook","version":"0.1.0"},
 "agents":{"pi":{"available":true,"version":"1.2.0"},"codex":{"available":true,"version":"0.178.0"},
           "claude":{"available":true,"version":"2.1.215"}},"time":1767225600000}

// 2. Heartbeat (every 15 s)
{"type":"heartbeat","at":1767225600000}

// 3. Resync instruction (gap too large or backpressure)
{"type":"resync","fromSeq":900,"reason":"buffer_overflow"}

// 4. Session upsert (full session object as in Section 7.1)
{"seq":1235,"type":"session_upsert","session":{ /* Session */ }}

// 5. Status change
{"seq":1236,"type":"session_status","sessionId":"s_1","status":"running","lastLine":"Editing src/auth.ts…"}

// 6. Session patch (partial fields)
{"seq":1237,"type":"session_patch","sessionId":"s_1","patch":{"contextPct":12.4,"costUsd":0.14}}

// 7. Timeline item lifecycle
{"seq":1238,"type":"item_start","item":{ /* TimelineItem, status:"streaming" */ }}
{"seq":1239,"type":"item_delta","sessionId":"s_1","itemId":"i_9","channel":"text","delta":"Hello"}
{"seq":1240,"type":"item_update","sessionId":"s_1","itemId":"i_9","patch":{"status":"done"}}
{"seq":1241,"type":"item_end","sessionId":"s_1","itemId":"i_9","item":{ /* full TimelineItem */ }}

// 8. Approvals
{"seq":1242,"type":"approval_request","approval":{ /* Approval */ }}
{"seq":1243,"type":"approval_resolved","approvalId":"a_3","sessionId":"s_1",
 "resolution":{"decision":"allow_once","by":"phone","at":1767225605000}}

// 9. Removal / daemon status
{"seq":1244,"type":"session_removed","sessionId":"s_2"}
{"seq":1245,"type":"daemon_status","connected":true,"agents":{ /* AgentHealth per agent */ }}
```

**Client → server frames:**

```jsonc
{"type":"resume","lastSeq":1234}
{"type":"ping"}
{"type":"subscribe","sessionId":"s_1"}     // optional: focus (server may still send all)
{"type":"unsubscribe","sessionId":"s_1"}
{"type":"presence","foreground":true}
```

**Rules**

- `seq` is a single monotonically increasing counter per daemon covering every event (including
  session_status, item_*, approvals). `hello.seq` = last allocated seq.
- Server replays from ring buffer (5,000 events) for `resume`; if `lastSeq` older than ring
  oldest → send `resync` with `fromSeq`; client refetches `/v1/sessions` + transcript.
- Client dedupes by `seq`; ignores events for unknown session ids (fetch session on demand).
- Client must handle unknown `type` values by ignoring them (forward compatibility).
- Text deltas: client accumulates per `(sessionId,itemId,channel)`; `item_end` replaces with
  authoritative text (in case of lossy accumulation/dedup edge).
- `presence.foreground` controls push suppression; default foreground=false until client says
  true.

**Error/close codes**

| WS close code | Meaning | Client behaviour |
|---|---|---|
| 1000 | normal | reconnect with backoff |
| 4001 | unauthorized (bad/revoked token) | clear token → onboarding; show "Device revoked" |
| 4008 | policy violation (non-overlay IP) | show fatal banner with instructions |
| 1013 | try again later (server overloaded) | reconnect slower (5 s+) |
| 1001 | going away (daemon restarting) | reconnect with backoff; expect `hello` with same seq (resume) |

---

### Appendix G — SQLite schema (DDL)

```sql
PRAGMA journal_mode=WAL;
PRAGMA synchronous=NORMAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,                 -- cockpit session id, e.g. s_<nanoid>
  agent TEXT NOT NULL CHECK (agent IN ('pi','codex','claude')),
  native_id TEXT NOT NULL,             -- pi session id / codex threadId / claude session id
  title TEXT NOT NULL DEFAULT '',
  repo_path TEXT,                      -- absolute repo root (may be null)
  cwd TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'connecting'
    CHECK (status IN ('connecting','idle','running','needs_you','error','closed')),
  model TEXT,
  model_display TEXT,
  thinking TEXT,
  context_pct REAL,
  context_tokens INTEGER,
  cost_usd REAL,
  last_line TEXT,
  unread INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (agent, native_id)
);
CREATE INDEX IF NOT EXISTS idx_sessions_status ON sessions(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_repo ON sessions(repo_path, updated_at DESC);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,                 -- i_<nanoid>
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,                -- daemon seq at creation
  kind TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT,                         -- streaming | done | error
  text TEXT,                           -- accumulated text for text items
  tool_name TEXT,
  data TEXT NOT NULL,                  -- JSON: TimelineItem fields (tool/diff/image/notice/...)
  turn_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_items_session_seq ON items(session_id, seq);
CREATE INDEX IF NOT EXISTS idx_items_turn ON items(session_id, turn_id);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,                 -- a_<nanoid>
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  agent TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','resolved','expired','cancelled')),
  payload TEXT NOT NULL,               -- JSON Approval (without resolution)
  resolution TEXT,                     -- JSON ApprovalResolution
  resolved_at INTEGER,
  expires_at INTEGER,
  adapter_ref TEXT                     -- pi request id / codex JSON-RPC id / claude callback id
);
CREATE INDEX IF NOT EXISTS idx_approvals_pending ON approvals(status, created_at);

CREATE TABLE IF NOT EXISTS events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT,
  type TEXT NOT NULL,
  data TEXT NOT NULL,                  -- JSON DaemonEvent
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id, seq);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,                 -- d_<nanoid>
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL,            -- hex sha256(deviceToken)
  push_token TEXT,                     -- Expo push token
  platform TEXT,                       -- ios | android
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER,
  revoked_at INTEGER
);

CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  device_id TEXT,
  session_id TEXT,
  approval_id TEXT,
  agent TEXT,
  action TEXT NOT NULL,                -- approval_resolved | device_paired | device_revoked | session_created | ...
  payload TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit(at DESC);

CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- meta keys in kv: daemon_id, last_seq (rebuilt at boot from events), schema_version
```

**Retention jobs (run at boot and every hour):**

- `DELETE FROM events WHERE created_at < now - 7d OR seq < (max_seq - 200000)` (belt & braces;
  ring buffer covers hot resume).
- For items older than 30 days: null out bulky fields inside `data` (`tool.output`,
  `tool.resultPreview` beyond 4 KB) keeping previews.
- `audit` keep last 5,000 rows.
- `VACUUM` only on explicit `cockpitd compact-db` (avoid surprise stalls).

---

### Appendix H — launchd plist, daemon config, pairing format

#### H.1 `~/Library/LaunchAgents/dev.raunak.cockpitd.plist`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>dev.raunak.cockpitd</string>

  <key>ProgramArguments</key>
  <array>
    <string>/Users/you/.bun/bin/bun</string>
    <string>run</string>
    <string>/Users/you/Documents/Code/cockpit/packages/daemon/src/main.ts</string>
  </array>

  <key>WorkingDirectory</key>
  <string>/Users/you/Documents/Code/cockpit</string>

  <key>EnvironmentVariables</key>
  <dict>
    <key>HOME</key><string>/Users/you</string>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/Users/you/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>COCKPIT_LOG_LEVEL</key><string>info</string>
  </dict>

  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key><false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>3</integer>

  <key>StandardOutPath</key>
  <string>/Users/you/.cockpit/logs/cockpitd.stdout.log</string>
  <key>StandardErrorPath</key>
  <string>/Users/you/.cockpit/logs/cockpitd.stderr.log</string>

  <key>ProcessType</key><string>Background</string>
  <key>LowPriorityIO</key><false/>
</dict>
</plist>
```

Install / reload:

```sh
mkdir -p ~/.cockpit/logs
cp dev.raunak.cockpitd.plist ~/Library/LaunchAgents/
launchctl bootout gui/$(id -u)/dev.raunak.cockpitd 2>/dev/null || true
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/dev.raunak.cockpitd.plist
launchctl kickstart -k gui/$(id -u)/dev.raunak.cockpitd
launchctl print gui/$(id -u)/dev.raunak.cockpitd | head -20
```

Notes:

- `PATH` must include `~/.local/bin` (codex) and `/opt/homebrew/bin` (pi, claude) — verified
  binary locations: `/opt/homebrew/bin/pi`, `/opt/homebrew/bin/claude`, `~/.local/bin/codex`.
- The daemon should spawn `/usr/bin/caffeinate -dims` while any session is running/needs_you and
  kill it when idle (keep-awake policy), rather than putting caffeinate in the plist (which would
  prevent sleep forever).
- If `cockpitd` needs to read folders protected by TCC (Desktop/Documents/iCloud), grant Full
  Disk Access to `bun` or run the daemon as a signed app later; `cockpitd doctor` detects EPERM.

#### H.2 Daemon CLI surface (`cockpitd`)

```
cockpitd                 start daemon in foreground (dev) — launchd runs this
cockpitd status          print running state, pid, uptime, bind addrs, sessions, pending approvals
cockpitd pair            print pairing QR + url + 6-digit code (TTL 5 min); waits for pairing
cockpitd devices list    list paired devices (id, name, created, last seen)
cockpitd devices revoke <id>
cockpitd doctor [--json] check binaries, versions, auth, schema, port, overlay IP, push
cockpitd audit [--json] [--limit N]  recent approval/session audit entries
cockpitd notify-test "message"       send a test push to all paired devices (dev)
cockpitd handoff <sessionId>         print CLI command to continue session on the laptop,
                                     optionally --detach (kills daemon child first)
cockpitd stats           counters + RSS
cockpitd firehose        tail live events to terminal (dev debugging)
```

#### H.3 Pairing QR payload format

```
cockpit://pair?v=1&host=100.101.102.103:4318,10.147.20.5:4318&token=<43-char base64url>&code=482917&name=My-MacBook
```

- `host`: comma-separated candidate `ip:port` (overlay IPv4 first, then LAN IPv4 if config
  allows). Phone tries each in order on `/v1/pair/exchange` until one answers.
- `token`: 32 random bytes base64url (one-time, TTL 300 s, single use).
- `code`: 6-digit fallback for manual entry (ties to same pairing record; either works once).
- `name`: daemon display name (hostname-based, configurable `daemonName`).
- No TLS fingerprint in v1 (overlay encryption); v1.1 adds `fp=<sha256 cert>` when pinned TLS is
  enabled.

#### H.4 Manual pairing without camera

Phone: Settings → Pair a Mac → "Enter code" → type `code` + host (from Mac terminal line
`Pairing host: 100.101.102.103:4318 code: 482917`). Same exchange endpoint; code maps to the
one-time secret server-side.

---

### Appendix I — Design tokens JSON

`packages/…` → `apps/mobile/src/theme/tokens.ts` is generated from this JSON (or this JSON is the
single source of truth imported by TS).

```json
{
  "color": {
    "dark": {
      "bg.canvas": "#070709",
      "bg.surface": "#0E0F12",
      "bg.surface2": "#15171C",
      "bg.surface3": "#1C1F26",
      "border.hairline": "rgba(255,255,255,0.08)",
      "border.strong": "rgba(255,255,255,0.16)",
      "text.primary": "rgba(255,255,255,0.94)",
      "text.secondary": "rgba(255,255,255,0.62)",
      "text.tertiary": "rgba(255,255,255,0.38)",
      "text.onPrimary": "#0A0A0B",
      "accent.pi": "#F5B759",
      "accent.codex": "#5FE3C0",
      "accent.claude": "#E08A66",
      "status.running": "#7C8CFF",
      "status.needsYou": "#FFC53D",
      "status.done": "#54D68A",
      "status.error": "#FF6B6B",
      "primary.bg": "#FFFFFF",
      "primary.fg": "#0A0A0B",
      "secondary.bg": "#1C1F26",
      "secondary.fg": "rgba(255,255,255,0.92)",
      "danger.bg": "rgba(255,107,107,0.12)",
      "danger.fg": "#FF8A8A",
      "danger.border": "rgba(255,107,107,0.35)",
      "diff.add.bg": "rgba(84,214,138,0.14)",
      "diff.add.fg": "#8FF0B4",
      "diff.del.bg": "rgba(255,107,107,0.14)",
      "diff.del.fg": "#FFA3A3",
      "diff.ctx.fg": "rgba(255,255,255,0.55)",
      "scrim": "rgba(0,0,0,0.55)",
      "glass.tint": "rgba(14,15,18,0.72)"
    },
    "light": {
      "bg.canvas": "#F6F6F7",
      "bg.surface": "#FFFFFF",
      "bg.surface2": "#F0F0F2",
      "bg.surface3": "#E8E8EB",
      "border.hairline": "rgba(0,0,0,0.08)",
      "border.strong": "rgba(0,0,0,0.16)",
      "text.primary": "rgba(17,18,20,0.95)",
      "text.secondary": "rgba(17,18,20,0.62)",
      "text.tertiary": "rgba(17,18,20,0.40)",
      "text.onPrimary": "#FFFFFF",
      "accent.pi": "#B8791A",
      "accent.codex": "#0E8F76",
      "accent.claude": "#B85C38",
      "status.running": "#5B6BE8",
      "status.needsYou": "#B07A00",
      "status.done": "#1F9D5C",
      "status.error": "#D64545",
      "primary.bg": "#111214",
      "primary.fg": "#FFFFFF",
      "secondary.bg": "#ECECEF",
      "secondary.fg": "#111214",
      "danger.bg": "rgba(214,69,69,0.10)",
      "danger.fg": "#B93A3A",
      "danger.border": "rgba(214,69,69,0.30)",
      "diff.add.bg": "rgba(31,157,92,0.12)",
      "diff.add.fg": "#1E7F4E",
      "diff.del.bg": "rgba(214,69,69,0.10)",
      "diff.del.fg": "#B93A3A",
      "diff.ctx.fg": "rgba(17,18,20,0.55)",
      "scrim": "rgba(0,0,0,0.35)",
      "glass.tint": "rgba(255,255,255,0.72)"
    }
  },
  "space": [0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64],
  "radius": { "pill": 999, "card": 20, "cardSmall": 14, "sheet": 28, "code": 12, "input": 18 },
  "typography": {
    "largeTitle": { "size": 30, "line": 34, "weight": "700", "tracking": -0.4 },
    "title2":     { "size": 20, "line": 24, "weight": "600", "tracking": -0.2 },
    "body":       { "size": 16, "line": 23, "weight": "400", "tracking": -0.1 },
    "bodyStrong": { "size": 16, "line": 23, "weight": "600", "tracking": -0.1 },
    "caption":    { "size": 12.5, "line": 16, "weight": "500", "tracking": 0.1 },
    "chip":       { "size": 12, "line": 14, "weight": "600", "tracking": 0.2 },
    "button":     { "size": 16, "line": 20, "weight": "600", "tracking": 0 },
    "code":       { "size": 13, "line": 19, "weight": "400", "family": "mono" },
    "codeSmall":  { "size": 12, "line": 17, "weight": "400", "family": "mono" }
  },
  "motion": {
    "spring": { "damping": 0.86, "stiffness": 220, "mass": 1 },
    "sheet":  { "damping": 0.88, "stiffness": 240, "mass": 1 },
    "quick":  { "durationMs": 180, "easing": "easeOut" },
    "standard": { "durationMs": 240, "easing": "easeOut" }
  },
  "haptics": {
    "send": "selection",
    "approvalArrive": "notificationWarning",
    "allow": "impactMedium",
    "deny": "impactLight",
    "stop": "impactHeavy",
    "done": "notificationSuccess",
    "error": "notificationError"
  }
}
```

**Contrast check reminder (do in tests):** `text.secondary` on `bg.surface` ≥ 4.5:1 in both themes;
`text.tertiary` only for non-essential hints (≥ 3:1); chips use tinted fill + full-colour label
(≥ 4.5:1).

---

### Appendix J — Sample fixtures (pi, Codex, unified WS frames)

#### J.1 pi `get_state` response captured live (trimmed)

```json
{
  "id": "1",
  "type": "response",
  "command": "get_state",
  "success": true,
  "data": {
    "model": {
      "id": "deepseek-flash",
      "name": "DeepSeek V4.1 Flash",
      "api": "openai-completions",
      "baseUrl": "https://api.deepseek.com",
      "provider": "deepseek",
      "reasoning": true,
      "thinkingLevelMap": { "minimal": null, "low": "low", "medium": null, "high": "high", "max": "max" },
      "input": ["text", "image"],
      "cost": { "input": 0.3, "output": 1.2, "cacheRead": 0.006, "cacheWrite": 0 },
      "contextWindow": 100000
    }
  }
}
```

#### J.2 pi `get_available_models` (trimmed to one model of the returned list)

```json
{
  "id": "2",
  "type": "response",
  "command": "get_available_models",
  "success": true,
  "data": {
    "models": [
      {
        "id": "claude-fable-5",
        "name": "Claude Fable 5",
        "api": "anthropic-messages",
        "provider": "anthropic",
        "baseUrl": "https://api.anthropic.com",
        "reasoning": true,
        "input": ["text", "image"],
        "cost": { "input": 10, "output": 50, "cacheRead": 1, "cacheWrite": 12.5 },
        "contextWindow": 1000000,
        "maxTokens": 128000,
        "compat": { "supportsMidConvoSystemMessages": true, "supportsMidConvoToolChan…": true }
      }
    ]
  }
}
```

#### J.3 pi `get_available_thinking_levels`

```json
{"id":"3","type":"response","command":"get_available_thinking_levels","success":true,
 "data":{"levels":["off","low","high","max"]}}
```

#### J.4 pi streaming `message_update` examples (documented shape)

```json
{"type":"message_update","usage":{"input":1200,"output":14},"assistantMessageEvent":{"type":"text_delta","contentIndex":0,"delta":"I'll inspect"}}
{"type":"message_update","assistantMessageEvent":{"type":"thinking_delta","contentIndex":0,"delta":"The user wants…"}}
{"type":"message_update","assistantMessageEvent":{"type":"toolcall_start","contentIndex":1,"id":"call_1","toolName":"edit"}}
{"type":"tool_execution_start","toolCallId":"call_1","toolName":"edit","args":{"path":"src/auth.ts"}}
{"type":"tool_execution_end","toolCallId":"call_1","toolName":"edit","result":{"ok":true},"isError":false,"durationMs":42}
{"type":"turn_end","message":{"role":"assistant"},"toolResults":[]}
{"type":"agent_settled","aborted":false}
```

#### J.5 Codex: server request shapes (verified field subsets from generated schemas)

```json
// item/fileChange/requestApproval params (schema fields)
{
  "itemId": "item_42",
  "threadId": "thr_abc",
  "turnId": "turn_7",
  "startedAtMs": 1767225600123,
  "grantRoot": "/Users/you/Documents/Code/crypt",
  "reason": "apply patch to 2 files"
}

// item/permissions/requestApproval params (schema subset)
{
  "threadId": "thr_abc",
  "turnId": "turn_8",
  "itemId": "item_43",
  "profiles": [
    {
      "fileSystem": { "entries": [ { "path": "/Users/you/Documents/Code/crypt", "access": "write" } ] },
      "network": { "enabled": true }
    }
  ]
}

// illustrative notification shapes (keys from schema; exact nesting captured in Spike B)
{"method":"item/agentMessage/delta","params":{"threadId":"thr_abc","turnId":"turn_7","itemId":"item_44","delta":"I'll fix"}}
{"method":"turn/completed","params":{"threadId":"thr_abc","turnId":"turn_7"}}
```

> NOTE: the illustrative notification frames above show the method names verified from the
> schema; exact `params` nesting will be frozen from Spike B captures and `codex-map.ts` tests.

#### J.6 Unified WS frames: a full mini-flow

```jsonc
// phone connects
→ {"type":"resume","lastSeq":0}
← {"type":"hello","seq":10,"daemon":{"id":"d_1","name":"My MacBook","version":"0.1.0"},"agents":{...}}
← {"seq":1,"type":"session_upsert","session":{"id":"s_1","agent":"pi","nativeId":"9b1c…","title":"Fix auth","status":"idle","cwd":"/Users/…/crypt","createdAt":1767225600000,"updatedAt":1767225600000}}
// phone posts prompt via REST (not WS) → daemon broadcasts:
← {"seq":2,"type":"session_status","sessionId":"s_1","status":"running","lastLine":"Thinking…"}
← {"seq":3,"type":"item_start","item":{"id":"i_1","sessionId":"s_1","seq":3,"kind":"user_message","createdAt":1767225601000,"text":"Fix the auth bug"}}
← {"seq":4,"type":"item_end","sessionId":"s_1","itemId":"i_1","item":{...}}
← {"seq":5,"type":"item_start","item":{"id":"i_2","sessionId":"s_1","seq":5,"kind":"assistant_text","createdAt":1767225601200,"status":"streaming","text":""}}
← {"seq":6,"type":"item_delta","sessionId":"s_1","itemId":"i_2","channel":"text","delta":"I'll look at "}
← {"seq":7,"type":"item_delta","sessionId":"s_1","itemId":"i_2","channel":"text","delta":"src/auth.ts"}
← {"seq":8,"type":"item_start","item":{"id":"i_3","sessionId":"s_1","seq":8,"kind":"tool_call","createdAt":1767225602000,"status":"streaming","tool":{"callId":"call_1","name":"edit","title":"Editing src/auth.ts","subtitle":"src/auth.ts"}}}
← {"seq":9,"type":"approval_request","approval":{"id":"a_1","sessionId":"s_1","agent":"codex","createdAt":1767225602100,"kind":"command","title":"Run tests?","command":"bun test","risk":["runs_command"],"status":"pending","allowAlways":true}}
// phone answers via REST POST /v1/approvals/a_1/resolve
← {"seq":10,"type":"approval_resolved","approvalId":"a_1","sessionId":"s_1","resolution":{"decision":"allow_once","by":"phone","at":1767225602500}}
← {"seq":11,"type":"item_end","sessionId":"s_1","itemId":"i_3","item":{...diff card...}}
← {"seq":12,"type":"item_end","sessionId":"s_1","itemId":"i_2","item":{...}}
← {"seq":13,"type":"item_start","item":{"id":"i_4","sessionId":"s_1","seq":13,"kind":"turn_summary","createdAt":1767225604000,"notice":{"code":"completed","text":"Completed · 2m 14s · $0.14","severity":"info"}}}
← {"seq":14,"type":"session_status","sessionId":"s_1","status":"idle"}
```

---

### Appendix K — Verification log (commands run + outputs)

All commands were run on 2027-01-01 on the target MacBook (Apple silicon,
macOS 15).

| # | Command (abridged) | Result |
|---:|---|---|
| 1 | `sw_vers` | macOS 15 |
| 2 | `uname -m` / `sysctl -n machdep.cpu.brand_string` | `arm64` |
| 3 | `which pi codex claude opencode` | `/opt/homebrew/bin/pi`, `~/.local/bin/codex`, `/opt/homebrew/bin/claude`, `~/.opencode/bin/opencode` |
| 4 | `pi --version` | `1.2.0` |
| 5 | `codex --version` | `codex-cli 0.178.0` |
| 6 | `claude --version` | `2.1.215 (Claude Code)` |
| 7 | `opencode --version` | `1.17.9` (out of scope) |
| 8 | `pi --help` | Confirmed `--mode text\|json\|rpc`, `--print/-p`, `--session`, `--session-id`, `--session-dir`, `--resume`, `--continue`, `--fork`, `--name`, `--thinking`, `--model`, `--provider`, `--approve`, `--offline`, extensions/MCP/skills flags |
| 9 | `pi --mode rpc --no-session --offline` smoke test (Python driver) | Responses: `get_state` success (model deepseek-flash, contextWindow 100000), `get_available_models` success (list incl. claude-fable-5, 1M ctx, costs), `get_available_thinking_levels` success (`["off","low","high","max"]`) |
| 10 | Read `docs/rpc.md`, `docs/rpc-commands.md`, `docs/json.md`, `docs/rpc-extension-ui.md`, `docs/session-format.md`, `docs/sdk.md`, `docs/sessions.md` under installed pi package | Confirmed protocol details, 35 commands, event list, dialog/fire-and-forget methods, session JSONL layout/versions |
| 11 | `pi list` | Lists installed packages and local extensions (names omitted) |
| 12 | `codex --help` | Subcommands incl. `app-server`, `remote-control`, `exec`, `queue`, `resume`, `fork`, `agents`, `archive`, `delete`, `uniarchive`, `exec-server`, `review`, `mcp`, `plugin`, `sandbox`, `doctor`, `features` |
| 13 | `codex remote-control --help` / `pair --help` | `start`, `stop`, `pair` ("Create and print a short-lived manual pairing code"), `--json`, `--no-daemon` |
| 14 | `codex app-server --help` | `daemon`, `proxy` ("Proxy stdio bytes to the running app-server control socket"), `generate-ts`, `generate-json-schema` |
| 15 | `codex app-server generate-json-schema --out /tmp/codex-schema` | 39 top-level JSON schema files; `v1/` 2 files; `v2/` 294 files |
| 16 | Parse schemas | ClientRequest: 110 methods; ServerRequest: 10 methods; ServerNotification: 88 methods; ClientNotification: 1 (`initialized`) |
| 17 | Inspect Codex approval schemas | `FileChangeRequestApprovalParams` fields confirmed; `PermissionsRequestApprovalParams` with FS/network permission structs; `CommandExecutionRequestApprovalParams` present |
| 18 | `ls ~/.codex` | `app-server-control/` (control socket symlink), `app-server-daemon/` (pid/locks), `sessions/` (2026, 2027), `state_5.sqlite`, `thread_history_1.sqlite`, `session_index.jsonl`, `config.toml`, `auth.json`, `queue_1.sqlite`, … |
| 20 | `claude --help` | Confirmed `-p/--print`, `--input-format stream-json`, `--output-format stream-json`, `--include-partial-messages`, `--replay-user-messages`, `--resume`, `--fork-session`, `--session-id`, `--bg`, `--remote-control [name]`, `--permission-mode`, `--allowedTools`, `--disallowedTools`, `--mcp-config`, `--settings`, `--add-dir`, `--model`, `--fallback-model`, `agents` command |
| 21 | `claude agents --help` | Confirmed `--json` lists active sessions without TTY; dispatch options |
| 22 | `claude agents --json` | Returned `[]` (no active sessions at time of check) |
| 23 | `ls ~/.claude` and `~/.claude/projects` | Found project session folders (e.g. `-Users-you-Documents-Code-crypt`), `sessions/`, `settings.json`, `skills/`, `tasks/`, `history.jsonl` |
| 24 | `ls ~/.pi/agent/sessions` | Session folders are named after the escaped project path (e.g. `--Users-you-Documents-Code-crypt--`) |
| 25 | `npm view` for packages in Section 2.6 | Versions confirmed (expo 58.1.5, expo-router 58.1.2, react-native 0.89.1, react-native-reanimated 4.9.0, @shopify/flash-list 2.3.3, expo-notifications 58.1.12, expo-haptics 58.0.8, expo-blur 58.0.7, expo-secure-store 58.0.4, expo-image 58.0.19, expo-file-system 58.0.18, expo-clipboard 58.0.4, expo-linking 58.0.18, expo-speech 58.0.4, expo-glass-effect 58.0.6, @tanstack/react-query 5.109.0, zustand 5.1.1, @anthropic-ai/claude-agent-sdk 0.3.358, @earendil-works/pi-coding-agent 1.12.0) |
| 26 | `node -v` / `bun -v` | v26.12.0 / 1.3.14 |
| 27 | `bun -e 'import {Database} from "bun:sqlite" …'` | `bun:sqlite ok 1.3.14` |
| 28 | `xcodebuild -version` | Error: active developer dir is CommandLineTools (no full Xcode); `swift --version` 6.1.2 CLI available; `xcrun simctl` unavailable |
| 32 | Web research (external docs, not local) | Confirmed official Claude Code Remote Control docs exist (claude.com/docs/en/remote-control, /mobile), `claude remote-control`/`/rc`/`/mobile`; Codex remote-control guides + OpenAI issue #44762; community tools (Agents Away, HAPI, Temmo, Agentman, PocketDesk, pairfob, pi-web, pi-remote, pi-phone, pi-remote-control) exist — motivational context only, not a blocker |

**What is explicitly NOT yet verified** (spikes in Phase 0):

- Codex app-server JSON-RPC framing details + `initialize`/`thread/start`/`turn/start` live
  frames + approval request/response round-trip.
- Claude stream-json message schema; permission prompt behaviour without TTY; SDK `canUseTool`
  payloads; history JSONL shape; `claude agents --json` shape for a running session.
- pi: exact `SessionHeader` JSON field names; dialog request while client offline; error event
  shapes from a real provider failure; `fork`/`clone` response payloads.
- Expo Go push token availability on the owner's phone (U7); overlay IP detection on this Mac
  with ZeroTier (U8).

---

### Appendix L — Build runbook (from zero to running)

#### L.1 Prerequisites (already present unless noted)

```sh
# verify tools
node -v            # v26.12.0
bun -v             # 1.3.14
pi --version       # 1.2.0
codex --version    # 0.178.0
claude --version   # 2.1.215
# overlay network: install ZeroTier (join your network) OR Tailscale on Mac+phone
# phone: install Expo Go (App Store / Play) for Phase 1–6 dev; dev build later for push
```

#### L.2 Scaffold

```sh
mkdir -p ~/Documents/Code/cockpit && cd ~/Documents/Code/cockpit
git init
bun init -y
# root package.json: workspaces ["packages/*", "apps/*"], scripts:
#   "dev": "bun run --cwd packages/daemon dev & bun run --cwd apps/mobile start",
#   "daemon": "bun run packages/daemon/src/main.ts",
#   "test": "bun test packages/daemon/test apps/mobile/src/**/*.test.ts",
#   "gen:codex": "bun run scripts/gen-codex-types.ts"
mkdir -p packages/protocol/src packages/daemon/src/adapters packages/daemon/test/fixtures \
         packages/daemon/test/fakes packages/daemon/scripts apps/mobile scripts docs
cp ~/Documents/Code/cockpit/COCKPIT_PLAN.md docs/COCKPIT_PLAN.md
```

`packages/protocol/package.json`:

```json
{ "name": "@cockpit/protocol", "version": "0.1.0", "type": "module", "main": "src/types.ts" }
```

`packages/daemon/package.json`:

```json
{
  "name": "@cockpit/daemon", "version": "0.1.0", "type": "module",
  "scripts": {
    "dev": "bun --watch run src/main.ts",
    "start": "bun run src/main.ts",
    "test": "bun test",
    "gen:codex": "bun run scripts/gen-codex-types.ts"
  },
  "dependencies": {
    "@cockpit/protocol": "workspace:*"
  }
}
```

#### L.3 Phase 0 capture commands (exact)

**pi smoke (already verified; formalize as script):**

```sh
cd /tmp && printf '%s\n' \
  '{"id":"1","type":"get_state"}' \
  '{"id":"2","type":"get_available_models"}' \
  '{"id":"3","type":"get_available_thinking_levels"}' \
| pi --mode rpc --no-session --offline | head -c 4000
```

**Codex spike (to run in Phase 0):**

```sh
# 1. generate types + schema into the repo
codex app-server generate-json-schema --out /tmp/codex-schema
codex app-server generate-ts --out packages/daemon/src/adapters/codex-gen
# 2. spawn a private server and observe framing
(printf '' ; sleep 2) | codex app-server 2> /tmp/codex-appserver.err | tee /tmp/codex-first-bytes.bin | head -c 400 | xxd | head -20
# 3. use the daemon proxy or direct stdio with a small TS driver (scripts/capture-codex.ts)
#    to: initialize → initialized → thread/start → turn/start → capture notifications
#    → trigger command approval → respond → capture turn/completed
```

**Claude spike (to run in Phase 0):**

```sh
cd /tmp && mkdir -p cockpit-spike && cd cockpit-spike
echo "hello" > note.txt
claude -p \
  --input-format stream-json --output-format stream-json \
  --include-partial-messages --replay-user-messages \
  --permission-mode default \
  > /tmp/claude-stream.jsonl 2> /tmp/claude-stream.err <<'EOF'
{"type":"user","message":{"role":"user","content":[{"type":"text","text":"Read note.txt and add a line to it"}]}}
EOF
# capture frames; then repeat with the Agent SDK helper for canUseTool payloads
npm init -y && npm i @anthropic-ai/claude-agent-sdk@0.3.358
# write scripts/capture-claude-sdk.mjs: query() with canUseTool logging → resolve allow/deny
```

#### L.4 Daily dev loop

```sh
# terminal 1: daemon (watches files)
cd ~/Documents/Code/cockpit && bun run daemon
# terminal 2: app in Expo Go
cd apps/mobile && bunx expo start
# phone: scan Expo Go QR (same Wi-Fi as Mac or use tunnel mode)
# pair: in another terminal
cockpitd pair    # scan QR from app Settings → Pair a Mac
# tests
bun test
```

#### L.5 Install as background service

```sh
cp scripts/dev.raunak.cockpitd.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/dev.raunak.cockpitd.plist
cockpitd status
curl -s http://127.0.0.1:4318/health
```

#### L.6 Making a standalone app build (when Expo Go limits are hit)

- Install Xcode (App Store) or use EAS Build cloud (no Xcode needed): `bunx eas build -p ios
  --profile development`; install dev build on device; push tokens now work reliably; custom icon
  and splash; no Expo Go branding.
- Later `--profile production` for a standalone install on your own device (needs Apple
  Developer account for ad-hoc/TestFlight; or run on simulator if you add Xcode).

---

### Appendix M — Glossary

| Term | Meaning |
|---|---|
| **pi** | Earendil Works coding agent (`pi` CLI, RPC mode, extensions, sessions as JSONL trees). |
| **Codex** | OpenAI Codex CLI (`codex`), with `app-server` JSON-RPC daemon and threads/turns/items. |
| **Claude** | Anthropic Claude Code CLI (`claude`), stream-json headless mode, background agents, Agent SDK. |
| **Adapter** | Daemon module translating one agent's native protocol into Cockpit's unified model. |
| **Session** | A persistent conversation with one agent in one repo; has a Cockpit id + native id. |
| **Thread** | Codex's term for session. |
| **Turn** | One user prompt and the agent's work until settled/completed. |
| **Item** | One thing on the timeline (message, tool card, diff, thinking, notice, approval record). |
| **Approval** | A pending decision the agent is blocked on (command, file change, permissions, dialog). |
| **Needs you** | Aggregate status: some session/approval requires the human. |
| **Overlay network** | Private encrypted mesh (Tailscale/ZeroTier) connecting phone and Mac. |
| **Pairing** | One-time QR/code exchange that issues a long-lived device token. |
| **Pairing token** | One-time 32-byte secret in the QR; exchanged once for a device token. |
| **Device token** | Long-lived bearer credential stored on the phone (Keychain) and hashed on the Mac. |
| **DAP** | Debug Adapter Protocol (not used here; listed to avoid confusion with "adapter"). |
| **WS / seq** | WebSocket event stream; `seq` is the daemon-global monotonic event number for resume/dedupe. |
| **Resync** | Recovery path when a client's `lastSeq` is older than the replay ring buffer. |
| **Handoff** | Detaching daemon-owned session and resuming it on the laptop CLI with the same native id. |
| **RPC mode (pi)** | `pi --mode rpc`: JSONL command/event protocol over stdin/stdout (32+ commands). |
| **Stream-json (Claude)** | `claude -p --input-format stream-json --output-format stream-json`: JSONL duplex. |
| **app-server (Codex)** | `codex app-server`: JSON-RPC server (110 client methods / 10 server requests / 88 notifications). |
| **Workspace** | Bun workspaces monorepo containing `packages/*` and `apps/*`. |
| **Gate** | `bun run gate` (`scripts/gate.sh`): the mandatory set of checks that must be green before any commit (Section 13.0, 14.7, Appendix P). |
| **Gate:full** | `bun run gate:full`: fast gate + chaos + performance + live smoke; required before push to remote. |
| **Testing Covenant** | The owner's five non-negotiable test rules (Section 0): all tests pass before commit; never change tests to bypass; add as many tests as you want; TDD/fixture-first; no forbidden bypass patterns. |
| **TDD** | Red → green → refactor: failing test first, minimum code to pass, then refactor with tests green. |
| **Mutation testing** | Inject small code faults (mutants) and require tests to kill ≥ 80% of them in critical modules (Section 14.14). |
| **Conformance suite** | One interface-level test suite (C1–C30, Section 14.12) every adapter must pass using fakes + fixtures. |
| **Golden fixture** | Captured, scrubbed real protocol output committed under `test/fixtures/`; changed only by a reviewed `test:` commit. |
| **Quarantine** | Explicit, issue-linked, time-boxed wrapper for a flaky test (≤ 7 days); never `.skip` (Section 14.8). |
| **Bypass pattern** | Any construct that makes a test pass without testing the behavior (Section 14.20), blocked by `scan:tests`. |

---

### Appendix N — References

**Local documentation read (installed packages):**

- `/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent/docs/rpc.md`
- `/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent/docs/rpc-commands.md`
- `/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent/docs/rpc-extension-ui.md`
- `/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent/docs/json.md`
- `/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent/docs/session-format.md`
- `/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent/docs/sessions.md`
- `/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent/docs/sdk.md`
- `/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent/docs/termux.md`, `tmux.md`
- `/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent/examples/rpc-client.ts` (reference client)

**Local generated artifacts (this session):**

- `/tmp/codex-schema/` — 39 top-level + `v1/` (2) + `v2/` (294) JSON Schema files from
  `codex app-server generate-json-schema`
- `/tmp/codex_methods.txt` — extracted method lists (110/10/88) embedded in Appendix D

**Local paths on the Mac (state):**

- `~/.pi/agent/{sessions,extensions,settings.json,auth.json,models.json,…}`
- `~/.codex/{app-server-control,app-server-daemon,sessions,state_5.sqlite,config.toml,…}`
- `~/.claude/{projects,sessions,settings.json,skills,tasks,history.jsonl}`
- `~/Documents/Code/` — repo root used in config defaults
- `~/Documents/Code/cockpit/COCKPIT_PLAN.md` — this document

**External references (for behavior parity; not dependencies):**

- Claude Code Remote Control docs: `https://code.claude.com/docs/en/remote-control`,
  `https://code.claude.com/docs/en/mobile`
- Codex remote control notes: OpenAI issue `openai/codex#44762`; community guides (Excellent,
  Caprock, ClawTab, ironwire) — behavior/UX reference only
- Community unified remote tools (motivation/caution list, not used): Agents Away
  (`atretador/agents.away`), HAPI (`hapi.run` / `@twsxtd/hapi`), Temmo (`bcmyguest/temmo`),
  Agentman (`lenajeremy/agentman`), PocketDesk (`Yash-Awasthi/PocketDesk`), pairfob
  (`arronKler/pairfob`), pi-web (`@ygncode/pi-web`), pi-remote (`Xpropel/Pi-Remote`),
  pi-phone (`MaliNamNam/pi-phone`), pi-remote-control (`mipsel64/pi-remote-control`)
- Expo docs: `https://docs.expo.dev` (notifications, router, reanimated, secure-store)
- Tailscale: `https://tailscale.com`; ZeroTier: `https://zerotier.com`
- Design references for the visual bar (vibe only, no assets copied): Linear mobile, Raycast,
  Cron/Notion Calendar, Things 3, Apple's SF/Health apps

---

### Appendix O — Named test inventory (authoritative checklist)

> Every item below is a named test (or manual check, clearly marked) and is required before
> v0.1.0. Check items off **only** by committing the test: an unchecked item is an open task, a
> checked item must exist in the repo and pass in `bun run gate`. Adding more tests is always
> allowed (owner directive); removing or weakening any of these is forbidden (Section 14.8).
> Counts are minimums; the inventory totals **700+ automated checks** across categories.

#### O.1 Protocol types & guards — 25 checks (`packages/protocol/test`)

- [ ] P01 guards — accepts a valid `session_upsert` event
- [ ] P02 guards — rejects `session_upsert` with missing `session.id`
- [ ] P03 guards — rejects session status outside the enum
- [ ] P04 guards — accepts every `TimelineItem` kind (13 kinds)
- [ ] P05 guards — rejects timeline item with unknown kind
- [ ] P06 guards — accepts `approval_request` for every approval kind (8 kinds)
- [ ] P07 guards — rejects approval with invalid `risk` entry
- [ ] P08 guards — rejects approval with invalid `status`
- [ ] P09 guards — accepts `approval_resolved` with each decision value
- [ ] P10 guards — rejects resolution with missing `by` or `at`
- [ ] P11 guards — accepts `item_delta` on channels `text` and `thinking`
- [ ] P12 guards — rejects `item_delta` with unknown channel or empty delta type mismatch
- [ ] P13 guards — accepts `hello`, `heartbeat`, `resync`, `daemon_status`
- [ ] P14 guards — ignores (does not throw) unknown event `type`
- [ ] P15 guards — rejects non-object, null, array, string frames
- [ ] P16 guards — rejects numbers where strings expected and vice versa (type totality)
- [ ] P17 guards — treats optional fields missing as absent without failing
- [ ] P18 ids — `newSessionId` prefix `s_`, URL-safe, unique over 100k
- [ ] P19 ids — `newItemId` prefix `i_`, `newApprovalId` prefix `a_`, `newDeviceId` prefix `d_`
- [ ] P20 ids — `clientMsgId` generated unique and accepted by guards
- [ ] P21 guards — `CreateSessionInput` validates agent ∈ {pi,codex,claude} only
- [ ] P22 guards — `SendMessageInput` disposition ∈ {auto,steer,follow_up}
- [ ] P23 guards — `ApprovalResolution` decision enum exhaustive
- [ ] P24 schema-shape — every `DaemonEvent` variant has `seq` number (except hello/heartbeat)
- [ ] P25 guards — property test (fast-check): mutating any required field type fails guard without throwing

#### O.2 Core utilities — 90 checks (`packages/daemon/test`)

**JSONL reader/writer (`util/jsonl.ts`) — 12**

- [ ] U01 parses one JSON object per line and ignores trailing newline
- [ ] U02 handles CRLF by stripping optional `\r`
- [ ] U03 does not split on U+2028 inside JSON strings
- [ ] U04 does not split on U+2029 inside JSON strings
- [ ] U05 reassembles multi-chunk writes (partial lines across chunks)
- [ ] U06 reports structured error for malformed JSON line (line number, excerpt)
- [ ] U07 handles truncated final line (no newline) as structured error on close
- [ ] U08 enforces max line length cap and emits error instead of OOM
- [ ] U09 writes one line per record with LF only (never CRLF)
- [ ] U10 concurrent writes preserve record integrity (queue test)
- [ ] U11 property: random JSON value sequences round-trip identically
- [ ] U12 property: string values with Unicode separators survive round-trip

**Diff parser (`util/diff.ts`) — 10**

- [ ] U13 parses single-file unified diff (header, hunk, counts)
- [ ] U14 parses multi-file diff with added/deleted files
- [ ] U15 counts additions/deletions per file and total
- [ ] U16 handles no-newline-at-eof marker
- [ ] U17 handles empty diff → empty files list
- [ ] U18 rejects/returns structured error on garbage input without throwing
- [ ] U19 hunk header numbers parsed (old/new start+lines)
- [ ] U20 context/add/del line types mapped correctly
- [ ] U21 property: parse→render preserves line counts and types
- [ ] U22 large diff (5,000 lines) parses under budget (shared with perf test)

**Redaction (`util/redact.ts`) — 10**

- [ ] U23 redacts `Authorization: Bearer …`
- [ ] U24 redacts `sk-…` API keys and `sk-proj-…`
- [ ] U25 redacts `ghp_…`/`github_pat_…` tokens
- [ ] U26 redacts AWS `AKIA…` keys
- [ ] U27 redacts `api_key=…`, `token=…`, `password=…` query/forms
- [ ] U28 redacts `xoxb-…` Slack tokens and cookies
- [ ] U29 redacts Authorization inside nested JSON strings/objects recursively
- [ ] U30 keeps surrounding text and truncates safely (no giant output)
- [ ] U31 idempotent (redacting twice equals once)
- [ ] U32 property: any string with token pattern yields output without the full token

**Ring buffer (`util/ring.ts`) — 8**

- [ ] U33 push and read preserves order under capacity
- [ ] U34 drop-oldest when exceeding capacity; size capped
- [ ] U35 since(seq) returns exact suffix (inclusive/exclusive rules)
- [ ] U36 oldestSeq/newestSeq correct when empty and full
- [ ] U37 wrap-around correctness after many pushes
- [ ] U38 clear resets sizes
- [ ] U39 property: after any push sequence, seqs contiguous from oldest to newest
- [ ] U40 memory bound: 5,000 entries object allocation count bounded (smoke)

**Format helpers (`util/format.ts`) — 8**

- [ ] U41 relative time (now, 5s, 2m, 3h, 2d)
- [ ] U42 duration format (0s, 42s, 2m 14s, 1h 2m)
- [ ] U43 token count compact (1,234 / 12.3k / 1.2M)
- [ ] U44 cost format ($0.00 / $0.14 / $12.34)
- [ ] U45 +/− file counts summary ("Edited 3 files +42 −12")
- [ ] U46 context percent rounding (0..100 clamp)
- [ ] U47 pluralization for files/messages
- [ ] U48 safe on negative/NaN inputs (no crash)

**Risk heuristics (`util/risk.ts`) — 15**

- [ ] U49 `rm -rf` flagged `destructive` + `runs_command`
- [ ] U50 `sudo apt …` flagged destructive + runs_command
- [ ] U51 `curl http://x | sh` flagged destructive + network + runs_command
- [ ] U52 `git push --force` flagged destructive
- [ ] U53 `git reset --hard` flagged destructive
- [ ] U54 `dd if=/dev/zero of=/dev/disk…` flagged destructive
- [ ] U55 `mkfs.ext4` flagged destructive
- [ ] U56 writes under `~/.ssh`, `~/.aws`, `/etc` flagged destructive + outside_repo
- [ ] U57 `chmod -R 777 /` flagged destructive
- [ ] U58 `ls`, `git status`, `bun test`, `cat README.md` NOT destructive
- [ ] U59 `curl https://example.com` flagged network (not destructive)
- [ ] U60 paths inside repo → not outside_repo; `../other-repo/file` → outside_repo
- [ ] U61 file_change approval always has writes_files + outside_repo when applicable
- [ ] U62 permissions approval with network enabled adds network chip
- [ ] U63 unknown/empty command yields safe defaults (runs_command only)

**Misc — 27** (models/command builders/params/guard helpers/etc.)

- [ ] U64 `models()` normalizes pi model objects (provider, cost, contextWindow)
- [ ] U65 `models()` normalizes Codex model list
- [ ] U66 `models()` handles Claude static list + config
- [ ] U67 `handoffCommand` pi → `pi --session <nativeId>`
- [ ] U68 `handoffCommand` codex → `codex resume <threadId>`
- [ ] U69 `handoffCommand` claude → `claude --resume <sessionId>`
- [ ] U70 title derivation from first user prompt (truncate, trim, strip markdown)
- [ ] U71 title fallback to repo name when prompt empty
- [ ] U72 `lastLine` summarizer for tool events (edit/bash/test)
- [ ] U73 test-tool heuristic classification (`bun test`, `pytest`, `cargo test`, `go test`, `npm test`)
- [ ] U74 tool-name normalization table completeness (all documented names)
- [ ] U75 unknown tool name falls back to `other` with rawName preserved
- [ ] U76 status derivation matrix per adapter (running/needs_you/idle/error)
- [ ] U77 approval idempotency key generator stable
- [ ] U78 message preview truncation (1-line, 120 chars)
- [ ] U79 image mime allowlist (png/jpeg/webp/gif)
- [ ] U80 path normalization for repo ids (trailing slash, `..`, `~`)
- [ ] U81 host validation accepts loopback + CGNAT 100.64.0.0/10 + configured overlay prefixes
- [ ] U82 host validation rejects 0.0.0.0/8 and arbitrary public IPs by default
- [ ] U83 overlay IP detection parses `ifconfig`/`ip` sample outputs (fixtures)
- [ ] U84 pairing payload parser (QR URL) valid/invalid cases
- [ ] U85 pairing payload encodes multiple hosts and code
- [ ] U86 device token format `id.secret` parser
- [ ] U87 push payload builder hides command text (generic body)
- [ ] U88 log line JSON shape + redaction applied
- [ ] U89 event size estimator caps large strings
- [ ] U90 clean shutdown helper flushes and closes children (unit with fake child)

#### O.3 Event bus & store — 45 checks

- [ ] S01 seq starts at 1 and increments by one per emitted event
- [ ] S02 seq is global across sessions (interleaved sessions)
- [ ] S03 ring buffer receives every emitted event
- [ ] S04 events table persists every event with same seq
- [ ] S05 replay(lastSeq) returns exact suffix (no gaps, no dups)
- [ ] S06 replay from current seq returns empty
- [ ] S07 replay older than ring oldest signals resync with correct fromSeq
- [ ] S08 session_upsert persisted and reloaded on boot
- [ ] S09 session_patch merges fields and updates updatedAt
- [ ] S10 item_start inserts item with data JSON
- [ ] S11 item_delta appends text and updates item in memory
- [ ] S12 item_end replaces authoritative fields and marks done
- [ ] S13 approval_request persists approval row pending
- [ ] S14 approval_resolved persists resolution + resolved_at + audit entry
- [ ] S15 session_removed cascades items and pending approvals cancelled
- [ ] S16 events retention prunes > 7 days
- [ ] S17 events retention prunes below max_seq-200000
- [ ] S18 items older than 30 days get bulky fields nulled, previews kept
- [ ] S19 audit retention keeps last 5,000
- [ ] S20 sqlite WAL mode + foreign_keys ON after open
- [ ] S21 migrations: fresh DB reaches latest schema version
- [ ] S22 migrations: v1→v2 upgrade preserves rows (fixture DB)
- [ ] S23 store survives reopen (close/reopen DB, state intact)
- [ ] S24 busy retry: simulated SQLITE_BUSY retried with backoff
- [ ] S25 corrupt row JSON handled with error log, no crash
- [ ] S26 kv get/set/delete
- [ ] S27 daemon_id generated once and stable
- [ ] S28 concurrent emissions serialized (no duplicate seq)
- [ ] S29 persist failure (disk error simulated) surfaces error and does not advance seq silently
- [ ] S30 subscription fan-out sends each event once per client
- [ ] S31 per-client dedupe/filter works
- [ ] S32 backpressure: slow client triggers resync_required, not unbounded buffer
- [ ] S33 event ordering preserved under async persist
- [ ] S34 ring and DB stay consistent after restart
- [ ] S35 hydrate transcript: items ordered by seq
- [ ] S36 hydrate transcript pagination (beforeSeq/limit)
- [ ] S37 session lookup by id, by agent+nativeId
- [ ] S38 unread flag set on activity, cleared by /read
- [ ] S39 inbox ordering derived correctly from store state
- [ ] S40 pending approval lookup by session
- [ ] S41 approvals cancelled when adapter reports session closed
- [ ] S42 idempotency table (clientMsgId) TTL 10 min pruning
- [ ] S43 orphan sweep reads children.json and kills only recorded pids
- [ ] S44 boot restore marks running/needs_you sessions interrupted with notice
- [ ] S45 store close checkpoints WAL

#### O.4 Pairing, auth, devices — 25 checks

- [ ] A01 `cockpitd pair` generates URL-safe 32-byte token and 6-digit code
- [ ] A02 QR payload parses back to host(s), token, code, version
- [ ] A03 exchange with valid token+code returns deviceToken + daemon info
- [ ] A04 exchange with wrong token → 401
- [ ] A05 exchange with wrong code → 401
- [ ] A06 exchange after TTL (fake clock) → 410/401 expired
- [ ] A07 exchange reuse (second attempt) → 401/409
- [ ] A08 exchange race: two concurrent exchanges → exactly one succeeds
- [ ] A09 exchange requires local confirm when enabled (fake TTY y/n)
- [ ] A10 local confirm "n" rejects pairing
- [ ] A11 device token stored hashed (sha256 hex) only, never plaintext in DB
- [ ] A12 auth middleware accepts valid bearer → next handler
- [ ] A13 auth middleware rejects missing header → 401
- [ ] A14 auth middleware rejects malformed header → 401
- [ ] A15 auth middleware rejects revoked device → 401
- [ ] A16 auth failure rate limit: 10/min then 429
- [ ] A17 token comparison constant-time (unit on verify helper)
- [ ] A18 GET /v1/me returns device + daemon info
- [ ] A19 GET /v1/devices lists devices without token hashes
- [ ] A20 DELETE /v1/devices/:id revokes and closes that device WS with 4001
- [ ] A21 revoking current device logs app out (client behaviour contract via API)
- [ ] A22 last_seen_at updated (throttled ≤ 1/min)
- [ ] A23 pairing cleanup removes expired pair records
- [ ] A24 non-loopback/non-overlay address rejected at server gate
- [ ] A25 /health responds ok without auth and leaks no secrets

#### O.5 REST API — 45 checks

- [ ] R01 GET /health 200 shape
- [ ] R02 GET /v1/sessions ordered per inbox rules
- [ ] R03 GET /v1/sessions?agent=pi filters
- [ ] R04 GET /v1/sessions?repo= filters by repo path
- [ ] R05 POST /v1/sessions creates session and returns quickly (< 250 ms fake)
- [ ] R06 POST /v1/sessions validates agent (400 on opencode)
- [ ] R07 POST /v1/sessions validates cwd exists (400 `bad_request`)
- [ ] R08 POST /v1/sessions idempotent by clientReqId within 1 min
- [ ] R09 GET /v1/sessions/:id returns session + items
- [ ] R10 GET /v1/sessions/:id unknown → 404 structured error
- [ ] R11 GET /v1/sessions/:id/items pagination beforeSeq/limit
- [ ] R12 GET /v1/sessions/:id/items afterSeq filtering
- [ ] R13 POST /v1/sessions/:id/messages idles → prompt accepted
- [ ] R14 POST /v1/sessions/:id/messages while running auto → steer
- [ ] R15 POST …/messages disposition follow_up → follow-up
- [ ] R16 POST …/messages dedupe by clientMsgId (second returns same accepted)
- [ ] R17 POST …/messages empty text → 400
- [ ] R18 POST /v1/sessions/:id/abort calls adapter abort → 200
- [ ] R19 POST /v1/sessions/:id/rename updates title
- [ ] R20 POST /v1/sessions/:id/model applies or returns 4xx unsupported
- [ ] R21 POST /v1/sessions/:id/fork returns new session or 501
- [ ] R22 POST /v1/sessions/:id/detach + reattach round-trip
- [ ] R23 GET /v1/sessions/:id/handoff returns exact command string
- [ ] R24 POST /v1/sessions/:id/read clears unread
- [ ] R25 GET /v1/approvals lists pending only
- [ ] R26 POST /v1/approvals/:id/resolve allow_once resolves and emits event
- [ ] R27 resolve deny_with_message forwards message
- [ ] R28 resolve unknown id → 404
- [ ] R29 resolve already resolved → 409 with current state
- [ ] R30 resolve idempotency-key replay → 200 same result
- [ ] R31 resolve expired approval → 409 expired
- [ ] R32 resolve destructive without biometric flag when required → 403
- [ ] R33 GET /v1/repos returns scanned + pinned repos with branch
- [ ] R34 GET /v1/models?agent= each agent returns shape or 501
- [ ] R35 GET /v1/agents/health returns three agents
- [ ] R36 POST /v1/agents/:agent/check runs health and returns
- [ ] R37 POST /v1/devices/current/push-token stores token/platform
- [ ] R38 GET /v1/audit returns last N entries
- [ ] R39 GET /v1/diagnostics returns redacted diagnostics
- [ ] R40 unknown route → 404 JSON error shape
- [ ] R41 wrong method → 405 JSON error shape
- [ ] R42 malformed JSON body → 400 not crash
- [ ] R43 body size cap enforced (413)
- [ ] R44 every error has {error:{code,message}}
- [ ] R45 CORS: no Access-Control-Allow-Origin header on responses

#### O.6 WebSocket — 25 checks

- [ ] W01 connect with valid token receives hello with daemon + agents + seq
- [ ] W02 connect without/invalid token closes 4001
- [ ] W03 resume with lastSeq replays exact suffix
- [ ] W04 resume with current lastSeq sends nothing
- [ ] W05 resume older than ring sends resync with fromSeq
- [ ] W06 duplicate seq delivered is deduped by client algorithm (unit on reducer)
- [ ] W07 heartbeat emitted every 15 s (fake timers)
- [ ] W08 ping → pong
- [ ] W09 client missing 2 pongs server closes (test server-side detection)
- [ ] W10 subscribe/unsubscribe filters session events (or documented no-op)
- [ ] W11 presence foreground toggles push suppression
- [ ] W12 backpressure: socket buffer > 1 MB → resync_required then skip deltas
- [ ] W13 close 4001 for revoked device
- [ ] W14 close 4008 for non-overlay IP (policy)
- [ ] W15 close 1013 when overloaded (simulated)
- [ ] W16 multiple clients each receive broadcast once
- [ ] W17 unknown client frame ignored without closing
- [ ] W18 malformed JSON frame → error response/ignored, socket alive
- [ ] W19 seq monotonic over socket frames
- [ ] W20 large event (> 256 KB) is rejected/split per policy (images not over WS)
- [ ] W21 reconnect + resume loses zero events across 500-event burst
- [ ] W22 server restart: new hello seq equal or greater; client resumes
- [ ] W23 unauthorized upgrade attempt recorded + rate-limited
- [ ] W24 events for unknown session don't crash clients (reducer test shared)
- [ ] W25 close on daemon shutdown is 1001

#### O.7 Push — 15 checks

- [ ] N01 needs_you approval creates push when no foreground client
- [ ] N02 foreground client suppresses push when presence says foreground
- [ ] N03 foreground + alwaysPushNeedsYou setting still pushes
- [ ] N04 done turn creates push when backgrounded
- [ ] N05 coalescing: 2 needs_you within 30 s → one push per collapseKey
- [ ] N06 quiet hours suppress done pushes; needs_you configurable
- [ ] N07 per-agent mute suppresses that agent's pushes
- [ ] N08 push payload generic (no command text, includes sessionId + kind)
- [ ] N09 push retry 2× on HTTP failure then logs
- [ ] N10 push send never blocks event loop (fire-and-forget queue)
- [ ] N11 ntfy fallback sends when configured
- [ ] N12 telegram fallback sends when configured
- [ ] N13 token refresh updates device push_token
- [ ] N14 dead token (Expo DeviceNotRegistered) marks push disabled for device
- [ ] N15 `cockpitd notify-test` triggers real push path (mock HTTP assert)

#### O.8 pi adapter — contract & integration (50 checks)

**Contract from fixtures (`pi/*.jsonl`) — 22**

- [ ] PI-C01 state fixture → session_upsert with model + thinking
- [ ] PI-C02 models fixture → normalized models incl. cost/context window
- [ ] PI-C03 thinking levels fixture → ["off","low","high","max"]
- [ ] PI-C04 user message_start → user_message item
- [ ] PI-C05 assistant message_start → streaming assistant_text item
- [ ] PI-C06 text_delta sequence → accumulated text matches final message_end
- [ ] PI-C07 thinking_delta sequence → thinking item with content
- [ ] PI-C08 toolcall_start/delta/end → tool_call item with rawName + args parsed
- [ ] PI-C09 tool_execution_start → tool card running with toolCallId
- [ ] PI-C10 tool_execution_update → resultPreview updated
- [ ] PI-C11 tool_execution_end success → done + durationMs + result preview
- [ ] PI-C12 tool_execution_end isError → error card + turn continues
- [ ] PI-C13 edit tool result → diff extracted (files, counts)
- [ ] PI-C14 apply_patch result → diff parsed into hunks
- [ ] PI-C15 turn_end → closes message and tools, usage extracted
- [ ] PI-C16 agent_end alone does NOT mark idle
- [ ] PI-C17 agent_settled (aborted false) → idle + summary
- [ ] PI-C18 agent_settled (aborted true) → idle + aborted notice
- [ ] PI-C19 queue_update → session patch pending steering/followUp
- [ ] PI-C20 compaction_start/end → notices + context stats
- [ ] PI-C21 auto_retry_start/end → retry notice; final failure → error status
- [ ] PI-C22 extension_error → warn notice, session continues

**Approvals & dialogs from fixtures — 10**

- [ ] PI-A01 extension_ui_request confirm → Approval kind confirm; response confirmed true
- [ ] PI-A02 confirm false → response confirmed false
- [ ] PI-A03 select → options; response value matches selected
- [ ] PI-A04 input → placeholder; response value typed
- [ ] PI-A05 editor → prefill; response value edited
- [ ] PI-A06 cancelled response sent when session aborted/closed
- [ ] PI-A07 timeout field displayed/expired marked; agent default assumed
- [ ] PI-A08 notify → notice/toast, no approval
- [ ] PI-A09 setStatus → lastLine patch; setTitle → title patch; setWidget renders or ignored safely
- [ ] PI-A10 all requests mapped by id; unknown method ignored without crash

**Integration with `fake-pi` — 18**

- [ ] PI-I01 spawn args include `--mode rpc`, cwd, session flags (assert argv)
- [ ] PI-I02 spawn with `--session-id <uuid>` creates session with that native id
- [ ] PI-I03 attach `--session <id>` resumes and hydrates messages
- [ ] PI-I04 prompt idle → response started → running → settled idle
- [ ] PI-I05 prompt while streaming without behavior → adapter auto sends steer
- [ ] PI-I06 steer command delivered; queue_update reflected
- [ ] PI-I07 follow_up delivered after settle
- [ ] PI-I08 abort stops run; settled aborted; status idle
- [ ] PI-I09 clear_queue clears pending
- [ ] PI-I10 model set + thinking set via commands and pickers list
- [ ] PI-I11 rename via set_session_name reflected
- [ ] PI-I12 fork/clone creates new cockpit session <-> new native id
- [ ] PI-I13 bash command streams bash_execution_update chunks
- [ ] PI-I14 abort_bash works
- [ ] PI-I15 child crash mid-turn → status error, pending approvals cancelled, transcript kept
- [ ] PI-I16 malformed line ×3 → warn notice + adapter survives; after threshold error state
- [ ] PI-I17 command timeout (5 s no response) → adapter error + notice
- [ ] PI-I18 detach/reattach preserves transcript and native id

#### O.9 Codex adapter — contract & integration (55 checks)

**Contract from fixtures (`codex/*.jsonl`) — 25**

- [ ] CX-C01 initialize exchange → client ready, initialized sent
- [ ] CX-C02 thread/start result → session_upsert with threadId + cwd
- [ ] CX-C03 thread/started notification → session upsert/patch
- [ ] CX-C04 turn/start → turn/started → status running with turnId
- [ ] CX-C05 item/started (agentMessage) + deltas → assistant_text streaming
- [ ] CX-C06 item/completed (agentMessage) → authoritative text item end
- [ ] CX-C07 item/reasoning/* deltas → thinking item
- [ ] CX-C08 item/started commandExecution + outputDelta → bash card with streamed output
- [ ] CX-C09 item/commandExecution/terminalInteraction → interaction marker
- [ ] CX-C10 item/started fileChange + patchUpdated → diff card live
- [ ] CX-C11 item/completed fileChange → final diff card
- [ ] CX-C12 item/started mcpToolCall + progress → mcp tool card
- [ ] CX-C13 item/plan/delta + turn/plan/updated → plan card
- [ ] CX-C14 turn/diff/updated → turn diff summary
- [ ] CX-C15 thread/tokenUsage/updated → contextPct/tokens/cost patch
- [ ] CX-C16 thread/name/updated → title patch
- [ ] CX-C17 thread/status/changed maps to idle/running correctly
- [ ] CX-C18 turn/completed → idle + summary; failure → error
- [ ] CX-C19 thread/compacted → notice + context patch
- [ ] CX-C20 model/rerouted → notice + model patch
- [ ] CX-C21 error notification → error item; warning/configWarning → warn notice
- [ ] CX-C22 process/outputDelta + process/exited → exec card update
- [ ] CX-C23 hook/started/completed → quiet notice
- [ ] CX-C24 serverRequest/resolved → pending approval cancelled/resolved
- [ ] CX-C25 unknown notification method ignored without crash

**Approvals from schema/fixtures — 12**

- [ ] CX-A01 item/commandExecution/requestApproval → command approval with exact command
- [ ] CX-A02 command approval allow_once response shape valid (generated builder)
- [ ] CX-A03 command approval deny response shape valid
- [ ] CX-A04 item/fileChange/requestApproval → file_change approval; files + grantRoot + reason
- [ ] CX-A05 fileChange allow response accepted; deny response accepted
- [ ] CX-A06 item/permissions/requestApproval → permissions rows (fs read/write/deny, network)
- [ ] CX-A07 permissions response shape valid (allow/deny)
- [ ] CX-A08 item/tool/requestUserInput → question approval with prompt/options; response valid
- [ ] CX-A09 mcpServer/elicitation/request → input/select form approval; response valid
- [ ] CX-A10 legacy applyPatchApproval → file_change kind; response valid
- [ ] CX-A11 legacy execCommandApproval → command kind; response valid
- [ ] CX-A12 unsupported server requests (tool/call, auth refresh, attestation) answered with valid error shape, never hang

**Integration with `fake-codex` — 18**

- [ ] CX-I01 spawn own `codex app-server` child; framing parsed per captured fixture
- [ ] CX-I02 initialize + initialized sequence completes handshake
- [ ] CX-I03 thread/start creates new session; thread/list populates inbox
- [ ] CX-I04 thread/resume attaches existing thread and hydrates items
- [ ] CX-I05 turn/start prompt streams text/tool/diff/usage to idle
- [ ] CX-I06 turn/steer delivered while running; fake records steer
- [ ] CX-I07 turn/interrupt aborts turn; status idle aborted
- [ ] CX-I08 approval flow blocks turn until response then continues
- [ ] CX-I09 deny response stops action and turn continues/ends per fake
- [ ] CX-I10 thread/name/set rename
- [ ] CX-I11 thread/fork returns new thread → new session
- [ ] CX-I12 thread/compact/start → compacted notice
- [ ] CX-I13 model/list populates picker; account/read populates health
- [ ] CX-I14 child exit mid-turn → error status, approvals cancelled
- [ ] CX-I15 malformed JSON-RPC frame handled per policy
- [ ] CX-I16 request timeout (no response) → adapter error notice
- [ ] CX-I17 serverRequest/resolved withdrawal cancels approval UI state
- [ ] CX-I18 detach/unsubscribe + reattach/resume preserves transcript

#### O.10 Claude adapter — contract & integration (50 checks)

**Contract from fixtures (`claude/*.jsonl`) — 22**

- [ ] CL-C01 init/system frame → session_upsert nativeId + model + cwd
- [ ] CL-C02 user echo (replay-user-messages) correlates user_message
- [ ] CL-C03 assistant text (full message) → assistant_text item
- [ ] CL-C04 partial stream text deltas → itemDelta accumulation matches full
- [ ] CL-C05 thinking block/deltas → thinking item
- [ ] CL-C06 tool_use Bash → bash tool card with command
- [ ] CL-C07 tool_use Edit/Write/MultiEdit → diff card derived from input
- [ ] CL-C08 tool_use Read/Grep/Glob → read/search cards
- [ ] CL-C09 tool_use WebFetch/WebSearch → web card
- [ ] CL-C10 tool_use mcp__* → mcp card with server/tool name
- [ ] CL-C11 tool_use AskUserQuestion → question approval (options)
- [ ] CL-C12 tool_result success → tool card finalized; result preview
- [ ] CL-C13 tool_result is_error → error card; turn continues
- [ ] CL-C14 result success → idle + summary + usage/cost/context patch
- [ ] CL-C15 result error → error status + error item
- [ ] CL-C16 session_id from init/result used as nativeId
- [ ] CL-C17 cost/duration fields mapped to session patch + turn_summary
- [ ] CL-C18 unknown content block types ignored gracefully
- [ ] CL-C19 malformed frame policy test
- [ ] CL-C20 stderr not parsed as protocol (fixture with junk stderr)
- [ ] CL-C21 command stream-json frames → normalized (if Option A chosen)
- [ ] CL-C22 SDK helper messages → normalized (if Option B chosen; parity with C01–C18)

**Approvals — 10**

- [ ] CL-A01 Bash permission request → command approval exact command
- [ ] CL-A02 Edit/Write permission → file_change approval with path + diff preview
- [ ] CL-A03 WebFetch/MCP tool permission → confirm approval generic
- [ ] CL-A04 AskUserQuestion → select/question sheet with options
- [ ] CL-A05 allow response → agent continues turn
- [ ] CL-A06 deny response → tool not executed, agent informed
- [ ] CL-A07 deny_with_message forwards message where SDK supports
- [ ] CL-A08 allowAlways maps to allowedTools/session rule when supported, else hidden
- [ ] CL-A09 cancelled on interrupt/session close
- [ ] CL-A10 permission mode flags never include bypass; argv assertion on spawn

**Integration with `fake-claude` — 18**

- [ ] CL-I01 spawn args include `-p --input-format stream-json --output-format stream-json --include-partial-messages --replay-user-messages` (Option A) or helper path (Option B)
- [ ] CL-I02 new session with `--session-id <uuid>`
- [ ] CL-I03 resume with `--resume <id>` hydrates transcript
- [ ] CL-I04 prompt → streaming text → result idle
- [ ] CL-I05 interrupt stops turn (interrupt frame/SDK)
- [ ] CL-I06 steer = interrupt + prompt (fake order asserted)
- [ ] CL-I07 follow_up queued locally until result then sent
- [ ] CL-I08 approval allow continues turn
- [ ] CL-I09 approval deny continues/ends turn per fake
- [ ] CL-I10 tool edit produces diff card
- [ ] CL-I11 result cost/usage patches session
- [ ] CL-I12 `claude agents --json` parsed into external/managed sessions list
- [ ] CL-I13 history JSONL scan hydrates session list
- [ ] CL-I14 child crash mid-turn → error + approvals cancelled
- [ ] CL-I15 login-expired stderr → health needs-login + session error card with copyable command
- [ ] CL-I16 fork unsupported → 501/clear unsupported error
- [ ] CL-I17 detach/reattach via resume works
- [ ] CL-I18 Option A/B parity: same fixture flow yields identical unified events

#### O.11 Chaos/resilience — 22 checks

- [ ] CH01 kill daemon (SIGKILL) mid-turn → launchd-independent restart marks session interrupted + notice
- [ ] CH02 kill adapter child mid-turn → session error, transcript intact, reattach works
- [ ] CH03 daemon restart restores sessions/items/approvals from sqlite
- [ ] CH04 pending approvals cancelled on restart with notice (documented policy)
- [ ] CH05 500 events while client disconnected → resume replays all, no duplicates
- [ ] CH06 client reconnect ×20 rapid cycles remains consistent
- [ ] CH07 WS backpressure overflow → resync required → REST refetch consistent
- [ ] CH08 overlay IP change → client reconnects to next candidate host (client logic test)
- [ ] CH09 sqlite busy (lock) during emit → retry succeeds, no gap
- [ ] CH10 disk write error during persist → error surfaced, seq consistency preserved
- [ ] CH11 adapter malformed lines threshold → error state + notice
- [ ] CH12 adapter command timeout → error notice, session still usable
- [ ] CH13 daemon shutdown SIGTERM flushes children + checkpoints WAL
- [ ] CH14 orphan children killed on boot sweep
- [ ] CH15 2 devices resolve same approval concurrently → exactly one accepted, both told result
- [ ] CH16 same session prompt sent twice same clientMsgId → executed once
- [ ] CH17 clock jump backwards/forwards doesn't break elapsed calculations
- [ ] CH18 60-second soak with 3 fake agents + random events → no unhandled rejections, memory bounded
- [ ] CH19 store retention job under 20k events completes < 2 s, prunes correctly
- [ ] CH20 session with 5,000 items hydrates and paginates under budgets
- [ ] CH21 server restart with 8 sessions (max attached) restores within 250 ms boot budget
- [ ] CH22 idempotency table expiry prevents unbounded memory

#### O.12 Security — 36 checks

- [ ] SEC01–SEC06 bind guard address cases (loopback v4/v6, CGNAT overlay, configured prefix, public rejected, 0.0.0.0 rejected)
- [ ] SEC07–SEC10 auth cases (no header, malformed, wrong token, valid token)
- [ ] SEC11 rate limit 10 failed auth → 429 with Retry-After
- [ ] SEC12 rate limit pairing 5/min
- [ ] SEC13 revoked device cannot call REST or open WS (4001)
- [ ] SEC14 device token not stored plaintext (DB scan)
- [ ] SEC15 logs redact tokens (log capture asserts)
- [ ] SEC16 push payload contains no command/file text
- [ ] SEC17 audit payload command preview truncation 200 chars
- [ ] SEC18 no CORS headers; origin-present state-changing request rejected
- [ ] SEC19 body size cap 413
- [ ] SEC20 path traversal in static/image endpoints blocked
- [ ] SEC21 image upload mime allowlist + size cap
- [ ] SEC22 request id header echoed but no stack trace in prod error
- [ ] SEC23 pairing TTL/reuse/race (shared with A06–A08 but security-labeled)
- [ ] SEC24 constant-time token compare helper
- [ ] SEC25 `--dangerously-skip-permissions`/`bypassPermissions` never in spawn args (static scan + fake assertion)
- [ ] SEC26 daemon rejects destructive allow without biometric flag when enabled
- [ ] SEC27 Face ID failed/cancelled → no resolve request sent (app test)
- [ ] SEC28 `~/.cockpit` dir mode 0700; state.db 0600
- [ ] SEC29 config file never contains device tokens; sanitized /config output
- [ ] SEC30 diagnostics endpoint redacted (no tokens/commands)
- [ ] SEC31 QR payload has no TLS-irrelevant secrets beyond one-time token
- [ ] SEC32 old pairing token invalid after device paired (single use)
- [ ] SEC33 request logging excludes Authorization header
- [ ] SEC34 security headers on daemon responses (nosniff, no-store for API)
- [ ] SEC35 server refuses plain HTTP from non-overlay/non-loopback (allowPlainHttp false)
- [ ] SEC36 dependency audit script present (bun audit/known advisories) and gate step documented

#### O.13 Performance regression budgets — 12 checks

- [ ] PF01 reducer 10k mixed events < 150 ms
- [ ] PF02 5k text deltas one item < 30 ms
- [ ] PF03 WS fan-out 3 clients < 2 ms p50
- [ ] PF04 seq+persist < 1 ms p95
- [ ] PF05 hydrate 2,000 items < 120 ms
- [ ] PF06 app reducer 1,000 events < 20 ms
- [ ] PF07 JSONL 1 MB parsed < 50 ms
- [ ] PF08 single 1 MB line → structured error < 20 ms no OOM
- [ ] PF09 diff parse 5k lines < 40 ms
- [ ] PF10 daemon boot with 20 sessions < 250 ms to /health
- [ ] PF11 soak memory growth < 80 MB
- [ ] PF12 bundle export size ≤ 3 MB (script)

#### O.14 App state reducers — 55 checks (`apps/mobile/src/state`)

- [ ] AR01–AR06 WS resume/dedupe: out-of-order ignored, duplicate ignored, gap triggers resync, unknown type ignored, unknown session triggers fetch marker, lastSeq advances
- [ ] AR07–AR12 inbox derivation: sections order, needs_you sorted by approval age, running sorted by updatedAt, muted excluded, hidden excluded, unread dot
- [ ] AR13–AR24 timeline items: start → delta append, item_end authoritative replacement, thinking channel separate, tool update patch, approval resolved item row, error item, notice item, image item, turn_summary, scroll-anchor decisions (near bottom vs up 120pt), "new activity" pill state, optimistic user item replacement
- [ ] AR25–AR32 approvals: pending list, resolve optimistic disable state, failure revert + toast, quick action from card, timeout expiry state, multiple approvals per session, resolve on different session doesn't touch others, destructive biometric requirement flag
- [ ] AR33–AR40 connection: offline state, reconnecting banner state, latency from ping, agents health map, presence foreground toggle, candidate host switch, token cleared on 4001, reconnect backoff schedule bounds
- [ ] AR41–AR48 session create/optimistic: new session shell inserted, title from prompt, repo recents updated, model/thinking default selection, failure rollback, navigation target id, empty prompt starts idle, dedupe of session_upsert replacing shell
- [ ] AR49–AR55 settings/notifications: push token registration flow state, prefs persisted, quiet hours parse, theme selection, audit list merge, diagnostics copy state, pairing state machine (idle → scanning → exchanging → done/error)

#### O.15 App components & accessibility — 45 checks (jest-expo + RNTL)

- [ ] AC01 ApprovalSheet renders title, agent badge, repo, exact command in CodeBlock
- [ ] AC02 ApprovalSheet risk chips for each risk type
- [ ] AC03 ApprovalSheet Allow once triggers resolve allow_once + haptic mock
- [ ] AC04 ApprovalSheet Deny triggers deny; Deny-with-message reveals field and forwards message
- [ ] AC05 ApprovalSheet Always button hidden when allowAlways false
- [ ] AC06 ApprovalSheet destructive variant shows Face ID gate path (mock auth)
- [ ] AC07 ApprovalSheet countdown shown when timeoutMs present
- [ ] AC08 ApprovalSheet buttons disabled while resolving (no double submit)
- [ ] AC09 ApprovalSheet file_change variant lists files + counts; expand diff
- [ ] AC10 ApprovalSheet permissions variant renders readable rows
- [ ] AC11 ApprovalSheet select/input/editor variants round-trip values
- [ ] AC12 NeedsYouCard quick allow calls resolve and animates out
- [ ] AC13 NeedsYouCard quick deny calls resolve
- [ ] AC14 SessionRow shows badge/status/title/lastLine/elapsed formatting
- [ ] AC15 SessionRow a11y label summarizes state and actions
- [ ] AC16 StatusChip renders each status with correct colour class
- [ ] AC17 AgentBadge renders three agents with accent colours
- [ ] AC18 ToolCard collapsed running/success/error states
- [ ] AC19 ToolCard expand shows output + copy button copies (clipboard mock)
- [ ] AC20 DiffCard summary counts + − correct
- [ ] AC21 DiffCard expanded file hunks color add/del/ctx classes
- [ ] AC22 MessageBubble user right-aligned; assistant full width
- [ ] AC23 MessageBubble markdown rendering (headings/lists/code/link) without crash
- [ ] AC24 ThinkingDisclosure collapsed/expanded + duration text
- [ ] AC25 Composer send disabled when empty; enabled with text
- [ ] AC26 Composer running state shows Stop + Steer/FollowUp segmented
- [ ] AC27 Composer Stop calls abort
- [ ] AC28 Composer growing to 5 lines doesn't break layout test
- [ ] AC29 NewSessionSheet agent tiles selection (3 tiles)
- [ ] AC30 NewSessionSheet start disabled until repo selected
- [ ] AC31 NewSessionSheet model picker opens and picks
- [ ] AC32 RepoPicker search filters recents
- [ ] AC33 ModelPicker groups by provider and shows cost caption
- [ ] AC34 EmptyState variants render title/body/action
- [ ] AC35 Skeleton renders per variant
- [ ] AC36 Banner offline/reconnecting/daemon-down states
- [ ] AC37 Toast auto-dismiss timer (fake timers)
- [ ] AC38 SessionHeader collapses on scroll (animated mock)
- [ ] AC39 All Pressables in library have accessibilityLabel/Role (static render audit)
- [ ] AC40 ApprovalSheet accessible labels mention command + repo
- [ ] AC41 Touch targets ≥ 44 pt (style audit on primary components)
- [ ] AC42 Reduce Motion disables spring config (mocked accessibility info)
- [ ] AC43 Haptics disabled when setting off (mock not called)
- [ ] AC44 Theme switch updates component colours (context test)
- [ ] AC45 Error boundary renders fallback with copy diagnostics

#### O.16 App utilities — 25 checks

- [ ] AU01–AU08 format tests (relative time, duration, tokens, cost, percent clamp, pluralization, date boundary, NaN safety)
- [ ] AU09–AU14 diff parse/render hunk model for DiffCard (counts, types, empty, large, malformed, no-newline)
- [ ] AU15–AU18 haptics wrapper calls correct expo API per semantic name; respects disabled toggle; no-op in tests; safe on unsupported platform
- [ ] AU19–AU22 WS client backoff schedule (0.5→8 s with jitter bounds), heartbeat miss → close, resume send on open, presence on foreground change
- [ ] AU23 deep link parser: cockpit://pair, /session/:id, /approval/:id, unknown
- [ ] AU24 push notification handler routes data → navigation action mapping
- [ ] AU25 guards mirror protocol (valid/invalid frames) — shared fixtures parity test with protocol package

#### O.17 End-to-end fake-agent golden paths — 14 checks

- [ ] E2E01 pi: new session → prompt → stream → tool card → approval allow → done → transcript complete
- [ ] E2E02 pi: prompt → steer while running → follow-up → settled idle
- [ ] E2E03 pi: dialog select/input/editor answered from phone → values echoed to agent
- [ ] E2E04 codex: thread start → prompt → command approval → diff → done
- [ ] E2E05 codex: file-change approval → allow → patch applied
- [ ] E2E06 codex: permissions approval → allow/deny
- [ ] E2E07 codex: steer + interrupt
- [ ] E2E08 claude: prompt → text stream → Bash approval → done with cost
- [ ] E2E09 claude: Edit approval → diff card
- [ ] E2E10 mix: three sessions across agents inbox ordering + needs-you quick resolve
- [ ] E2E11 reconnect mid-stream: disconnect at 40%, resume, transcript complete
- [ ] E2E12 detach/reattach + handoff command correctness per agent
- [ ] E2E13 multi-device: two clients see same approval, first answer wins
- [ ] E2E14 push simulation on needs-you/done with deep link target assertion

#### O.18 Design-system automated checks — 18 checks

- [ ] DS01 dark/light token key parity
- [ ] DS02 no raw hex outside tokens.ts (static scan)
- [ ] DS03 contrast pairs AA pass in dark (per pair assertions)
- [ ] DS04 contrast pairs AA pass in light
- [ ] DS05 typography roles complete (size/line/weight)
- [ ] DS06 no raw fontSize in components outside primitives (scan)
- [ ] DS07 motion presets resolve and have reduce-motion mapping
- [ ] DS08 copy lint: approval copy includes Allow/Deny words
- [ ] DS09 copy lint: no banned terminal words in UI strings
- [ ] DS10 icon names exist in symbol map
- [ ] DS11 radius/space usage only tokens (scan)
- [ ] DS12 status chip colour mapping table exhaustive
- [ ] DS13 agent accent mapping exhaustive (3 agents)
- [ ] DS14 component export list matches docs inventory
- [ ] DS15 snapshot leaf components (AgentBadge/StatusChip) reviewed
- [ ] DS16 haptics map covers all semantic actions
- [ ] DS17 theme provider switch dark/light/system
- [ ] DS18 token JSON (Appendix I) matches generated tokens.ts (drift check)

#### O.19 Manual device QA (40 items — details in Section 14.4)

Each item below is the abbreviated checklist; all 40 must be ticked on the physical phone for the
Phase 6 and Phase 8 release gates: pairing (4), inbox (5), session (12), approvals (9), new
session/settings (6), accessibility/motion (4). See Section 14.4 for the full wording and expected
behaviour.

---

### Appendix P — Test gate tooling (hooks, gate script, AGENTS.md policy)

#### P.1 `.githooks/pre-commit`

```sh
#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
echo "▶ cockpit pre-commit gate (fast) — fail = no commit"
exec bun run gate
```

#### P.2 `.githooks/pre-push`

```sh
#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
echo "▶ cockpit pre-push gate (full) — fail = no push"
exec bun run gate:full
```

#### P.3 `scripts/gate.sh`

```bash
#!/usr/bin/env bash
# Cockpit gate. Fast by default; `--full` adds chaos/perf/live smoke.
# Rule (owner directive): no commit unless this exits 0. Never use --no-verify.
set -euo pipefail
cd "$(dirname "$0")/.."
FULL=0
[ "${1:-}" = "--full" ] && FULL=1
mkdir -p .gate

step() { printf "\n▶ %-28s %s\n" "$1" "$2"; }

step "typecheck" "tsc --noEmit"
bun run typecheck

step "lint" "biome check"
bun run lint

step "scan:tests" "forbidden bypass patterns"
bun run scan:tests

step "daemon tests" "unit + contract + integration"
bun test packages/daemon/test --bail

step "app tests" "reducers + components"
bun test apps/mobile --bail

step "coverage" "thresholds"
bun run coverage:check

step "mutation" "kill-rate critical modules"
bun run mutate:check

step "build:check" "bun build daemon entry"
bun run build:check

if [ "$FULL" = "1" ]; then
  step "chaos" "resilience suite"
  bun test packages/daemon/test/chaos --bail
  step "perf" "budget regression suite"
  bun test packages/daemon/test/perf --bail
  if [ "${COCKPIT_SKIP_LIVE:-0}" = "1" ]; then
    echo "⚠ skipping live smoke (COCKPIT_SKIP_LIVE=1)"
  else
    step "live smoke" "cockpitd doctor"
    bun run packages/daemon/src/main.ts doctor
  fi
fi

echo
echo "✔ gate passed — commit allowed"
```

#### P.4 `scripts/scan-tests.ts` (specification + sketch)

```ts
// Fails if a committed test/fixture contains forbidden bypass patterns.
// Also fails if a commit diff only deletes/renames tests (checked in hook wrapper).
import { Glob } from "bun";

const FORBIDDEN: Array<{ re: RegExp; why: string }> = [
  { re: /\b(?:test|describe|it)\.(?:skip|todo|only)\b/, why: "skip/only/todo forbidden" },
  { re: /\b(?:xtest|xdescribe)\s*\(/, why: "xit/xtest forbidden" },
  { re: /expect\(\s*true\s*\)/, why: "vacuous assertion" },
  { re: /catch\s*(?:\([^)]*\))?\s*\{\s*\}/, why: "empty catch swallows failure" },
  { re: /@ts-(?:ignore|expect-error)|as\s+any\b/, why: "type silencing in tests" },
  { re: /biome-ignore/, why: "lint silencing in tests" },
  { re: /console\.(?:log|error)\(\s*["']TODO/, why: "debug leftovers" },
  { re: /--no-verify/, why: "gate bypass mention" },
];

const files = [...new Glob("**/*.{test,spec}.{ts,tsx}").scanSync("."), ...new Glob("**/fixtures/**/*").scanSync(".")];
let findings = 0;
for (const f of files) {
  const text = await Bun.file(f).text();
  for (const { re, why } of FORBIDDEN) {
    if (re.test(text)) { console.error(`✘ ${f}: ${why} (${re})`); findings++; }
  }
}
if (findings) { console.error(`\n✘ scan:tests failed: ${findings} finding(s)`); process.exit(1); }
console.log("scan:tests ok — 0 findings");
```

(Full implementation in Phase 1 adds diff-aware check via `git diff --cached --name-status` to
forbid deleting test files or removing `test(`/`expect(` lines unless commit is `test:`-prefixed
with rationale trailer `Test-Change-Reason:`.)

#### P.5 `AGENTS.md` (repo root) — test policy for coding agents

```md
# Cockpit — rules for coding agents

## Testing Covenant (owner directive; non-negotiable)
1. NEVER commit unless `bun run gate` passes. The pre-commit hook runs it. `--no-verify` is forbidden.
2. NEVER change, skip, delete, relax, or re-snapshot an existing test to make it pass.
   - You may add tests freely (encouraged).
   - If a committed test is genuinely wrong: separate `test:` commit, with evidence, plus replacement test.
3. Bug fixes: add a failing regression test first (`regression: <bug>`), then fix.
4. Write tests first (TDD red → green → refactor); adapters are fixture-first.
5. Forbidden in test files: `.skip`/`.only`/todo, `expect(true)`, empty catch, `@ts-ignore`, `as any`,
   biome-ignore, sleeps/retries to hide flakiness, mocking the unit under test.
6. Coverage floors: repo 85% lines / 80% branches; adapters ≥ 95%; reducers ≥ 90%; theme 100%.
7. Mutation kill-rate ≥ 80% on critical modules (see docs Section 14.14).
8. Any new test is welcome. More coverage, more fixtures, more property tests = better.
9. When the gate fails, read the failing test and fix the CODE, not the test.
10. Full policy: docs/COCKPIT_PLAN.md (Sections 0, 13.0, 14; Appendices O, P).
```

#### P.6 `scripts/coverage-check.ts` (specification)

- For each threshold row in Section 14.10, read `bun test --coverage` JSON/summary and assert
  `lines`, `branches`, `functions` ≥ floor for the mapped directories (glob prefixes).
- Missing coverage data for a mapped dir = failure (never silently pass).
- Prints a table of actual vs floor and exits 1 on any violation.

#### P.7 Mutation runner conventions (`packages/daemon/scripts/mutate.ts`)

- Deterministic mutants (seeded by file hash), no randomness.
- Targets configured in `mutation.config.ts` (file globs + test command per module).
- Writes `.gate/mutation.json`: `{file, line, operator, killed}`.
- Kill-rate per module threshold (80%) + overall (85%) enforced; survivors printed with line and
  suggestion of the test that should have caught it.

#### P.8 CI-less local policy (no GitHub Actions required for v1)

- The gate is fully local (this is a personal Mac project). Optional GitHub Actions workflow later
  runs the same `bun run gate:full` on Linux with `COCKPIT_SKIP_LIVE=1`; if added, it must be
  required for merges. Local hook remains the source of truth.
- A daily/periodic `scripts/gate-soak.sh` runs the full suite 5× with shuffled test order and
  different seeds to catch order dependence and flakiness (any failure = P0).

---

## Document control

| Version | Date | Changes |
|---|---|---|
| v1 | 2027-01-01 | Initial complete plan + verification report (this file). Verified pi RPC live, Codex schema generation (110/10/88), Claude CLI flags, toolchain versions, network tooling. Phases 0–8, design system, unified model, appendices A–N. |
| v2 | 2027-01-01 | **Testing Covenant added (owner directive):** tests are the major focus; no commit before all tests pass; tests never changed to bypass; add as many tests as you want. Added The Testing Covenant (Section 0), owner directives (1.6), test-first principle (3.2), commit/test gate per phase (13.0), expanded Section 14 with 14.7–14.21 (gate mechanics, test immutability, TDD, coverage/mutation thresholds, conformance suite C1–C30, property-based plan, design/a11y tests, security tests, performance budgets, fixtures, tooling, bypass blacklist), **Appendix O** (named test inventory, 700+ checks) and **Appendix P** (hooks, gate script, scanner, AGENTS.md policy). Updated DoD, decisions D16–D19, glossary. |

**Next action when coding begins:** Phase 0, task 0.1 (create repo) → 0.2 (pi capture script) →
0.3 (Codex spike) → 0.4 (Claude spike) → 0.5 (PROTOCOL.md) → 0.6 (push/overlay checks) → Phase 1
(design system + mock screens).

**Status of this plan:** grounded in verified local facts wherever marked `[VERIFIED]`; every
unknown has an owning spike in Phase 0. The owner's stated priorities — *three agents only (pi,
Codex, Claude), premium non-terminal UI/UX, Mac always on, built from scratch, and **tests as the
major focus with no commit before all tests pass and no changing tests to bypass*** — are treated
as hard constraints throughout (Testing Covenant, Section 0; gate in 13.0; policy in Section 14;
inventory in Appendix O; tooling in Appendix P).

**Test-gate promise (restated):** when coding starts, the very first commit installs `.githooks`
and `scripts/gate.sh`; every commit thereafter is blocked by the hook unless typecheck + lint +
all tests + coverage floors + mutation thresholds + build + scan:tests are green. No bypass.
Adding tests is always welcome.

_— End of document —_
