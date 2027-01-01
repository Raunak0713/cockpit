# COCKPIT — Implementation Plan (step-by-step)

> Reference only. [`PLAN.md`](../PLAN.md) is the current plan.

**Companion to:** [`COCKPIT_PLAN.md`](./COCKPIT_PLAN.md) · **Status:** execution checklist
**Repo root:** `~/Documents/Code/cockpit/` · **Agent order:** **1) pi → 2) Codex → 3) Claude**

Ticks show what exists in the repo today. `capture-pi.ts` and the pi fixtures are only partly done:
they cover five read-only commands, with no recorded conversation yet.

---

## 0. Ground rules (apply to every single step)

1. **Testing Covenant is non-negotiable.** No commit unless the full gate is green:
   `typecheck` → `lint` → `scan:tests` → daemon tests → app tests → `coverage:check` →
   `mutate:check` → `build:check`. `--no-verify` is forbidden.
2. **Tests are append-only.** Never `.skip`, `.only`, delete, weaken, widen a timeout, `as any`, or
   re-snapshot a test to get green. Bug fix = new failing regression test first (`regression: …`).
   A genuinely wrong committed test = standalone `test:` commit with evidence + replacement test.
3. **TDD + fixture-first.** Spy/capture real protocols → scrub → freeze fixtures → write contract
   tests → implement mapping → integration with fake agents.
4. **Three agents only.** No OpenCode, no others. No `--dangerously-skip-permissions` ever.
5. **Design-first.** Phone app is the product. No terminal aesthetic. One accent per agent.
6. **Every phase ends with:** gate green, phase DoD checked, demo/manual QA pass.
7. **Scope order is fixed:** nothing from Codex is started until the pi vertical slice works on
   the phone; nothing from Claude until Codex works on the phone.

### Deviation from `COCKPIT_PLAN.md` Phase 0 (intentional)
The plan puts all three protocol spikes (pi, Codex, Claude) in Phase 0. To honour the
**pi → Codex → Claude** order, this document only does the **pi spike** up front. The Codex spike
(B) becomes **Task 1 of the Codex phase**, and the Claude spike (C) becomes **Task 1 of the Claude
phase**, each with the same definition-of-done. Everything else in the plan is unchanged, so the
critical path is shorter and each adapter is started with fresh, real captures.

### Progress tracker

| Phase | Name | Days | Status |
|---|---|---:|---|
| 0 | Repo, gate, protocol package, pi protocol capture | 1 | ☐ |
| 1 | Daemon core + design system + mock screens on phone | 2 | ☐ |
| 2 | Pairing, WS, push, reconnect, launchd | 2 | ☐ |
| 3 | **pi adapter end-to-end** (first vertical slice) | 3 | ☐ |
| 4 | **Codex adapter** (starts with Spike B) | 3 | ☐ |
| 5 | **Claude adapter** (starts with Spike C) | 3 | ☐ |
| 6 | Unified inbox, polish, voice, design pass #2 | 3 | ☐ |
| 7 | Hardening, security, background, perf | 2.5 | ☐ |
| 8 | Release packaging + portfolio | 1 | ☐ |

---

# PHASE 0 — Repo, gate, protocol package, pi capture (1 day)

**Goal:** a repo where the very first commit already enforces the Testing Covenant, the shared
protocol package exists with tests, and pi's RPC protocol is captured as scrubbed fixtures.

### 0.1 Repo scaffold
- [x] `cd ~/Documents/Code/cockpit && git init`
- [x] Create the workspace layout exactly as §9.1 of the plan:
  ```
  package.json            # bun workspaces ["packages/*","apps/*"], scripts (§14.19)
  .gitignore              # node_modules, .gate/, /tmp build dirs, *.log, .DS_Store
  .githooks/pre-commit    # exec bun run gate
  .githooks/pre-push      # exec bun run gate:full
  scripts/gate.sh
  scripts/scan-tests.ts
  scripts/coverage-check.ts
  packages/protocol/{package.json,tsconfig.json,src/types.ts,src/ids.ts,src/guards.ts,test/}
  packages/daemon/{package.json,tsconfig.json,src/,test/,scripts/}
  apps/mobile/            # created in Phase 1
  docs/{COCKPIT_PLAN.md,PORTCOL.md later}
  AGENTS.md               # Appendix P.5 text
  ```
