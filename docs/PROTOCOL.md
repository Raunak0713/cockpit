# Cockpit — Protocol Reference

Generated from live captures and installed docs. Sections are added in phase order:
**pi (verified, Phase 0)** → Codex (Phase 4 Spike B) → Claude (Phase 5 Spike C).

Related: unified daemon protocol types in [`packages/protocol/src/types.ts`](../packages/protocol/src/types.ts),
WS frame schema in [`COCKPIT_PLAN.md`](./COCKPIT_PLAN.md) Appendix F, and daemon REST/WS spec in
§9.3–9.4.

---

## 1. pi — verified against pi 1.2.0

**Surfaces used by Cockpit:** `pi --mode rpc` (JSONL over stdin/stdout).

### 1.1 Framing rules (from `docs/rpc.md` of pi 1.2.0)

1. Strict JSONL: one JSON object per line terminated by `\n` (LF), flushed immediately.
2. Read stdout as a UTF-8 byte stream and split **only on LF**; strip an optional preceding `\r`.
   Do not use Node `readline` (it also splits on U+2028/U+2029, which are valid inside JSON strings).
   Implemented in `packages/daemon/src/util/jsonl.ts` / `packages/daemon/scripts/capture-pi.ts`.
3. Read stdout continuously; honor stdout backpressure. Cap line size (16 MiB) to protect the daemon.
4. Stdout is protocol-only; diagnostics go to stderr — never parse stderr as protocol.
5. Commands may carry `id`; responses repeat it. Handling is asynchronous — correlate by `id`, not
   order. Use per-command timeouts (5 s) in the adapter.
6. `prompt` success means accepted/queued/handled — **not** completion. Completion is signalled by
   `agent_settled` (after retries/compaction/queue drain), not `agent_end`.
7. Close stdin for orderly shutdown.

### 1.2 Commands used by Cockpit (full 35 in plan Appendix A)

| Cockpit action | RPC command | Notes |
|---|---|---|
| Readiness / state | `get_state` | returns model, thinkingLevel, sessionId, streaming/compacting flags, message counts (captured) |
| Models picker | `get_available_models` | list of model objects (`id`, `name`, `api`, `provider`, `reasoning`, `input`, `cost`, `contextWindow`, `maxTokens`, `compat`) (captured) |
| Thinking picker | `get_available_thinking_levels`, `set_thinking_level` | captured levels for the active model: `["off","low","high","max"]` |
| Slash commands | `get_commands` | entries with `name`, `description`, `source`, `sourceInfo` (captured) |
| Stats / cost / context | `get_session_stats` | `sessionId`, message/tool counters, `tokens`, `cost`, `contextUsage.{tokens,contextWindow,percent}` (captured) |
| Send prompt | `prompt` | `message`, `images?`, `streamingBehavior: "steer" \| "followUp"` required while streaming |
| Steer during run | `steer` | queues a steering message while running |
| Follow-up | `follow_up` | delivered after the agent finishes |
| Stop | `abort` | wait for `agent_settled(aborted: true)` |
| Queue clear | `clear_queue` | clears pending steering/follow-up |
| Create / attach | spawn with `--session-id <uuid>` / `--session <id-or-path>`; or `switch_session` / `new_session` | one pi child per attached session in v1 |
| Rename | `set_session_name` | triggers `session_info_changed` |
| Fork / clone | `fork`, `clone`, `get_fork_messages` | `[UNVERIFIED]` response payloads until Phase 3 session capture |
| Compaction | `compact`, `set_auto_compaction` | emits `compaction_start/end` |
| Retry controls | `set_auto_retry`, `abort_retry` | emits `auto_retry_*` |
| Raw bash | `bash`, `abort_bash` | streams `bash_execution_update` |
| Transcript hydrate | `get_messages`, `get_entries`, `get_tree` | hydrate timeline on attach/reconnect |
| Other | `set_model`, `cycle_model`, `get_last_assistant_text`, `export_html`, `set_steering_mode`, `set_follow_up_mode`, `cycle_thinking_level` | see Appendix A |

### 1.3 Event families (from `docs/json.md`, verified shape in plan Appendix B)

- **Lifecycle:** `agent_start`, `agent_end` (`messages`, `willRetry` — **not** final),
  `agent_settled` (`aborted`), `turn_start`, `turn_end` (`message`, `toolResults`).
- **Messages:** `message_start`, `message_update` (`usage`, `assistantMessageEvent`), `message_end`.
  `assistantMessageEvent.type` ∈ `start`, `text_start/delta/end`,
  `thinking_start/delta/end`, `toolcall_start/delta/end`, `done`, `error`.
- **Tools:** `tool_execution_start/update/end` (`toolCallId`, `toolName`, `args`,
  `partialResult`, `result`, `isError`, `durationMs?`).
- **Queue/state:** `queue_update` (`steering`, `followUp`), `entry_appended`,
  `session_info_changed` (`name`), `thinking_level_changed` (`level`).