- [x] Copy `COCKPIT_PLAN.md` → `docs/COCKPIT_PLAN.md`.
- [x] Root `package.json` scripts per plan §14.19 (`typecheck`, `lint`, `test`, `coverage`,
      `coverage:check`, `mutate:check`, `scan:tests`, `build:check`, `gate`, `gate:full`,
      `hooks:install`). Add stub scripts so the gate can run from commit #1.
- [x] Install dev deps: `typescript@7.1.2` (or current), `@biomejs/biome@2.6.12`,
      `fast-check@5.0.1`; add `biome.json`.
- [x] `bun install && bun run hooks:install` → `git config core.hooksPath .githooks`.

### 0.2 Gate tooling (implement before any feature code)
- [x] `scripts/gate.sh` per Appendix P.3 (fast by default, `--full` adds chaos/perf/live smoke).
- [x] `scripts/scan-tests.ts` per Appendix P.4 — forbidden patterns table from §14.20; must exit 1
      on any finding and print file + reason. Include a **self-test** (`scripts/scan-tests.test.ts`
      or fixture folder) so the scanner is itself tested with both a clean and a dirty file.
- [x] `scripts/coverage-check.ts` per Appendix P.6 — thresholds table from §14.10; missing data =
      fail.
- [x] `packages/daemon/scripts/mutate.ts` skeleton per §14.14 + `mutation.config.ts`; deterministic
      seeded operators, writes `.gate/mutation.json`. Start with one trivial target so it can pass.
- [x] Verify: `bun run gate` passes on the empty scaffold (with placeholder tests) and a commit
      is allowed; `git commit --no-verify` is documented as forbidden in `AGENTS.md`.

### 0.3 Protocol package (`packages/protocol`)
- [x] `src/types.ts` — copy the **exact** types from plan §7.1 (`AgentKind`, `SessionStatus`,
      `TurnStatus`, `Repo`, `Session`, `Approval`, `ApprovalResolution`, `ItemKind`,
      `TimelineItem`, `DiffHunk`, `DaemonEvent`, `AgentHealth`, `CreateSessionInput`,
      `SendMessageInput`).
- [x] `src/ids.ts` — `newSessionId` (`s_`), `newItemId` (`i_`), `newApprovalId` (`a_`),
      `newDeviceId` (`d_`), `newClientMsgId`; URL-safe, unique over 100k.
- [x] `src/guards.ts` — runtime guards for every `DaemonEvent` variant, `Approval`,
      `CreateSessionInput`, `SendMessageInput`, `ApprovalResolution`; unknown `type` never throws.
- [x] Tests (`packages/protocol/test/guards.test.ts`, `ids.test.ts`): implement **all of O.1
      P01–P25** including the fast-check property test P25.
- [x] `bun run typecheck && bun test packages/protocol` green; gate green; commit.

### 0.4 pi protocol capture (Spike A — pi only)
- [ ] `packages/daemon/scripts/capture-pi.ts`: spawn `pi --mode rpc --no-session --offline`
      (and a session-mode run) and send, in order: `get_state`, `get_available_models`,
      `get_available_thinking_levels`, `get_commands`, `get_session_stats`, `new_session`,
      `get_messages`, `set_session_name`, `abort`. Record **every stdout line verbatim**.
- [ ] Capture into `packages/daemon/test/fixtures/pi/`:
      - `state.json`, `models.json`, `thinking.json` (from the live smoke already verified)
      - `session-basic.jsonl` — new session → prompt → text deltas → tool exec → `agent_settled`
      - `session-approval.jsonl` — write a tiny dev pi extension that calls
        `ctx.ui.confirm/select/input/editor` and `notify` (installed only for capture) → capture
        requests + our responses
      - `session-steer.jsonl` — prompt while running + `steer`/`follow_up` + `queue_update`
      - `session-error.jsonl` — provider error path / `auto_retry_*` if reproducible
      - `README.md` in the folder: pi version `1.2.0`, how it was captured, re-capture command.
- [x] `scripts/scrub-fixtures.ts` — redact keys/tokens/home paths to `<HOME>`/`<TOKEN>`;
      `bun run scrub:check` fails if any secret pattern remains. Add tests for it.
- [ ] Freeze exact field names learned into a `docs/pi-capture-notes.md` (session header fields,
      dialog shapes, fork/clone payloads, error event shapes).
- [x] Commit capture script + scrubbed fixtures + scrub tests. Gate green.

### 0.5 Docs
- [x] `docs/PROTOCOL.md` — start it with the pi section filled from real captures (commands,
      events, dialogs, mapping table §10.1.4/§10.1.6). Codex and Claude sections are added in
      their phases.

**Phase 0 DoD:** repo committed with hooks installed; gate green; protocol package tests
P01–P25 pass; pi fixtures exist, scrub-clean and parse; `capture-pi.ts` re-runnable; no code that
spawns Codex/Claude yet.

---

# PHASE 1 — Daemon core + design system + mock screens (2 days)

**Goal:** daemon skeleton running with health/pairing/WS echo, and the four hero screens running on
the phone in Expo Go with **mock data**, polished.

### 1.1 Daemon core (no agents yet)
- [ ] `packages/daemon/src/config.ts` — load `~/.cockpit/config.json` (defaults per §9.2), SIGHUP
      reload.
- [ ] `src/store.ts` — `bun:sqlite` WAL, `PRAGMA`s per §9.7, migrations table + full DDL from
      Appendix G; wrappers for sessions/items/approvals/events/devices/audit/kv.
- [ ] `src/events.ts` — seq allocator, ring buffer (`util/ring.ts`, cap 5000), persistence to
      `events`, replay(lastSeq) + resync signalling, subscription fan-out.
- [ ] `src/util/`: `jsonl.ts` (strict LF reader/writer), `ring.ts`, `redact.ts`, `format.ts`,
      `risk.ts`, `diff.ts`; `src/ids` re-export from protocol.
- [ ] `src/server.ts` — `Bun.serve` HTTP + WS upgrade, `/health`, `/v1/me` (auth stub),
      body-size caps, JSON error shape, no CORS headers, bind guard (§12.2).
- [ ] `src/pairing.ts` — one-time token + 6-digit code, TTL 300 s, QR payload builder/parser
      (§12.3, Appendix H.3), device token hash (sha256 hex, constant-time compare).
- [ ] `src/main.ts` — boot sequence, single-instance lock, orphan sweep stub.
- [ ] Tests: implement **O.2 U01–U90** (all utilities, including risk heuristics U49–U63 and
      property tests), **O.3 S01–S45** (event bus/store, parametrised property tests included),
      **O.4 A01–A03, A06–A11, A17, A24, A25** (pairing/auth basics).
- [ ] `cockpitd` CLI shim (`packages/daemon/src/cli.ts` or `bin`): `pair`, `status`, `doctor`
      (stub), `devices list/revoke`, `audit`, `notify-test`.
- [ ] `scripts/pair-qr.ts` terminal QR (use `qrcode-terminal` or tiny renderer).

### 1.2 Expo app scaffold + design system
- [ ] `bunx create-expo-app@latest apps/mobile --template` (SDK 58), TypeScript strict,
      expo-router; add deps from plan §11.1 with the exact verified versions; `app.json` per §11.2
      (`scheme: "cockpit"`, `name: "Cockpit"`, dark UI style).
- [ ] `src/theme/tokens.ts` — generated/derived from Appendix I (dark + light, space, radius,
      typography, motion, haptics); `ThemeProvider.tsx` with system/dark/light + Dynamic Type +
      Reduce Motion.
- [ ] Components from §11.3 in this order (each with a test as you go):
      primitives (`Sheet`, `PressableScale`, `Skeleton`, `Text` role wrapper) →
      `AgentBadge`, `StatusChip`, `SessionRow`, `NeedsYouCard`, `CodeBlock`, `ToolCard`,
      `DiffCard`, `MessageBubble`, `ThinkingDisclosure`, `Composer`, `EmptyState`,
      `SegmentedControl`, `Toast`, `Banner`, `ApprovalSheet`, `RiskChip`, `SessionHeader`.
- [ ] `src/state/` — zustand stores (`connection`, `inbox`, `timeline`, `approvals`, `settings`),
      `ws.ts` client skeleton, `api.ts`, `optimistic.ts`, `mock.ts` (fake event generator feeding
      the same reducer).
- [ ] Screens (`app/`): `_layout.tsx` (root stack + providers), `index.tsx` (Inbox),
      `session/[id].tsx` (Session timeline), `approval` sheet wired to reducer,
      `new-session.tsx` (three agent tiles → repo → model → prompt), `settings/index.tsx` skeleton.
      All driven by **mock data**.
- [ ] Apply §4/§5 design checklists visually; run on phone in Expo Go.
- [ ] Tests: **O.14 AR01–AR55** (reducers; split across phases — at minimum AR01–AR24, AR41–AR48
      now), **O.15 AC01–AC45** (components), **O.16 AU01–AU08, AU15–AU18** (format/haptics),
      **O.18 DS01–DS18** (tokens, contrast, copy lint, motion presets).