- **Compaction:** `compaction_start` (`reason: manual|threshold|overflow`), `compaction_end`.
- **Retry:** `auto_retry_start/end`, `summarization_retry_scheduled/attempt_start/finished`.
- **RPC-only:** `bash_execution_update` (`id?`, `delta`), `extension_error`
  (`extensionPath`, `event`, `error`).

### 1.4 Extension UI sub-protocol (from `docs/rpc-extension-ui.md`)

All requests: `{ "type":"extension_ui_request", "id":"<unique>", "method":"<name>", ... }`.

| Method | Extra fields | Phone mapping | Response (`extension_ui_response`) |
|---|---|---|---|
| `confirm` | `title`, `message`, `timeout?` | `Approval.kind = confirm` (heuristic → `command` with risk chips) | `{id, confirmed:true\|false}` or `{id, cancelled:true}` |
| `select` | `title`, `options`, `timeout?` | `Approval.kind = select` | `{id, value:"<option>"}` or cancelled |
| `input` | `title`, `placeholder` | `Approval.kind = input` | `{id, value:"<text>"}` or cancelled |
| `editor` | `title`, `prefill` | `Approval.kind = editor` | `{id, value:"<text>"}` or cancelled |
| `notify` | `message`, `notifyType` | notice/toast (not an approval) | none |
| `setStatus` | `statusText` | session `lastLine` patch | none |
| `setWidget` / `setTitle` / `set_editor_text` | per docs | widget/title patch; editor text ignored in RPC | none |

Dialog methods **block the agent until answered**; `timeout` means pi auto-resolves with its default
on expiry (Cockpit shows a countdown and marks the approval `expired`). Fire-and-forget methods
expect no response.

### 1.5 pi → unified mapping (implemented in Phase 3 `pi-map.ts`)

| pi event | Unified handling |
|---|---|
| `agent_start` | status `running` |
| `turn_start` | new turn context (`turnId` generated) |
| `message_start` (user / assistant) | create `user_message` / streaming `assistant_text` item |
| `message_update` | `text_delta` → `item_delta(text)`; `thinking_delta` → `item_delta(thinking)`; `toolcall_*` → build streaming tool item; `error` → error notice |
| `message_end` | authoritative final text; usage/cost extraction |
| `tool_execution_start/update/end` | tool card running → result preview → done (`durationMs`, `isError`, result); edit/patch → diff card |
| `turn_end` | close turn items; usage |
| `agent_end` | low-level only — do **not** mark idle |
| `agent_settled` | status `idle` (+ aborted notice), turn summary |
| `queue_update`, `session_info_changed`, `thinking_level_changed` | session patch |
| `compaction_start/end`, `auto_retry_*`, `summarization_retry_*` | notices / error status on final failure |
| `extension_ui_request` | `Approval` per §1.4 |
| `extension_error` | warn notice |
| `bash_execution_update` | stream into matching bash tool card |
| child `exit` / spawn error | status `error`, cancel pending approvals, keep transcript |

### 1.6 Captured fixtures (Phase 0)

Location: `packages/daemon/test/fixtures/pi/basic.jsonl` (5 response records, pi 1.2.0, scrubbed).
Capture harness: `packages/daemon/scripts/capture-pi.ts` (strict-LF splitter, id correlation,
timeout/cleanup). Contract tests: `packages/daemon/test/pi-fixtures.test.ts`.

Observed `get_state.data` keys: `model`, `thinkingLevel`, `isStreaming`, `isCompacting`,
`steeringMode`, `followUpMode`, `sessionId`, `autoCompactionEnabled`, `messageCount`,
`pendingMessageCount`. Observed `get_session_stats.data` keys: `sessionId`, `userMessages`,
`assistantMessages`, `toolCalls`, `toolResults`, `totalMessages`, `tokens`,
`cost`, `contextUsage.{tokens,contextWindow,percent}`.

**Still to capture in Phase 3:** session prompt flow (`session-basic`), extension dialogs
(`session-approval`), steer/follow-up (`session-steer`), provider error (`session-error`),
`fork`/`clone` payloads, `SessionHeader` JSON fields.

---

## 2. Codex — pending Phase 4 Spike B

`codex app-server` JSON-RPC: 110 client requests / 10 server requests / 88 server notifications
verified from generated schemas (`docs/COCKPIT_PLAN.md` Appendix D). Framing, `initialize`
handshake, `thread/start` + `turn/start` frames, approval round-trips and generated TS types land
in Phase 4 before any Codex UI work.

---

## 3. Claude — pending Phase 5 Spike C

`claude -p --input-format stream-json --output-format stream-json --include-partial-messages
--replay-user-messages` duplex (Option A) vs Node 26 `@anthropic-ai/claude-agent-sdk` helper with
`canUseTool` callbacks (Option B). Decision recorded after Spike C (plan §17 D8). Installed CLI
flags and SDK version are verified in Appendix E.