- [ ] Design gate: contrast test, Dynamic Type at large/AX2, Reduce Motion, dark+light screenshots.

**Phase 1 DoD:** `bun run daemon` serves `/health`, prints pairing QR, WS echo works from a Bun
script; app runs in Expo Go showing polished mock Inbox/Session/Approval/New Session with haptics
and springs; `bun run gate` green.

---

# PHASE 2 — Pairing, WS, push, reconnect, launchd (2 days)

**Goal:** real phone pairs with the real daemon and receives a test push.

### 2.1 Pairing end-to-end
- [ ] App: `app/onboarding.tsx`, `app/pair.tsx` (QR scanner via expo-camera/stub + manual code
      entry), SecureStore for device token, candidate-host fallback (try all hosts in QR).
- [ ] Daemon: `POST /v1/pair/exchange` (local-confirm path, single-use race, rate limits),
      auth middleware on all `/v1/*`, `GET /v1/me`.
- [ ] Tests: **O.4 A04–A23** (exchange TTL/reuse/race/confirm, auth rejects, rate limit),
      **O.12 SEC07–SEC14** as applicable.

### 2.2 WS + reconnect + presence
- [ ] Daemon: upgrade handler, `hello`, `resume`, ring replay, `resync`, heartbeat 15 s, close
      codes 4001/4008/1013/1001, backpressure >1 MB, `presence` frame.
- [ ] App: full `ws.ts` client algorithm (§11.5) with backoff 0.5→8 s + jitter, resume(lastSeq),
      dedupe, banner states; REST hydrators (`GET /v1/sessions`, transcript).
- [ ] Tests: **O.6 W01–W25**, **O.16 AU19–AU22**.

### 2.3 Push + notifications
- [ ] `src/push.ts` + `notifications.ts`: Expo push sender, generic payload (no command text),
      coalescing (`collapseKey=session:<id>`), quiet hours, per-agent mute, 2× retry, fallback
      provider config (`ntfy`/`telegram`, 5 lines each), never blocks event loop.
- [ ] App: permission explainer sheet, token registration
      `POST /v1/devices/current/push-token`, foreground handler, tap → deep link
      `cockpit://session/<id>` (+ approval sheet when `needsYou`).
- [ ] `cockpitd notify-test "message"`; test with fake event.
- [ ] Tests: **O.7 N01–N15**, **O.5 R01, R37, R38, R44, R45**.

### 2.4 Background service
- [ ] `scripts/dev.raunak.cockpitd.plist` per Appendix H.1 + install runbook (Appendix L.5);
      `caffeinate` child while sessions active; log rotation check on boot; `cockpitd status`.
- [ ] Tests: crash/restart test for launchd? No — daemon-level restart test in O.11 CH01 later.

**Phase 2 DoD:** phone pairs over ZeroTier/Tailscale; test push opens the right session route;
killing the daemon restarts it and the app reconnects + resumes without gaps; `bun run gate` green.

---

# PHASE 3 — pi adapter end-to-end (3 days) — first real vertical slice ⭐

**Goal:** run a real pi session from the phone: start → stream → approve dialog → steer → done →
resume on laptop. Nothing else until this is real.

### 3.1 Adapter interface + pi spawn/IO
- [ ] `src/adapters/types.ts` — `AgentAdapter` + `AdapterSink` exactly as in §10 (interface is
      the same for all three agents; keep it stable from here on).
- [ ] `src/adapters/registry.ts` — registers agents by config.
- [ ] `src/adapters/pi.ts` — spawn per session with flags from §10.1.1 (`--mode rpc`, `--session-id`
      / `--session`, model/thinking, cwd = repo); strict LF JSONL reader/writer; id correlation +
      5 s command timeouts; stderr → log; `get_state` readiness handshake; child exit handling.
- [ ] `src/adapters/pi-map.ts` — **pure** mapping from raw pi records → `DaemonEvent`-shaped
      intents per §10.1.4.

### 3.2 Sessions, transcript, model/thinking
- [ ] Discovery from `~/.pi/agent/sessions/--<cwd>--/*.jsonl` (header/tail scan) →
      `listNativeSessions()` + `GET /v1/repos` recents.
- [ ] `POST /v1/sessions` (create via `--session-id`), attach via `--session`, `GET /v1/sessions/:id`,
      `GET /v1/sessions/:id/items` pagination, hydrate via `get_messages`, `rename` via
      `set_session_name`, model/thinking pickers via `get_available_models` /
      `get_available_thinking_levels` + `set_model` / `set_thinking_level`.
- [ ] `handoffCommand` = `pi --session <nativeId>`; detach/reattach endpoints.
- [ ] `cockpitd doctor pi` (live smoke).

### 3.3 Streaming + tool/diff cards
- [ ] Map `message_update` text/thinking deltas → `item_delta`; `toolcall_*` +
      `tool_execution_*` → tool cards with duration/isError/result; `turn_end`,
      `agent_end` (must NOT mark idle), `agent_settled` (idle + aborted notice); `queue_update`,
      `compaction_*`, `auto_retry_*`, `summarization_retry_*`, `session_info_changed`,
      `thinking_level_changed`, `extension_error`, `bash_execution_update`.
- [ ] Diff extraction from edit/apply_patch args/results (§10.1.5) → `util/diff.ts` → `DiffCard`.
- [ ] Turn summary from `get_session_stats` (cost/tokens/context → session patch).

### 3.4 Approvals & dialogs
- [ ] `extension_ui_request` `confirm/select/input/editor` → `Approval` → `POST /v1/approvals/:id/resolve`
      → `extension_ui_response` (`value` / `confirmed` / `cancelled`); timeout countdown + expiry;
      `notify/setStatus/setWidget/setTitle/set_editor_text` per §10.1.6.
- [ ] Risk heuristics applied centrally (`util/risk.ts`); Face ID gate for destructive/always.
- [ ] Dev-only pi extension (`packages/daemon/test/fixtures/pi/test-approve-extension.ts`) that
      calls `ctx.ui.confirm(...)` — used for live tests; not installed globally.
- [ ] Resolve endpoint idempotency (`Idempotency-Key`), first-wins, 409 on replay/expired.

### 3.5 Composer
- [ ] `POST /v1/sessions/:id/messages` with disposition `auto|steer|follow_up`; `prompt` vs
      `steer` vs `follow_up`; `abort`; `clear_queue`; queue chips from `queue_update`;
      optimistic user item + `clientMsgId` reconciliation.

### 3.6 Tests (all required before Phase 3 DoD)
- [ ] **O.8 PI-C01–PI-C22** contract tests from every pi fixture (mapping goldens).
- [ ] **O.8 PI-A01–PI-A10** approvals/dialogs from fixtures.
- [ ] `packages/daemon/test/fakes/fake-pi.ts` (env scenarios: `approval|error|slow|crash|malformed`).
- [ ] **O.8 PI-I01–PI-I18** integration with `fake-pi`.
- [ ] **O.4 O.5** endpoints used by pi (R05–R24, R26–R32 etc. as implemented).
- [ ] **O.12 SEC25** (no bypass flags in spawn argv).
- [ ] `bun run gate:full` including `cockpitd doctor pi`.

**Phase 3 DoD (verify on the physical phone):** start a pi session in a real repo, stream text,
expand a diff card, answer a dialog approval, steer mid-run, get a "done" push, resume the same
session on the laptop with `pi --session <id>`; regression fixtures committed; gate green.

---

# PHASE 4 — Codex adapter (3 days)

**Goal:** the same phone workflow works for a Codex thread, including command + file-change
approvals.

### 4.1 Spike B (Codex) — FIRST, no UI work before this is captured
- [ ] `codex app-server generate-json-schema --out /tmp/codex-schema` (verify counts 39/2/294 and
      method counts 110/10/88 — assert in a test `codex-schema.test.ts`).
- [ ] `scripts/gen-codex-types.ts` → `codex app-server generate-ts --out
      packages/daemon/src/adapters/codex-gen/`.
- [ ] `scripts/capture-codex.ts` — spawn **own** `codex app-server` child; capture framing first
      bytes (`xxd` evidence), `initialize` + `initialized`, `thread/start` in `/tmp/cockpit-spike`,
      `turn/start` harmless prompt, all notifications → `turn/completed`; trigger a command
      approval + answer; trigger a file-change approval + answer; record `serverRequest/resolved`.
- [ ] Fixtures under `packages/daemon/test/fixtures/codex/`: `initialize.jsonl`,
      `thread-turn.jsonl`, `approval-command.jsonl`, `approval-file.jsonl`, `permissions.jsonl`,
      `user-input.jsonl`, `error.jsonl` + `README.md` (version 0.178.0).
- [ ] Scrub + freeze; write `docs/codex-capture-notes.md`; extend `docs/PROTOCOL.md`.

### 4.2 Codex RPC layer
- [ ] `src/adapters/codex-rpc.ts` — JSON-RPC framing per capture, handshake, typed wrappers over
      generated types, request id tracking, timeouts, child lifecycle (spawn own child; one
      connection multiplexes threads by `threadId`).
- [ ] `src/adapters/codex-map.ts` — pure mapping per §10.2.4 (all 88 notifications mapped or
      explicitly ignored).

### 4.3 Threads / turns / approvals
- [ ] Threads: `thread/list`, `thread/start`, `thread/resume`, `thread/read`,
      `thread/items/list`, `thread/name/set`, `thread/fork`, `thread/compact/start`, hydrate.
- [ ] Turns: `turn/start`, `turn/steer`, `turn/interrupt`, composer mapping, stop.
- [ ] Approvals: the 5 server requests (`item/commandExecution/requestApproval`,
      `item/fileChange/requestApproval`, `item/permissions/requestApproval`,
      `item/tool/requestUserInput`, `mcpServer/elicitation/request`) + legacy
      `applyPatchApproval` / `execCommandApproval`; **always answer** unsupported ones
      (`item/tool/call`, `account/chatgptAuthTokens/refresh`, `attestation/generate`) with valid
      schema error shapes; `serverRequest/resolved` → cancel/resolve.
- [ ] Picker/health: `model/list`, `account/read`, `mcpServerStatus/list`, `config/read`.
- [ ] `handoffCommand` = `codex resume <threadId>`; `cockpitd doctor codex`.

### 4.4 Tests
- [ ] **O.9 CX-C01–CX-C25** contract tests from fixtures.
- [ ] **O.9 CX-A01–CX-A12** approvals (generated response builders).
- [ ] `fake-codex.ts` JSON-RPC fake per capture framing + scenarios.
- [ ] **O.9 CX-I01–CX-I18** integration.
- [ ] Inbox mixing test with fake-pi + fake-codex (shared reducer test).
- [ ] Gate: full suite + `doctor codex`.

**Phase 4 DoD:** same phone task works with Codex: new thread, stream, real command approval,
real file-change approval, interrupt + steer, unified inbox toggling between pi and Codex
seamlessly; gate green.

---

# PHASE 5 — Claude adapter (3 days)

**Goal:** the same phone workflow works for a Claude session, including Bash + Edit approvals.

### 5.1 Spike C (Claude) — FIRST, decide Option A vs B
- [ ] Run `claude -p --input-format stream-json --output-format stream-json
      --include-partial-messages --replay-user-messages --permission-mode default` per Appendix L.3
      in `/tmp/cockpit-spike`; capture **all** stdout frames → `fixtures/claude/stream-basic.jsonl`.
- [ ] Test permission-prompt behaviour without a TTY under `--permission-mode default` and
      `acceptEdits`; then install `@anthropic-ai/claude-agent-sdk@0.3.358` in a scratch dir, write
      `scripts/capture-claude-sdk.mjs` with `canUseTool` logging; capture payloads for `Bash`,
      `Edit`, `AskUserQuestion`, `mcp__*`, `WebFetch`.
- [ ] Capture `claude agents --json` while a session is running; inspect
      `~/.claude/projects/<escaped-cwd>/*.jsonl` record shape.
- [ ] Freeze fixtures: `stream-basic.jsonl`, `permissions-bash.jsonl`, `permissions-edit.jsonl`,
      `question.jsonl`, `agents-list.json`, `history-sample.jsonl` + `README.md` (version 2.1.215).
- [ ] **Decision D8 recorded** in `docs/claude-capture-notes.md` and §17: Option A (stream-json) or
      Option B (Node 26 SDK helper), with the evidence. Default B if A lacks clean permission control.
- [ ] Extend `docs/PROTOCOL.md`.

### 5.2 Implementation (chosen option behind the same `AgentAdapter`)
- [ ] Option A: `adapters/claude.ts` spawns `claude -p …` duplex (flags per §10.3.1); Option B:
      `packages/daemon/helpers/claude-helper.mjs` (Node 26) imports SDK, exposes our JSONL
      (`prompt`, `interrupt`, `setModel`, `setPermissionMode`, `resume`, `allowTool`), forwards
      `system/init`, `assistant`, `stream_event`, `user`, `result`, and `canUseTool` as
      `approval_request` / awaits `approval_resolve`.
- [ ] `adapters/claude-map.ts` — pure mapping per §10.3.3; tool normalization
      (Bash/Edit/Write/MultiEdit/Read/Grep/Glob/WebFetch/WebSearch/AskUserQuestion/mcp__*);
      diff derivation from Edit/Write inputs.
- [ ] Approvals: Bash → `command`; Edit/Write/MultiEdit → `file_change`; AskUserQuestion →
      `select/question`; other tools → generic `confirm`; `allowAlways` → allowedTools/session
      rule only when supported, else hidden; steer = interrupt + send; follow-up = local queue.
- [ ] Sessions: `claude agents --json` + history scan → inbox rows; new with `--session-id <uuid>`;
      resume `--resume <id>`; `handoffCommand` = `claude --resume <sessionId>`; fork → 501.
- [ ] Result usage/cost/duration → session patch + turn summary; login-expired stderr → health
      `needs_login` + copyable command.
- [ ] `cockpitd doctor claude`.

### 5.3 Tests
- [ ] **O.10 CL-C01–CL-C22** contract tests from fixtures (both Option A/B parity test C22 if both
      ever exist).
- [ ] **O.10 CL-A01–CL-A10** approvals incl. CL-A10 argv assertion (no bypass flags).
- [ ] `fake-claude.ts` + **O.10 CL-I01–CL-I18** integration.
- [ ] Gate: full suite + `doctor claude`.

**Phase 5 DoD:** same phone task works with Claude: prompt → smooth stream → Bash approval →
Edit approval → diff card → result cost/duration → resume on laptop; three agents live in one
inbox; gate green.

---

# PHASE 6 — Unified inbox, polish, voice, design pass #2 (3 days)

- [ ] 6.1 Inbox final: mixed agents, section/ordering rules (§6.4), NeedsYou quick actions, unread
      dot, elapsed timers, cost/context chips, mute, empty/offline states.
- [ ] 6.2 Timeline polish: streaming footer outside FlashList, scroll anchor + "New activity" pill,
      collapsible thinking, tool/diff card visuals, image viewer, error card + retry,
      turn summary footer, collapsing header, shared-element transition.
- [ ] 6.3 Approval sheet polish: risk chips, destructive Face ID, deny-with-message, timeout ring,
      resolved row animation, quick-approve from inbox.
- [ ] 6.4 New Session polish: recents, repo search, model picker with costs, optimistic navigation.
- [ ] 6.5 Voice: OS keyboard dictation hint (Option 1, D13); custom mic focuses input.
- [ ] 6.6 Settings complete: Connection, Pairing, Notifications, Security (audit log), Agents
      health, Appearance, About + Copy diagnostics (`GET /v1/diagnostics`).
- [ ] 6.7 Design QA: §4 checklist, contrast, Dynamic Type, Reduce Motion, haptics audit, spacing,
      empty/error states, 60 s golden-path demo video.
- [ ] Tests: remaining **O.14 AR25–AR40, AR49–AR55**; **O.15** additions; **O.16 AU09–AU14,
      AU23–AU25**; **O.17 E2E01–E2E14**; **O.18** re-run.

**Phase 6 DoD:** golden path (§3.9) feels premium on device; all three agents in one inbox; no
rough edges in loading/empty/error states; design checklist signed off; gate green.

---

# PHASE 7 — Hardening, security, background, perf (2.5 days)

- [ ] 7.1 Security: auth rate limits, sha256 token hash + constant-time compare, origin checks,
      bind-host guard tests, optional pinned TLS (self-signed + `fp` in QR), redaction tests,
      audit UI, revoke flows. Tests **O.12 SEC01–SEC36**.
- [ ] 7.2 Resilience: daemon SIGKILL mid-turn → restart recovers; adapter crash; orphan sweep;
      WS backpressure/resync; sqlite busy; log rotation; retention jobs. Tests
      **O.11 CH01–CH22**.
- [ ] 7.3 Performance: measure §16.2 on device; streaming footer tuning; battery check. Tests
      **O.13 PF01–PF12** with baselines in `packages/daemon/test/perf/baselines.json`.
- [ ] 7.4 `scripts/e2e-local.ts` full fake-agent flows; `cockpitd doctor` all three agents;
      `bun run mutate:check` meets thresholds on every critical module.
- [ ] 7.5 Docs: README (what/why/install/run/pair), `docs/PROTOCOL.md`,
      `docs/DESIGN.md`, troubleshooting (Full Disk Access, sleep, overlay, Expo Go push),
      security notes.
- [ ] 7.6 Optional: dev build via EAS/Xcode for reliable push + standalone icon/splash.

**Phase 7 DoD:** crash-recovery demo; security checklist complete; docs written; perf budgets
measured; no P0/P1 bugs; `bun run gate:full` green including live smoke on all three agents.

---

# PHASE 8 — Release packaging + portfolio (1 day)

- [ ] Tag `v0.1.0`; `CHANGELOG.md`; final screenshots + 60–90 s demo video (golden path, all three
      agents).
- [ ] README hero: one-liner, 3 GIFs, architecture diagram, feature list, "what I verified",
      design notes.
- [ ] Portfolio write-up: design system, unified event model, the three adapters
      (pi RPC / Codex 110-10-88 / Claude stream-json-or-SDK), approval safety model, performance
      numbers; publish (blog / X / GitHub).
- [ ] Fresh-clone dry run of Appendix L runbook: `bun install` → `bun run daemon` → pair → working
      app; docs link check; final `bun run gate:full` on clean checkout.

**Phase 8 DoD:** fresh clone → `bun install` → `bun run daemon` → pair → working app following only
the README; demo video + post published; ≥700 automated checks pass; `bun run scan:tests` returns
zero findings; no test ever weakened (audit of test-file diffs).

---

## Per-phase commit rhythm (do this every step)

```sh
# 1. write the failing test(s) (red) — named for observable behavior
bun test -t "<new test name>"          # must fail for the right reason
# 2. implement minimum to pass (green)
# 3. refactor with tests green
bun run gate                           # pre-commit also runs this; must be green
git add -A && git commit -m "feat(pi): map tool_execution_* to tool cards

Tests: +12 (pi-map, pi-contract)
Gate: green"
# 4. before pushing
bun run gate:full
```

**Commit types:** `feat|fix|test|refactor|docs|chore` — scope is `protocol|daemon|pi|codex|claude|app|design|gate|docs`.
Any commit touching a test file must add at least one assertion or new test (scanner enforces).

---

## Critical files to create (quick index)

| Path | When | Purpose |
|---|---|---|
| `.githooks/*`, `scripts/gate.sh`, `scan-tests.ts`, `coverage-check.ts` | P0 | Covenant enforcement |
| `packages/protocol/src/{types,ids,guards}.ts` | P0 | Shared model |
| `packages/daemon/scripts/capture-pi.ts`, `test/fixtures/pi/*` | P0 | pi fixtures |
| `packages/daemon/src/{config,store,events,pairing,server,main}.ts` | P1–P2 | Daemon core |
| `packages/daemon/src/util/{jsonl,ring,redact,format,risk,diff}.ts` | P1 | Pure utilities |
| `apps/mobile/src/theme/tokens.ts`, `components/*`, `state/*` | P1–P2 | App |
| `packages/daemon/src/adapters/types.ts`, `registry.ts` | P3 | Adapter contract |
| `packages/daemon/src/adapters/pi.ts`, `pi-map.ts` | P3 | pi adapter |
| `packages/daemon/test/fakes/fake-pi.ts` | P3 | pi deterministic tests |
| `packages/daemon/scripts/capture-codex.ts`, `gen-codex-types.ts`, `fixtures/codex/*` | P4 | Codex fixtures + types |
| `packages/daemon/src/adapters/codex.ts`, `codex-rpc.ts`, `codex-map.ts` | P4 | Codex adapter |
| `packages/daemon/scripts/capture-claude-sdk.mjs`, `helpers/claude-helper.mjs`, `fixtures/claude/*` | P5 | Claude fixtures + helper |
| `packages/daemon/src/adapters/claude.ts`, `claude-map.ts` | P5 | Claude adapter |
| `scripts/e2e-local.ts`, `packages/daemon/test/{chaos,security,perf,e2e}/*` | P6–P7 | Full safety net |

---

## What "done" means for any individual task

1. Test written first and seen failing for the right reason.
2. Implementation committed only with the **whole** gate green.
3. If it touched a protocol: fixture captured, scrubbed, and a contract/golden test exists.
4. If it touched the app: manual device check done + component/reducer test exists.
5. If it touched an adapter: conformance suite (`C1–C30`, §14.12) still passes for that adapter.
6. Progress checkbox ticked in this file in the same commit.
