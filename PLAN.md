# Cockpit: the plan from here to a working app

Written 1 January 2027 against commit `940c7e0` on `main`.

This is the working plan. It starts from the code that exists today and ends with Cockpit running on
your phone every day, controlling real pi, Codex and Claude sessions on your Mac.

---

## Contents

1. [How to use this plan](#1-how-to-use-this-plan)
2. [Where the project stands today](#2-where-the-project-stands-today)
3. [What "fully working" means](#3-what-fully-working-means)
4. [What I found that changes the old plan](#4-what-i-found-that-changes-the-old-plan)
5. [Decisions](#5-decisions)
6. [How the finished system fits together](#6-how-the-finished-system-fits-together)
7. [Contracts every task must follow](#7-contracts-every-task-must-follow)
8. [Milestones at a glance](#8-milestones-at-a-glance)
9. [M0: Fix the foundations](#9-m0-fix-the-foundations)
10. [M1: Daemon core with a fake agent](#10-m1-daemon-core-with-a-fake-agent)
11. [M2: The phone goes live](#11-m2-the-phone-goes-live)
12. [M3: Real pi, real approvals](#12-m3-real-pi-real-approvals)
13. [M4: Complete daily use with pi](#13-m4-complete-daily-use-with-pi)
14. [M5: Away from the desk](#14-m5-away-from-the-desk)
15. [M6: Codex](#15-m6-codex)
16. [M7: Claude](#16-m7-claude)
17. [M8: Hardening](#17-m8-hardening)
18. [M9: Release](#18-m9-release)
19. [Testing strategy](#19-testing-strategy)
20. [Device test script](#20-device-test-script)
21. [Running it: setup, upgrade, recovery](#21-running-it-setup-upgrade-recovery)
22. [Risks](#22-risks)
23. [What to cut if you run short](#23-what-to-cut-if-you-run-short)
24. [Working through this on the $20 plan](#24-working-through-this-on-the-20-plan)
25. [Progress tracker](#25-progress-tracker)
26. [Map to the older documents](#26-map-to-the-older-documents)
27. [Evidence and sources](#27-evidence-and-sources)

---

## 1. How to use this plan

**Do the tasks in order.** Each task has an ID such as `M1-03`. A task is meant to be one sitting, one
review and one commit, or a few small commits. Every milestone ends with something you can see working.

**Each task lists:**

- **Goal**: what is true afterwards.
- **Files**: what gets created or changed.
- **Steps**: the work, in order.
- **Tests**: what must exist before the task counts as done.
- **Done when**: the check that closes it.
- **Size**: S is under about 200 changed lines, M is 200 to 500, L is 500 to 900. Tests count. Anything
  larger has been split.

**Which document wins when they disagree:**

1. This file, for order, scope and the technical rules in section 7.
2. `AGENTS.md`, for the testing and commit rules. Nothing here relaxes them.
3. `docs/PROTOCOL.md`, for what each agent's protocol really sends.
4. `docs/DESIGN_RESEARCH.md` and `apps/mobile/src/theme/tokens.ts`, for how the app looks.
5. `docs/COCKPIT_PLAN.md`, as the detailed reference for everything else. Where it conflicts with
   section 4 or 5 below, it is out of date.
6. `docs/IMPLEMENTATION.md`, which this file replaces as the checklist.

Below, "the old plan" means `docs/COCKPIT_PLAN.md`.

**Words used throughout:**

| Word | Meaning |
|---|---|
| Daemon | `cockpitd`, the program on your Mac that owns agent sessions and talks to the phone |
| Adapter | The part of the daemon that speaks one agent's protocol |
| Session | One conversation with one agent in one folder |
| Item | One entry in a session's timeline: a message, a tool card, a notice |
| Approval | A question from an agent that blocks it until you answer |
| Seq | The number on every event, always increasing, used to keep the phone in sync |
| Snapshot | A full copy of current state, stamped with the seq it was taken at |
| Gate | `bun run gate`, the checks that must pass before a commit |

---

## 2. Where the project stands today

I cloned the public repo and ran the full gate. It passes: 192 tests, 98.3% line coverage, and every
mutation target above its 80% floor.

### 2.1 Built and working

| Area | Files | State |
|---|---|---|
| Shared types | `packages/protocol/src/types.ts` | Sessions, items, approvals and 12 event types |
| Runtime checks | `packages/protocol/src/guards.ts` | Checks the shape of frames, with gaps listed in M0-03 |
| IDs | `packages/protocol/src/ids.ts` | Prefixed random IDs |
| Config | `packages/daemon/src/config.ts` | Loads, validates and reloads `~/.cockpit/config.json` |
| JSONL | `packages/daemon/src/util/jsonl.ts` | Strict line reader and writer |
| Ring buffer | `packages/daemon/src/util/ring.ts` | Holds the last N events |
| Redaction | `packages/daemon/src/util/redact.ts` | Strips most secrets from logs, with gaps listed in 4.10 |
| Risk labels | `packages/daemon/src/util/risk.ts` | Labels commands, with gaps listed in 4.3 |
| pi capture | `packages/daemon/scripts/capture-pi.ts` | Records read-only pi responses |
| App state | `apps/mobile/src/state/reducer.ts` | Turns events into screen state |
| App look | `apps/mobile/src/theme`, `src/ui` | Tokens, 24 components and the main screens |
| Gate | `scripts/`, `.githooks/`, `.github/workflows/` | Runs locally and on GitHub |

### 2.2 Looks real but is not

| What you see | What happens |
|---|---|
| Inbox | `InboxScreen.tsx` loads fixed events from `mock.ts` |
| "LIVE" badge and "PRIVATE MESH" | Fixed text. There is no connection |
| Times such as "0:42" and "2H AGO" | Fixed text in `InboxScreen.tsx` |
| Opening a session the mock doesn't know | `SessionScreen.tsx` falls back to the mock pi session |
| Typing a message | `Composer.tsx` never passes the text on. `onSend` takes no argument and nothing supplies it |
| Stop | `onStop` is never supplied |
| Approve, from the Inbox or a session | Changes local state on that screen only |
| Approve, from the full-screen sheet | `app/approval/[id].tsx` ignores the ID, shows the mock approval and goes back |
| New session | Repo and model are fixed. Start goes back a screen |
| "Always in repo" | Always shown, even when the agent cannot do it |

### 2.3 Not built

- The daemon itself. `main.ts` prints its name and version, then exits.
- Database, event stream, HTTP server, WebSocket, login, pairing, command line tool.
- All three adapters. There is no captured pi conversation, only five read-only responses.
- Notifications, background running, settings, onboarding.
- Any test of an app component.

### 2.4 Small things already out of step

| Item | Detail | Fixed in |
|---|---|---|
| No way to run the daemon | The root `package.json` has no `daemon` script | M1-09 |

---

## 3. What "fully working" means

### 3.1 The one-sentence version

You leave your Mac at home, an agent needs permission, your phone buzzes, you read exactly what it
wants to run, you tap Allow, and it carries on.

### 3.2 Version 1 is done when all of these are true

- [ ] **A1** From a phone on mobile data, you start a session in any repo with pi, Codex or Claude.
- [ ] **A2** Text streams in as the agent writes it. Tools show as cards and edits show as diffs.
- [ ] **A3** When an agent needs approval to run a command or change a file, it waits, and the phone
      shows the exact command or diff.
- [ ] **A4** Allow makes it run. Deny makes it not run. This is proven by a test that checks the file
      system, not only the screen.
- [ ] **A5** If Cockpit is broken, closed or disconnected, the agent stays blocked. It never runs
      something because nobody answered.
- [ ] **A6** You can send a message mid-run, queue one for afterwards, and stop a run. Stop works even
      while an approval is open.
- [ ] **A7** Your phone is notified when an agent needs you or finishes, with the app closed.
- [ ] **A8** Turning airplane mode on and off loses nothing and duplicates nothing.
- [ ] **A9** Killing the daemon mid-run loses no finished messages. The session can be continued.
- [ ] **A10** After a Mac restart and login, Cockpit is running again without you doing anything.
- [ ] **A11** You can continue any session on the Mac with a command the app gives you.
- [ ] **A12** Only paired devices can connect, and removing one cuts it off at once.
- [ ] **A13** Someone else can follow the README on a clean Mac and get it running.

### 3.3 Not in version 1

App Store release, more than one Mac, more than one user, other agents, in-app voice recording, a
file browser, a terminal view, image attachments, light mode, tablet layout, and home
screen widgets. Section 23 says which of these come first afterwards.

---

## 4. What I found that changes the old plan

I checked the old plan's open questions by reading the published packages and running pi 1.2.0 and
Codex 0.178.0 in a sandbox. Those are the versions the old plan says you have installed. Each finding
below feeds a specific task.

### 4.1 pi never asks for permission by itself

This is the most important finding. pi's own security guide says it "does not ask for approval before
every tool call". The mock screen shows pi asking before it runs a command, but plain pi would just run
it.

The fix is a small pi extension that Cockpit loads into each pi session. It catches every tool call
and asks the phone first. I wrote one and ran it against pi 1.2.0 with a stand-in model:

| Test | Result |
|---|---|
| Waiting for an answer | The command had not run |
| Allow | The file was created |
| Deny with a message | Nothing ran, and the model received the message |
| Garbage answer | Nothing ran |
| Several tool calls at once | pi asks about them one at a time |
| A script that calls two tools in parallel (pi's `codemode`) | It asks for the script, then for each call. Two questions were open at once |
| Another extension changes the command after you approve it | **The changed command ran**, until I locked the input. Now it is blocked |

The last row matters. pi lets extensions rewrite a tool call, and your own extensions load after
Cockpit's. Without the lock, you could approve one command and a different one would run.

The tested code is in task M3-02. pi's `--approve` flag is unrelated: it trusts a project's settings
folder. It does not approve tool calls.

### 4.2 Stop hangs while an approval is open

With a pi approval waiting, I sent `abort` and got no answer for 25 seconds. pi waits for the dialog to
close first. Cancelling the dialog as well stops it at once, and the command does not run.

A second trap: after `abort`, pi carries on with any queued messages. To stop fully, send `clear_queue`
first. The correct Stop sequence is in M3-06.

### 4.3 The risk labels miss common dangerous commands

I ran the current `risk.ts` on real examples:

| Command | Labelled destructive? |
|---|---|
| `rm -rf dist` | Yes |
| `rm -r -f dist` | **No** |
| `rm -R dist` | **No** |
| `git clean -fdx` | **No** |
| `git push origin +main` | **No** |
| `find . -delete` | **No** |
| `cat ~/.ssh/id_rsa` | No, and wrongly labelled as network use |

A `confirm` approval gets no labels at all, whatever its text says. Two consequences:

- M0-05 improves the rules.
- **Labels are only hints.** Cockpit never auto-approves because a label is missing. What runs without
  asking comes from a short list of known commands instead (M4-06, step 10). Pattern matching
  can't recognise every dangerous command.

### 4.4 The event design would lose or double text

Three problems. I confirmed the first two in the current code. The third follows from the design:

1. Applying the same text event twice turns "hi" into "hihi". The reducer does not check seq.
2. An empty ring buffer reports "no gap" for any client. After a daemon restart, a phone that missed
   events would be told it is up to date.
3. If seq restarts lower after a crash, the phone would ignore every new event as old.

Section 7.2 defines rules that prevent all three. It also drops the old plan's `events` table, which
would have written every text fragment to disk.

### 4.5 The shared types are missing fields the app needs

| Missing | Why it matters |
|---|---|
| `clientMsgId` on items | A sent message cannot be matched to its echo, so it would appear twice |
| A way to clear a field | JSON drops `undefined`, so a patch can't remove `pendingApprovalId` or `error` |
| Several questions in one approval | Claude asks 1 to 4 questions at once, and Codex sends a list |
| Queued messages on a session | The app can't show what is waiting |
| What each agent supports | The app can't hide buttons that don't work |

M0-03 adds them.

### 4.6 Codex answers most of its open questions

I started `codex app-server` and completed a handshake and `thread/start`.

- Each message is one line of JSON. There is no `Content-Length` header and no `jsonrpc` field.
- Command and file approvals are answered with `accept`, `acceptForSession`, `decline` or `cancel`.
- `turn/start` and `turn/steer` accept `clientUserMessageId`, which looks made for matching echoes.
- `turn/steer` must name the turn it expects to be running.
- `generate-ts` produces the full type set, and the schema file count matches the old plan (294).

Not tested: a real model turn and a live approval, because the sandbox had no OpenAI access. M6-01
captures those on your Mac.

### 4.7 Claude should use the Agent SDK

The old plan left this open as D8. The SDK's public `canUseTool` callback is made for this: it receives
the tool and its input, and waits for your answer. Underneath, the SDK starts Claude Code with
`--permission-prompt-tool stdio` and exchanges control messages. Building on those raw messages would
mean following an internal format, so use the SDK.

Three traps:

- If you don't set a permission mode, the session may start in `auto`, where Claude Code decides for
  itself. Cockpit must always pass `default`.
- Rules in your own Claude settings can allow a tool before Cockpit is asked, and read-only calls don't
  ask at all. M7-03 handles this.
- SDK 0.3.358 is built for Claude Code 2.1.358. The old plan lists 2.1.215 as installed. M7-01 picks
  one.

### 4.8 Push notifications will not work in Expo Go

Expo's docs say remote push is not supported in Expo Go. You need a development build. On iPhone that
means the $99 per year Apple Developer Program, because free accounts can't use remote push.

So version 1 uses **ntfy**, a free notification app that works alongside Expo Go. Real push is an
optional upgrade in M8-07.

### 4.9 Tailscale can do most of the network security

`tailscale serve` gives the Mac a private HTTPS address on your own network, with a real certificate.
The daemon then listens only on `127.0.0.1`. That removes the old plan's overlay detection, bind
guards, plain HTTP and certificate pinning.

Three things to know:

- Your Mac's Tailscale name is published in a public certificate log. Rename the Mac in Tailscale
  first if its name is personal.
- Every request then reaches the daemon from `127.0.0.1`, so per-IP limits are useless.
- Tailscale's Serve page doesn't mention WebSockets. M2-01 tests this before anything depends on it.

### 4.10 Smaller traps worth knowing in advance

| Trap | Where it is handled |
|---|---|
| pi streams its whole system prompt as a message. It must not reach the timeline | M3-03 |
| pi's tool results arrive twice, as a tool event and as a message | M3-03 |
| pi's "tool started" event comes before the approval, so a card would say running while it waits | M3-03 |
| pi's `abort` answers only once idle, so a 5 second timeout is wrong | M3-01 |
| pi's context figures are `null` right after compaction | M3-03 |
| pi's RPC `bash` command skips the approval gate, so the phone must never reach it | M3-01 |
| React Native's WebSocket takes headers as its third argument. The old plan's sample passes them second | M2-04 |
| On Android, React Native adds an `Origin` header, so "reject any Origin" would break the app | M1-06 |
| Programs started by macOS at login don't see keys from your shell setup | M5-01 |
| macOS protects `~/Documents`, which is the default repo folder, from background programs | M5-01 |
| Process IDs get reused, so killing a saved ID can hit the wrong program | M1-08 |

---

## 5. Decisions

### 5.1 Settled in this plan

| # | Decision | Why |
|---|---|---|
| P1 | Build a fake agent first, then the phone connection, then pi | Sync bugs are far easier to find when the agent is predictable |
| P2 | One agent at a time: pi, then Codex, then Claude | The old plan's order. pi proves the design |
| P3 | Notifications and background running come before Codex | Without them you can't leave the desk, so it isn't useful yet |
| P4 | Approvals fail closed | Silence, errors and crashes all mean no |
| P5 | No automatic approval based on risk labels | See 4.3 |
| P6 | No "skip all permissions" option anywhere | One setting would undo every other protection here |
| P7 | No `events` table. State tables, memory ring and snapshots instead | Fewer writes, fewer ways to drift |
| P8 | The daemon listens on `127.0.0.1` only. Tailscale Serve is the way in | See 4.9 |
| P9 | ntfy first, Expo push optional | See 4.8 |
| P10 | Claude through the Agent SDK in a helper process | See 4.7. Closes D8 |
| P11 | Pending approvals are cancelled when the daemon restarts | The agent process died with it, so the question no longer exists |
| P12 | Keep the flat "instrument" look already built | It is what you designed. Section 4 of the old plan is out of date |
| P13 | Dark mode only in version 1 | All screens assume it |
| P14 | Keep the current scroll view in sessions. Load 100 items at a time | Seven commits went into getting its keyboard behaviour right |
| P15 | Pin agent versions and check for drift | All three protocols change often |
| P16 | iPhone is the phone we build for and test on | You confirmed it. Shared code should still run on Android, but nothing here is tested there |

### 5.2 Yours to confirm

None of these stops M0 or M1.

| # | Question | My default | Needed by |
|---|---|---|---|
| Q2 | Is Tailscale fine on both devices? | Yes | M2-01 |
| Q3 | Is ntfy fine for version 1, or do you want to pay for Apple's program? | ntfy | M5-03 |
| Q4 | May file edits skip approval if you turn that on for a session? | Yes, off by default | M4-06 |
| Q5 | Which commit style should be the rule? | The one you already use, `Feat (App) : …`. Now written in `AGENTS.md`; say so if you want another | M0-01 |

---

## 6. How the finished system fits together

### 6.1 The pieces

```
  Phone                              Mac
 ┌───────────────────┐   private    ┌──────────────────────────────────────────────┐
 │ Cockpit app       │   HTTPS      │ tailscale serve  ──▶  127.0.0.1:4318         │
 │                   │◀────────────▶│                         │                    │
 │  screens          │              │                   ┌─────▼──────┐             │
 │  store + reducer  │   REST:      │                   │   server   │ auth, REST, │
 │  sync client      │   actions    │                   └─────┬──────┘ WebSocket   │
 │  secure storage   │   WebSocket: │                   ┌─────▼──────┐             │
 └───────────────────┘   updates    │                   │    hub     │ state, seq  │
                                    │                   └─┬────┬────┬┘             │
 ┌───────────────────┐   generic    │        ┌──────────┐ │    │    │ ┌──────────┐ │
 │ ntfy app          │◀─ message ───┼────────│ notifier │◀┘    │    └▶│  sqlite  │ │
 └───────────────────┘              │        └──────────┘      │      └──────────┘ │
                                    │                    ┌─────▼──────┐            │
                                    │                    │  adapters  │            │
                                    │                    └─┬────┬────┬┘            │
                                    │          ┌───────────┘    │    └──────────┐  │
                                    │          ▼                ▼               ▼  │
                                    │   pi + gate ext.    codex app-server  Claude │
                                    │                                       helper │
                                    └──────────────────────────────────────────────┘
```

### 6.2 What happens when you tap Allow

1. The app disables the buttons and sends `POST /v1/approvals/:id/resolve`.
2. The daemon checks the device, then that the approval is still waiting.
3. It marks the approval as being answered, so a second tap gets "already answered".
4. The adapter sends the answer to the agent.
5. The daemon saves the result and writes an audit entry.
6. It emits `approval_resolved`, then the session's new status.
7. Every connected phone updates from those events.
8. The agent runs the command, and its output streams in.

If step 4 fails, the approval is closed as cancelled with a clear error. If Cockpit can't tell whether
the agent received the answer, it says so. It never claims the command was blocked when it might have
run.

### 6.3 Files at the end

```
packages/
  protocol/src/
    types.ts  guards.ts  ids.ts         extended in M0
    api.ts                              M0   REST request and response types
  daemon/
    src/
      main.ts  cli.ts  daemon.ts        M1   entry, commands, startup order
      store.ts  migrations.ts           M1   sqlite
      hub.ts                            M1   events, seq, live state, snapshots
      approvals.ts                      M1   approval lifecycle
      auth.ts  pairing.ts               M1/2 devices, tokens, pairing
      requests.ts  body.ts  errors.ts   M1   safe repeats, size limits, errors the phone may see
      server.ts  routes/*.ts  ws.ts     M1   HTTP and WebSocket
      sessions.ts                       M1   create, attach, send, stop, detach
      process.ts                        M1   child processes, cleanup
      doctor.ts                         M3   health checks
      repos.ts                          M4   finds git repos
      notify.ts  keepawake.ts           M5
      adapters/
        types.ts  registry.ts  fake.ts  M1   the fake is for development and tests
        pi.ts  pi-map.ts  pi-history.ts M3/4
        codex.ts  codex-rpc.ts  codex-map.ts  codex-gen/     M6
        claude.ts  claude-map.ts        M7
      util/  log.ts  diff.ts  (plus the existing ones)
    extensions/cockpit-gate.ts          M3   loaded into pi
    helpers/claude-helper.ts            M7   hosts the Agent SDK
    test/  fakes/  fixtures/  chaos/  perf/
apps/mobile/
  app/  onboarding.tsx  pair.tsx  settings/*   M2/4
  src/
    net/  api.ts  socket.ts  sync.ts    M2
    state/  store.ts  selectors.ts  outbox.ts  reducer.ts
    util/  time.ts
    ui/                                 the existing components
scripts/  e2e-local.ts  install.ts      M1/5
```

Keep the existing `src/ui` folder. The old plan calls it `components`, so M0-02 corrects the coverage
config to match.

---

## 7. Contracts every task must follow

These are the rules that hold the parts together. If a task needs to break one, change this section
first, in its own commit.

### 7.1 Protocol additions

Made in M0-03. They only add fields, so the existing tests stay valid.

```ts
// Session
queue?: { steering: string[]; followUp: string[] };
approvalMode?: ApprovalMode;

export type ApprovalMode = "ask" | "auto_edits";

// TimelineItem
clientMsgId?: string;              // set on user messages sent from a phone

// session_patch: null removes a field, a missing key leaves it alone
export type SessionPatch = { [K in keyof Session]?: Session[K] | null };

// AgentHealth
capabilities?: AgentCapabilities;

export interface AgentCapabilities {
  steer: boolean;
  followUp: boolean;
  rename: boolean;
  setModel: boolean;
  setThinking: boolean;
  allowAlways: boolean;
  denyMessage: boolean;
}

// Approval
questions?: ApprovalQuestion[];
reason?: string;                   // the agent's own explanation

export interface ApprovalQuestion {
  id: string;
  header?: string;
  question: string;
  options?: Array<{ label: string; description?: string }>;
  multiSelect?: boolean;
  allowOther?: boolean;
  isSecret?: boolean;
}

// CreateSessionInput
clientReqId?: string;              // makes a double tap on Start safe
approvalMode?: ApprovalMode;

// What the phone sends. The daemon adds `by` and `at` itself.
export interface ResolveApprovalInput {
  decision: "allow_once" | "allow_always" | "deny" | "deny_with_message";
  message?: string;
  value?: string;
  answers?: Record<string, string[]>;   // keyed by question id
}

// Snapshots
export interface InboxSnapshot {
  daemonId: string;
  seq: number;
  sessions: Session[];
  approvals: Approval[];               // pending only
  agents: Record<AgentKind, AgentHealth>;
}

export interface ItemsPage {
  seq: number;
  items: TimelineItem[];               // oldest first
  hasMore: boolean;
}
```

`ApprovalResolution` also gains `answers`. Never store the answer to a question marked `isSecret`.

### 7.2 Keeping the phone in sync

**On the daemon:**

1. One counter for the whole daemon. Every event takes the next number, text fragments included.
2. Heartbeats carry the current seq and do not use up a number. They never enter the ring buffer,
   because it rejects anything that isn't the next number.
3. Seq never goes backwards, even after a crash. The daemon reserves numbers in blocks of 1,000: before
   using a number past the reserved limit, it saves a new limit to `kv.seq_reserved`. On start it
   continues from the saved limit. Skipped numbers between runs are fine.
4. Text fragments live in memory. Item text is written to disk every 250 ms at most, and always when
   the item ends.
5. A snapshot reads state and seq together, in one synchronous step, from memory where memory is
   newer than disk. The rule is: a snapshot at seq N includes every event up to N and none after.
6. When a client resumes from `lastSeq`:

| Case | Daemon does |
|---|---|
| `lastSeq` equals current seq | Sends nothing |
| Every later event is still in the ring | Replays them in order |
| The ring is empty, or starts too late | Sends `resync` |
| `lastSeq` is higher than current seq | Sends `resync` |

**On the phone:**

1. Remember `daemonId` and `lastSeq`.
2. If `hello` shows a different `daemonId`, drop all cached state and take a fresh snapshot.
3. Ignore any event whose seq is not above `lastSeq`. Heartbeats skip this check.
4. Each open session also remembers the seq of its loaded items. Ignore item events at or below it.
5. Ignore item events for sessions that haven't been loaded. Opening one loads it.
6. While a snapshot is loading, hold incoming events, then apply the ones newer than the snapshot.
7. On `resync`, load the inbox snapshot again, then the open session.

These checks go in a new file, `sync.ts`, that wraps `applyEvent`. The reducer stays simple and its
tests stay untouched.

The daemon's ID is created with the database. Deleting the database therefore gives a new ID, and every
phone starts fresh.

### 7.3 REST API

Everything sits under `/v1` and needs `Authorization: Bearer <device token>`, apart from `/health` and
pairing.

| Method and path | Purpose | Milestone |
|---|---|---|
| `GET /health` | `{ ok, version }` and nothing else | M1 |
| `POST /v1/pair/exchange` | Swap a pairing secret for a device token | M2 |
| `POST /v1/pairings`, `GET /v1/pairings/:id` | Make a pairing code and follow it. Only from the Mac | M2 |
| `POST /v1/pairings/:id/answer` | Say yes or no to the phone that is asking. Only from the Mac | M2 |
| `GET /v1/me` | This device and the daemon | M1 |
| `GET /v1/snapshot` | `InboxSnapshot` | M1 |
| `GET /v1/sessions/:id` | One session | M1 |
| `GET /v1/sessions/:id/items?before=&limit=` | `ItemsPage`, newest page first, 100 by default | M1 |
| `GET /v1/items/:id/output` | Full tool output when it was shortened | M4 |
| `POST /v1/sessions` | Start or resume a session | M1 |
| `POST /v1/sessions/:id/messages` | Send, steer or queue | M1 |
| `POST /v1/sessions/:id/stop` | Stop the current run | M1 |
| `POST /v1/sessions/:id/read` | Clear the unread mark | M1 |
| `GET /v1/approvals/:id` | One approval, pending or closed | M1 |
| `POST /v1/approvals/:id/resolve` | Answer an approval | M1 |
| `GET /v1/devices`, `DELETE /v1/devices/:id` | List and remove phones | M2 |
| `PATCH /v1/sessions/:id` | Title, model, thinking, approval mode, hidden | M4 |
| `DELETE /v1/sessions/:id` | Stop a chat and delete it for good, with what the agent saved of it | M4 |
| `DELETE /v1/sessions/:id/queue` | Clear queued messages and return them | M4 |
| `POST /v1/sessions/:id/detach` | Release it and return the command to continue on the Mac | M4 |
| `POST /v1/sessions/:id/attach` | Take it back | M4 |
| `GET /v1/repos` | Repos and recent folders | M4 |
| `GET /v1/agents/:agent/models` | Models and thinking levels | M4 |
| `GET /v1/agents/:agent/history?cwd=` | Sessions made outside Cockpit | M4 |
| `GET /v1/rules`, `DELETE /v1/rules/:id` | "Always allow" rules | M4 |
| `GET /v1/audit?limit=` | Recent decisions | M4 |
| `GET /v1/diagnostics` | Versions, counts and recent errors, redacted | M4 |
| `GET/POST /v1/settings/notifications` | Notifications on or off, and the ntfy topic | M5 |
| `POST /v1/settings/notifications/test` | Send a test message, or say why it failed | M5 |

**Errors** always look the same:

```json
{ "error": { "code": "conflict", "message": "This was already answered.", "detail": {} } }
```

| Code | Status | The app shows |
|---|---|---|
| `bad_request` | 400 | The message |
| `unauthorized` | 401 | Pairing screen |
| `forbidden` | 403 | The message. Used for a wrong `Host` or `Origin` |
| `not_found` | 404 | "This is no longer available" |
| `conflict` | 409 | Refreshes that item |
| `too_large` | 413 | The message |
| `rate_limited` | 429 | Waits, then retries |
| `agent_unavailable` | 503 | What to run on the Mac |
| `internal` | 500 | "Something went wrong on the Mac", with a retry |

**Repeating a request is always safe:**

| Request | Key | Kept for |
|---|---|---|
| Send a message | `sessionId` + `clientMsgId` | 24 hours |
| Start a session | `clientReqId` | 1 hour |
| Answer an approval | Approval ID. The first answer wins | For good |

A repeat with the same key returns the first result. It does not act twice. If the daemon crashed
between passing a message to the agent and saving the result, a repeat reports "may already have been
sent" and lets you decide.

### 7.4 WebSocket

- Connect to `GET /v1/ws` with the same `Authorization` header.
- The daemon sends `hello`. The phone sends `resume`. The daemon replays or asks for a resync.
- The daemon sends a heartbeat every 15 seconds. If the phone hears nothing for 35 seconds, it closes
  the connection and reconnects.
- The phone may send `resume`, `ping` and `presence`. All actions go through REST.
- No event is larger than 64 KB. Longer tool output is cut, and the full text is fetched on request.
  Long messages and diffs are marked as shortened and fetched the same way.
- If a phone falls more than 1 MB behind, the daemon closes its connection with code 1013. The phone
  reconnects and resyncs.

| Close code | Meaning | The phone |
|---|---|---|
| 4001 | The device was removed | Forgets its token and shows pairing |
| 1001 | Daemon is stopping | Reconnects |
| 1013 | Too far behind | Waits 2 seconds and reconnects |
| Anything else | Network trouble | Reconnects, waiting 0.5 to 8 seconds with some randomness |

### 7.5 Approval lifecycle

```
             ┌──────────── agent withdraws, run stops, process dies ──▶ cancelled
 created ─▶ pending ─▶ resolving ─▶ resolved
             └──────────── the agent's own time limit passes ─────────▶ expired
```

1. `resolving` exists only inside the daemon. Phones see `pending` until the agent has the answer.
2. Only a person allows anything, by tapping or through a mode or rule they turned on.
3. A session can have several approvals waiting. `needs_you` lasts until all are closed.
   `pendingApprovalId` always points at the oldest one.
4. Closing a run cancels its approvals before the session goes idle.
5. Every outcome is written to the audit log with the device, time, decision and a redacted preview.
6. The phone shows the whole command. It may scroll, but it is never shortened with "…" on the sheet,
   because the dangerous part could be in the hidden half.
7. The command is shown as plain text. Invisible and direction-changing characters are made visible.

### 7.6 Session status

| Status | Means | Set when |
|---|---|---|
| `connecting` | Starting the agent process | Create or attach |
| `idle` | Ready | The run has fully finished |
| `running` | Working | The agent accepted a prompt |
| `needs_you` | Blocked on you | One or more approvals are pending |
| `error` | The last run or the process failed | Failure after all retries |
| `closed` | Not attached. Can be reopened | Detached, or the daemon restarted |

The daemon works this out. The phone only displays it. When the daemon starts, every session that was
attached becomes `closed`. One that was `running` or `needs_you` also gets the notice "Cockpit restarted
during this run". Sending a message to a closed session reopens it first.

### 7.7 Database

SQLite at `~/.cockpit/state.db`, readable only by you. Start from Appendix G of the old plan, with
these changes:

- No `events` table.
- `items` gains `native_key`, unique per session, so importing history twice adds nothing.
- `sessions` gains `approval_mode`, `native_cursor` (the last agent entry seen), `hidden` and `queue`.
- A new `requests` table: `key`, `created_at`, `state`, `response`. This makes repeats safe.
- A new `rules` table for "always allow": `id`, `agent`, `repo_path`, `tool`, `match`, `created_at`,
  `device_id`.
- A new `pairings` table: `id`, `secret_hash`, `code_hash`, `expires_at`, `used_at`, `attempts`. Not used:
  a pairing ends with its terminal, so the daemon keeps the hashes in memory only.
- `PRAGMA busy_timeout = 5000`.

Migrations are numbered and run in a transaction. The daemon copies the database before migrating, and
refuses to open one made by a newer version.

### 7.8 Adapter interface

This replaces the interface in section 10 of the old plan:

```ts
export interface AgentAdapter {
  readonly agent: AgentKind;
  health(): Promise<AgentHealth>;                         // includes capabilities
  models(cwd?: string): Promise<ModelCatalog>;
  history(cwd?: string): Promise<NativeSessionRef[]>;
  attach(input: AttachInput, sink: AdapterSink): Promise<AttachedSession>;
  shutdown(): Promise<void>;
  handoffCommand(session: Session): string;
}

export interface AttachedSession {
  readonly nativeId: string;
  send(input: { text: string; clientMsgId: string; disposition: Disposition }): Promise<SendResult>;
  stop(): Promise<{ clearedQueue: string[] }>;
  resolve(approval: Approval, answer: ResolveApprovalInput): Promise<void>;
  configure(patch: ConfigurePatch): Promise<void>;
  clearQueue(): Promise<{ steering: string[]; followUp: string[] }>;
  detach(): Promise<void>;
}
```

- Each session gets its own object, so an adapter can't mix sessions up.
- Translating agent messages into events is a pure function in a `*-map.ts` file. It does no I/O, so
  it can be tested from recorded files.
- Adapters never assign seq, touch the database or know about phones.
- Unknown messages are logged and skipped. They never crash the daemon.

### 7.9 Security rules

1. Listen on `127.0.0.1`. Refuse to start on any other address unless the config says so explicitly.
2. Check the `Host` header against the known list: `127.0.0.1`, `localhost` and your Tailscale name.
   This stops a web page from reaching the daemon through a trick DNS name.
3. Accept a missing `Origin`, or one that matches the host. Reject all others.
4. Device tokens are 32 random bytes. Store only their SHA-256 hash. Compare in constant time.
5. Login failures are limited across the whole daemon, not per IP. See 4.9. The limit applies only to
   failures, so an attacker can't lock out a paired phone.
6. Start agents with argument lists, never through a shell string.
7. Before starting a session, resolve the folder's real path and check that it is inside an allowed
   root.
8. Notifications contain the agent's name and the kind of event. They never contain commands, code,
   file names or repo names.
9. Logs go through `redactForLog`. Never log a request body.
10. Nothing in this public repo may contain your username, paths, hostnames, email or tokens.

---

## 8. Milestones at a glance

| | Milestone | Tasks | You can then |
|---|---|---:|---|
| M0 | Fix the foundations | 7 | Trust the gate, the types and the risk labels |
| M1 | Daemon core with a fake agent | 10 | Drive a fake session from the terminal |
| M2 | The phone goes live | 9 | Approve a fake request on your real phone |
| M3 | Real pi, real approvals | 8 | **Approve a real pi command from your phone** |
| M4 | Complete daily use with pi | 9 | Start, resume, configure and hand off sessions |
| M5 | Away from the desk | 6 | Leave the house and be notified |
| M6 | Codex | 7 | Use two agents in one inbox |
| M7 | Claude | 7 | Use all three |
| M8 | Hardening | 7 | Rely on it |
| M9 | Release | 4 | Let other people install it |

That is 74 tasks.

**What can move:** M6 and M7 can swap. M5 can come before M4 if you want notifications sooner. M8-07,
real push, can happen any time after M5.

**The point that matters most is the end of M3.** Everything before it is preparation. If the
experience isn't good there, fix it before adding agents.

**What has to come before what:**

```
M0-01 ─▶ M0-02 ─▶ M0-03 ─┬─▶ M0-04 ───────────────────────────┐
                         ├─▶ M1-02 ─▶ M1-03 ─▶ M1-04 ─▶ M1-05  │
                         │                                │   │
M0-05, M0-06 (any time)  │            M1-06 ◀─────────────┘   │
                         │              ▼                     │
                         │            M1-07 ─▶ M1-08 ─▶ M1-09 │
                         │                                ▼   ▼
M2-01 (needs M1-09) ─────┼───────────▶ M2-03 ─▶ M2-04 ─▶ M2-05 ─▶ M2-06 ─▶ M2-07 ─▶ M2-08
                         │                                                          ▼
M0-07 ───────────────────┴─▶ M3-01, M3-02, M3-03 ─▶ M3-04 ───────────────────────▶ M3-05
```

---

## 9. M0: Fix the foundations

**Why first:** every later task builds on these types and is checked by this gate.

### M0-01 Tidy the documents

- **Goal:** one copy of each document, and no stale claims.
- **Size:** S
- **Files:** root `COCKPIT_PLAN.md`, root `IMPLEMENTATION.md`, `docs/*`, `README.md`, `AGENTS.md`,
  `PLAN.md`
- **Steps:**
  1. Put this file at `PLAN.md` in the repo root.
  2. Compare the two copies of `IMPLEMENTATION.md`, keep the one in `docs/`, and tick only what exists.
  3. Delete the root copies of `COCKPIT_PLAN.md` and `IMPLEMENTATION.md`.
  4. Add a note at the top of both remaining files: "Reference only. `PLAN.md` is the current plan."
  5. In the README, replace the Phase 0 status with a short, true one and link to `PLAN.md`.
  6. Settle the commit style (Q5) and write the chosen one in `AGENTS.md`.
  7. Fix any link in `AGENTS.md` that pointed at a deleted copy.
- **Tests:** none. Run the gate.
- **Done when:** `git ls-files | grep -c COCKPIT_PLAN` prints 1 and every link in the README opens.

### M0-02 Make the gate honest

- **Goal:** the gate checks what the rules say it checks.
- **Size:** M
- **Files:** `package.json`, `biome.json`, `scripts/coverage.config.ts`, `AGENTS.md`,
  `packages/daemon/src/config.ts`, `docs/`
- **Steps:**
  1. Add `apps/mobile/app` and `apps/mobile/src` to linting and formatting. Fix what it finds in a
     commit of its own, with no behaviour changes.
  2. Point the coverage row `app/components` at `apps/mobile/src/ui/`, but only once component tests
     exist, in M2-09. Until then, add a comment saying so.
  3. Update the daemon core list in the coverage config. It names `events.ts` and `push.ts`, which are
     `hub.ts` and `notify.ts` in this plan. If this isn't done, those files escape the stricter floor.
  4. Bun's coverage report has no branch data, so the branch floors never apply. Change the 80% branch
     claim in `AGENTS.md` to say so, and that mutation testing covers this instead.
  5. Pin `@types/bun` to the version in `bun.lock`. It is currently `latest`.
  6. Record the contrast change from commit `9b93581`. Either restore the floor of 6 and adjust the
     colour, or keep 4.5, which is the accepted accessibility minimum for text, and write down why.
  7. Change the config defaults to match section 5: `hosts` is `127.0.0.1` only, `push.provider` is
     `ntfy`, and the Claude adapter is `agent-sdk`.
- **Needs your OK:** step 7 changes lines in `config.test.ts` that check the old defaults. `AGENTS.md`
  says tests are never edited to pass. This is a real change of requirements, not a dodge, so approve it
  explicitly and commit it on its own.
- **Tests:** new config cases for the new defaults.
- **Done when:** a deliberate lint error in `apps/` fails the gate.

### M0-03 Extend the protocol

- **Goal:** the types in 7.1 exist and are validated.
- **Size:** M
- **Depends on:** M0-02
- **Files:** `packages/protocol/src/types.ts`, `guards.ts`, new `api.ts`, tests
- **Steps:**
  1. Write failing tests for each new field and input type.
  2. Add the types from 7.1 exactly as written.
  3. Add guards: `isSessionPatch`, `isResolveApprovalInput`, `isInboxSnapshot`, `isItemsPage`,
     `isClientFrame`.
  4. Make sure the guards check the fields inside a `session_patch` or `item_update` patch, and the
     contents of diffs, not only that they are objects.
  5. Put the REST request, response and error types in `api.ts`, so the daemon and the app share them.
  6. Limit sizes in the input guards: prompts up to 100,000 characters, titles up to 200.
  7. Settle one name for the resync message. The code says `resync`. Correct the old plan's
     `resync_required`.
- **Tests:** valid, missing, wrong type and extra field for each guard. A property test that no guard
  throws on random input.
- **Done when:** the existing guard tests pass unchanged and the mutation score stays above 80%.

### M0-04 Handle the new fields in the reducer

- **Goal:** the app's state logic supports clearing fields and several approvals at once.
- **Size:** S
- **Depends on:** M0-03
- **Files:** `apps/mobile/src/state/reducer.ts`, new test file `reducer-approvals.test.ts`
- **Steps:**
  1. In `session_patch`, a `null` value removes the field.
  2. In `approval_resolved`, set the status from the decision: `expired` gives expired, `cancel` gives
     cancelled, everything else gives resolved.
  3. When an approval closes and another is pending in the same session, point `pendingApprovalId` at
     the oldest remaining one.
  4. Don't change how duplicates behave here. That belongs in `sync.ts`, in M2-05.
- **Tests:** two approvals closed in both orders, each decision type, and `null` clearing `error`.
- **Done when:** the existing reducer tests pass without edits.

### M0-05 Strengthen the risk labels

- **Goal:** the examples in 4.3 are labelled correctly.
- **Size:** M
- **Files:** `packages/daemon/src/util/risk.ts`, `packages/protocol/src/types.ts`, new
  `risk-commands.test.ts`
- **Steps:**
  1. Write a failing table test containing every command in 4.3, plus those below.
  2. Split a command into parts at `;`, `&&`, `||`, `|` and new lines, respecting quotes. Check each
     part by its program name and flags, not with one large pattern.
  3. Recognise as destructive:
     - `rm` with any recursive flag, in any order or spelling
     - `git clean -f`, `git checkout -- .`, `git restore .`, `git branch -D`, and pushes with `+`,
       `--force` or `--delete`
     - `find … -delete`, `find … -exec rm`, `truncate`, `shred`
     - `diskutil erase…`, `shutdown`, `reboot`, `killall`, `launchctl bootout`
     - `npm publish`, `bun publish`, `gh repo delete`, `gh release delete`
     - SQL containing `DROP`, `TRUNCATE`, or `DELETE` without `WHERE`
  4. Recognise as network use: `git push`, `git pull`, `git fetch`, `git clone`, `npm`, `bun` and `pip`
     installs, `npx`, `bunx`, `gh`, `rsync`, `curl` and `wget`.
  5. Stop matching program names inside paths, so `~/.ssh/id_rsa` is not network use.
  6. Look inside `bash -c "…"`, `sh -c`, `eval`, `$(…)` and `xargs`.
  7. When something can't be understood, add a new label, `opaque`, shown as "HARD TO CHECK". Examples
     are `python -c`, `node -e` and encoded text piped into a shell. Add it to the protocol too.
  8. Treat absolute paths to `.ssh`, `.aws`, `.gnupg` and `.config` as sensitive. Today only the `~`
     and `$HOME` forms count.
  9. Look for a command inside `confirm` approvals.
- **Tests:** at least 80 table rows, including safe commands that must not be labelled destructive:
  `ls`, `git status`, `bun test`, `rm file.txt`, `grep -rf patterns src`.
- **Done when:** the table passes, and the existing risk tests pass unchanged.

### M0-06 Close the redaction gaps and protect the public repo

- **Goal:** Cockpit's own secrets never reach a log, and personal details never reach GitHub again.
- **Size:** S
- **Files:** `packages/daemon/src/util/redact.ts`, `scripts/scan-private.ts`, `scripts/gate.sh`
- **Steps:**
  1. Redact Expo push tokens, Cockpit device tokens, pairing links including the 6-digit code, ntfy
     topic addresses, and `*.ts.net` host names.
  2. Write `scan-private.ts`. It fails if a tracked file contains a real home path such as
     `/Users/<name>` (allowing the placeholder `you`) or a real `.ts.net` address.
  3. Let it also read extra patterns from `.gate/private-patterns.txt`, which git already ignores. Put
     your username and email there. Never put them in the script, because the script is public.
  4. Add it to the gate, before the tests. Make the message name the file and line, but not print the
     private text, since GitHub's logs are public too.
- **Tests:** redaction cases for each new pattern. Scanner cases built from made-up names.
- **Done when:** adding a fake home path to a doc fails the gate.

### M0-07 Record real pi conversations

- **Goal:** recordings to build the pi adapter against.
- **Size:** M
- **Runs on:** your Mac, because it needs your pi and a model. It uses a small amount of credit.
- **Files:** `packages/daemon/scripts/capture-pi.ts`, `packages/daemon/test/fixtures/pi/*.jsonl`
- **Steps:**
  1. Extend the capture script to run a scripted conversation in a temporary folder. Record both
     directions, with a time offset on each line.
  2. Load a development copy of the gate extension from M3-02, so approvals are recorded too.
  3. Record these, each in its own file:

     | File | Contents |
     |---|---|
     | `text.jsonl` | A prompt with a plain answer |
     | `thinking.jsonl` | A model that shows its thinking |
     | `tools.jsonl` | Read, edit, write and bash |
     | `approve.jsonl`, `deny.jsonl` | One of each, with the answer |
     | `steer.jsonl` | A message sent during a run, and one queued |
     | `stop.jsonl` | Stop during text, and stop during an approval |
     | `error.jsonl` | A wrong model name or key |
     | `compact.jsonl` | A manual compaction |
     | `entries.jsonl` | `get_entries`, with and without `since` |

  4. Teach the scrubber to remove the system prompt text, your skills, model provider addresses and
     paths.
  5. Read every file yourself before committing. They go into a public repo.
- **Tests:** each file parses, has no secrets, and contains the event types it is named for.
- **Done when:** `bun run scrub:check` passes and the README in that folder says how to re-record.

**M0 is done when** the gate passes, all seven tasks are ticked, and nothing visible has changed in
the app.

---

## 10. M1: Daemon core with a fake agent

**Result:** `cockpitd` runs, stores sessions, streams events and handles approvals, all driven by a
fake agent you control. No phone and no AI cost.

### M1-01 Logging and child processes

- **Goal:** two small building blocks everything else uses.
- **Size:** S
- **Files:** `src/util/log.ts`, `src/process.ts`
- **Steps:**
  1. Logger: one JSON object per line with time, level, message and context. Every value passes
     through `redactForLog`. Keep the last 50 warnings and errors in memory for diagnostics.
  2. Process wrapper around `Bun.spawn`: argument list only, chosen environment, `stdout` through
     `JsonlStreamReader`, `stderr` to the log, and an `onExit` that fires exactly once.
  3. Writes wait when the child's input is full.
  4. Closing: close input, wait 3 seconds, send `SIGTERM`, wait 2 seconds, send `SIGKILL`.
- **Tests:** a tiny child script that echoes, floods, ignores `SIGTERM`, crashes, or prints half a line
  and exits.
- **Done when:** no test leaves a process running.

### M1-02 Database

- **Goal:** state survives a restart.
- **Size:** L
- **Depends on:** M0-03
- **Files:** `src/store.ts`, `src/migrations.ts`, `test/store.test.ts`, `test/migrations.test.ts`
- **Steps:**
  1. Open the database with the settings in 7.7. Create `~/.cockpit` with mode 0700 and the file with
     0600.
  2. Write migration 1 with every table in 7.7.
  3. Add typed methods, with no SQL outside this file: `upsertSession`, `patchSession`, `getSession`,
     `listSessions`, `upsertItem`, `listItems(sessionId, before, limit)`, `insertApproval`,
     `closeApproval`, `getApproval`, `pendingApprovals`, `addAudit`, `getKv`, `setKv`,
     `rememberRequest`.
  4. Put each event's writes in one transaction.
  5. If a row holds broken JSON, log it and skip it.
  6. Clean-up, at start and then daily: requests over 24 hours old, used pairings, audit rows past
     5,000, and full tool output over 30 days old. Keep previews.
- **Tests:** reopen and compare, paging at the edges, duplicate `native_key`, a broken row, a full disk
  (simulated), a newer database version, and file permissions.
- **Done when:** the store has over 90% line coverage and is added to `mutation.config.ts`.

### M1-03 The hub

- **Goal:** one place that owns live state, numbers events and sends them out.
- **Size:** L
- **Depends on:** M1-02
- **Files:** `src/hub.ts`, `test/hub.test.ts`
- **Steps:**
  1. Reserve seq in blocks as described in 7.2.
  2. `emit(event)`: number it, save it, update live state, add it to the ring, send it to subscribers.
     If saving fails, don't send. Log it and mark the daemon unhealthy.
  3. Keep streaming item text in memory. Write it at most every 250 ms, and when the item ends.
  4. Join text fragments that arrive within 30 ms into one event, so a fast model doesn't send
     hundreds per second. Send what is waiting before any other event for that session, to keep order.
  5. Write `inboxSnapshot()` and `itemsPage()` so they follow snapshot rule 5.
  6. Write `resume(lastSeq)`, returning either a replay or a resync, using the table in 7.2. Don't
     rely on `RingBuffer.isGap` alone, because it says "no gap" when empty.
  7. Mark a session unread when something happens and no phone has it open.
- **Tests:**
  - each row of the resume table
  - crash after reserving: the next seq is higher
  - a snapshot taken mid-stream, plus later events, equals the full history
  - one slow or throwing subscriber doesn't affect the others
  - a property test: any mix of disconnects and resumes ends in the same state
- **Done when:** the property test passes 1,000 random runs, and the hub is a mutation target.

### M1-04 Approval manager

- **Goal:** the lifecycle in 7.5, with no way to allow something by accident.
- **Size:** M
- **Depends on:** M1-03
- **Files:** `src/approvals.ts`, `test/approvals.test.ts`
- **Steps:**
  1. `open(approval)`: add risk labels, save, emit `approval_request`, set `needs_you`.
  2. `resolve(id, input, device)`: check it is pending, mark it resolving, call the adapter, save, write
     the audit row, emit.
  3. If the adapter throws, close the approval as cancelled with an error notice. Never retry an allow.
     If the answer may have been delivered, say "outcome unknown" in the notice and the audit log.
  4. `cancelAll(sessionId, reason)` for stops, exits and restarts.
  5. Expiry: when the agent gave a time limit, close it as expired when the time passes.
  6. Check the answer fits the question. A `select` answer must be one of the options. `allow_always`
     needs `allowAlways: true`.
  7. Return to `running` only when nothing else is pending.
- **Tests:** two answers at once (exactly one wins), answer after cancel, adapter failure, expiry racing
  an answer, several pending, and a wrong option.
- **Done when:** a test proves that the manager sends an allow only from `resolve` with an allow
  decision. M4-06 later adds modes and rules, with tests of their own.

### M1-05 Adapter interface and fake agent

- **Goal:** a stand-in agent that behaves like a real one, on demand.
- **Size:** L
- **Depends on:** M1-04
- **Files:** `src/adapters/types.ts`, `registry.ts`, `fake.ts`, `src/sessions.ts`
- **Steps:**
  1. Write the interface from 7.8.
  2. Build the fake. The first word of the prompt picks a scenario:

     | Prompt starts with | Behaviour |
     |---|---|
     | `say` | Streams text word by word |
     | `think` | Thinking, then text |
     | `run` | A tool card that needs approval, then output |
     | `edit` | An edit that needs approval, with a diff. `edit more` has a long one |
     | `risky` | Asks to delete a folder, and never does |
     | `ask` | A multiple-choice question. `ask text`, `ask note` and `ask several` ask for other answers |
     | `two` | Two approvals waiting at once |
     | `slow` | Works for 60 seconds, for testing Stop |
     | `long` | 500 items |
     | `crash` | Dies mid-run |
     | `fail` | Ends with an error |

  3. Show fakes as `pi` sessions, so the protocol doesn't need a fourth agent. Enable it only when
     `COCKPIT_FAKE_AGENT=1`, and prefix titles with "FAKE".
  4. `SessionManager` handles create, send, stop, attach and detach, and enforces
     `limits.maxAttachedSessions`. At the limit, release the longest-idle session. Never one that is
     working or waiting.
  5. Release idle sessions after `idleDetachMinutes`. Each open agent uses memory.
  6. Start the shared adapter test suite (19.3) and run it against the fake.
- **Tests:** every scenario, and the shared suite.
- **Done when:** the `run` scenario writes its marker file only after an allow.

### M1-06 HTTP server and login

- **Goal:** a locked-down local API.
- **Size:** L
- **Depends on:** M1-05
- **Files:** `src/server.ts`, `src/auth.ts`, `src/routes/*.ts`
- **Steps:**
  1. `Bun.serve` on `127.0.0.1`. Apply rules 1 to 5 of section 7.9.
  2. Order of checks: host, origin, size, login, rate limit, route.
  3. Token format: `<deviceId>.<secret>`. Look up the device, then compare hashes in constant time.
     Do the same amount of work for an unknown device.
  4. Add the M1 routes from 7.3. Validate every body with the shared guards.
  5. Turn every thrown error into the standard shape. Never return a stack trace.
  6. Limit bodies to 1 MB.
  7. Save each repeatable request in `requests` as "started" before acting, and with its result after.
     A "started" row with no result is how a repeat knows to say "may already have been sent".
- **Tests:** each route's success and failure, wrong host, wrong origin, Android's own origin, missing,
  bad and removed tokens, oversized bodies, a repeated `clientMsgId`, and rate limiting.
- **Done when:** a request with a fake `Host` gets 403, and `/health` reveals only `ok` and version.

### M1-07 WebSocket

- **Goal:** live updates that recover from anything.
- **Size:** M
- **Depends on:** M1-06
- **Files:** `src/ws.ts`, `test/ws.test.ts`
- **Steps:**
  1. Check the token before upgrading the connection.
  2. Send `hello`, wait for `resume`, then replay or resync. Subscribe and replay in one step, so no
     event slips between.
  3. Heartbeat every 15 seconds.
  4. Track `presence` per connection. A closed connection counts as not present.
  5. Close connections that fall too far behind, using Bun's buffered amount.
  6. Close a device's connections as soon as it is removed.
- **Tests:** a 500-event burst with random disconnects, a slow reader, a removed device, unknown and
  broken frames, and two clients at once.
- **Done when:** the burst test ends with identical state on both sides, 20 times in a row.

### M1-08 Startup, shutdown and crash recovery

- **Goal:** the daemon always starts clean.
- **Size:** M
- **Depends on:** M1-07
- **Files:** `src/daemon.ts`, `src/main.ts`
- **Steps:**
  1. Start in this order: config, lock, database, clean up old processes, restore sessions, adapters,
     server.
  2. Support `COCKPIT_HOME`, so development and tests never touch your real data.
  3. Lock: a file with the process ID and start time. Take over a stale lock. Refuse a live one.
  4. Save each child's ID, start time and program. On start, stop leftovers only if all three match.
  5. Apply the restart rules in 7.5 and 7.6.
  6. On `SIGTERM`: stop accepting, cancel approvals, close agents, save, close sockets with 1001,
     release the lock. Finish within 10 seconds.
  7. Reload config on `SIGHUP`. Say which settings need a restart.
  8. Catch unhandled errors, log them, and exit so macOS restarts the daemon.
- **Tests:** start twice, kill with `SIGKILL` mid-run and restart, a reused process ID, and a broken
  config file.
- **Done when:** ten kill-and-restart rounds leave no extra processes and no stuck sessions.

### M1-09 Command line tool

- **Goal:** run and inspect the daemon from a terminal.
- **Size:** M
- **Depends on:** M1-08
- **Files:** `src/cli.ts`, root `package.json`
- **Steps:**
  1. Commands: `start`, `status`, `stop`, `sessions`, `new`, `send`, `allow`, `deny`, `tail`, `audit`
     and `version`.
  2. The tool talks to the running daemon with a local admin token stored at `~/.cockpit/admin.token`,
     mode 0600. Change it on each start.
  3. `allow` and `deny` work only for the fake agent. Agents run as you and could call this tool, so a
     general `allow` would let an agent approve itself. See M8-02.
  4. Add `daemon` and `cockpitd` scripts to the root `package.json`.
  5. Change `build:check` to build into `.gate/`, not a fixed path in `/tmp`.
- **Tests:** each command against a real daemon on a random port, in a temporary home folder.
- **Done when:** this works by hand:

  ```sh
  COCKPIT_FAKE_AGENT=1 bun run daemon
  # in a second terminal
  bun run cockpitd new pi /tmp/demo "run the tests"
  bun run cockpitd tail        # shows a pending approval
  bun run cockpitd allow <id>  # the run finishes
  ```

### M1-10 End-to-end script

- **Goal:** one command that proves the whole daemon works.
- **Size:** S
- **Files:** `scripts/e2e-local.ts`, `scripts/gate.sh`
- **Steps:**
  1. Start a daemon with a temporary home and the fake agent.
  2. Run: create, stream, approve, deny, steer, stop, disconnect, resume, restart.
  3. Check final state through the API and the marker files on disk.
  4. Add it to `gate:full`. Keep it under 30 seconds.
- **Done when:** it passes locally and on GitHub.

**M1 is done when** the M1-09 example works by hand and `gate:full` passes.

---

## 11. M2: The phone goes live

**Result:** your real phone, over your private network, shows a live fake session and approves it.

### M2-01 Prove the network path

- **Goal:** find out early whether Tailscale Serve carries the connection, before building on it.
- **Size:** S
- **Depends on:** M1-09
- **Runs on:** your Mac and phone.
- **Steps:**
  1. Install Tailscale on both and sign in to the same account.
  2. If the Mac's name in Tailscale is personal, rename it first. See 4.9.
  3. Turn on MagicDNS and HTTPS in the Tailscale admin page.
  4. Add the Mac's Tailscale name to `bind.names` in `~/.cockpit/config.json`. The daemon refuses names
     it doesn't know. Start the daemon, then run `tailscale serve --bg 4318`.
  5. Open `https://<mac>.<tailnet>.ts.net/health` on the phone, on mobile data.
  6. Run a small WebSocket test page for 10 minutes. Lock the phone, unlock it, switch from Wi-Fi to
     mobile data.
  7. Check `tailscale funnel status` shows nothing. Funnel would make the daemon public.
- **If WebSockets fail:** listen on the Mac's Tailscale address as well, set explicitly in the config.
  Tailscale already encrypts that traffic. Test plain `ws://` from Expo Go before choosing this, and
  record the choice in section 5.
- **Status, 2 January 2027:** `/health` works from the phone on Wi-Fi, and WebSockets work through
  Serve. A short run dropped after 20 seconds and came back. The 10-minute test was skipped on purpose,
  so a steady connection is unproven, and mobile data is untested. The app therefore reconnects by itself
  and always shows its status.
- **Done when:** the result is written in `docs/PROTOCOL.md`, with your real host name left out.

### M2-02 App foundations

- **Goal:** the libraries the live app needs.
- **Size:** S
- **Files:** `apps/mobile/package.json`, `app.json`
- **Steps:**
  1. Install with `npx expo install`, so versions match the SDK: `expo-secure-store`, `expo-camera`,
     `expo-haptics`, `expo-clipboard`, `expo-local-authentication`, `expo-crypto`.
  2. Install `zustand`.
  3. Add the camera and Face ID explanations to `app.json`.
  4. Check that the app still opens in Expo Go on your phone. New SDK versions of Expo Go can reach the
     App Store late, so don't upgrade the SDK during this project without checking first.
  5. Check whether Face ID works in Expo Go or falls back to the passcode. Either is fine for now.
- **Done when:** the existing mock screens run with the new libraries.

### M2-03 Pairing

- **Goal:** connect a phone in under 30 seconds.
- **Size:** L
- **Depends on:** M1-09, M2-02
- **Files:** `src/pairing.ts`, `src/routes/pair.ts`, `app/onboarding.tsx`, `app/pair.tsx`
- **Steps:**
  1. `cockpitd pair` creates a secret and a 6-digit code, valid for 5 minutes and usable once. Save
     only hashes.
  2. It prints a QR code holding `cockpit://pair?v=1&url=<https address>&token=<secret>`, and the
     address and code for typing by hand.
  3. Find the address with `tailscale status --json`, or read it from config.
  4. The phone sends the secret or code with its device name. The terminal asks "Pair My iPhone?
     [y/N]". Nothing is issued until you say yes.
  5. Five wrong codes cancel the pairing. A 6-digit code is only safe with this limit.
  6. The phone saves the token in SecureStore, set to this device only.
  7. Opening a `cockpit://pair` link from elsewhere shows a confirmation with the address. It never
     pairs by itself.
  8. Add `cockpitd devices list` and `remove`.
  9. A phone that pairs again sends its old login, so its old entry goes away. A name proves nothing,
     because two phones can have the same one.
- **Tests:** expiry, reuse, two phones racing, five wrong codes, "no" in the terminal, and a changed
  address.
- **Done when:** scan, confirm and the inbox appears. Removing the phone sends it back to pairing
  within a second.

### M2-04 Network client

- **Goal:** REST and WebSocket clients that recover by themselves.
- **Size:** M
- **Depends on:** M2-03
- **Files:** `src/net/api.ts`, `src/net/socket.ts`
- **Steps:**
  1. REST: 10 second limit, shared types, errors mapped as in 7.3. Retry only safe or repeatable
     requests.
  2. Socket: `new WebSocket(url, undefined, { headers: { Authorization } })`. The headers go in the
     third argument.
  3. Reconnect using the rules in 7.4. Reset the wait after 30 seconds of steady connection.
  4. Treat 35 seconds of silence as a dead connection.
  5. When the app comes to the front, reconnect at once. When it goes to the back, send `presence`
     and let the system pause the socket.
  6. When a socket fails to open, call `/v1/me` to learn why. React Native may not report a 401 on a
     failed upgrade.
  7. Expose one status: `connecting`, `live`, `reconnecting`, `offline`, `unpaired`.
- **Tests:** with fake timers and a fake socket: each close code, silence, background and foreground,
  and no duplicate connections.
- **Done when:** these files have over 90% coverage.

### M2-05 Sync and store

- **Goal:** the phone's state always matches the daemon.
- **Size:** M
- **Depends on:** M0-04, M2-04
- **Files:** `src/net/sync.ts`, `src/state/store.ts`, `src/state/selectors.ts`
- **Steps:**
  1. Write `sync.ts` using the phone rules in 7.2, around the existing `applyEvent`.
  2. Create one zustand store holding `AppState`, connection status and loaded sessions.
  3. Apply text fragments in batches, once per frame.
  4. Save the last inbox snapshot on the phone, so the app opens with content. Show it as
     "last updated…" until live. Don't save timelines.
  5. Keep at most five loaded sessions in memory.
  6. Selectors return stable values, so a text fragment in one session doesn't redraw the inbox.
- **Tests:**
  - duplicated, missing and late events
  - events arriving while a snapshot loads
  - a daemon with a new ID
  - a property test that runs the real hub and this client together over an unreliable link
- **Done when:** the property test passes, which closes finding 4.4.
- **Status:** built, except step 4. The app doesn't keep the last inbox when it is closed.

### M2-06 Live inbox

- **Goal:** the inbox shows the truth.
- **Size:** M
- **Depends on:** M2-05
- **Files:** `InboxScreen.tsx`, `SessionRow.tsx`, `NeedsYouCard.tsx`, `src/util/time.ts`
- **Steps:**
  1. Replace the mock state with the store.
  2. Replace fixed times with real ones. Running sessions tick once per second, only while visible.
  3. Make the "LIVE" badge show the real status, in words as well as colour.
  4. Add states for loading, empty, offline, and "no agents found".
  5. Show the Design Lab only in development builds.
  6. Allow and Deny call the API and wait for the event. Show "sending" until then.
  7. A destructive or opaque request can't be allowed from the inbox card. Tapping it opens the full
     sheet, where the whole command is visible.
  8. Pull down to refresh.
- **Tests:** selector and time tests. Component tests come in M2-09.
- **Done when:** a fake session started in the terminal appears within a second.
- **Status:** built, and works on the iPhone. The times say how long ago something last happened, because
  the daemon doesn't record when a run started.

### M2-07 Live session

- **Goal:** the right session, updating live, with a working composer.
- **Size:** L
- **Depends on:** M2-06
- **Files:** `SessionScreen.tsx`, `Composer.tsx`, `MessageBubble.tsx`, `ToolCard.tsx`,
  `src/state/outbox.ts`
- **Steps:**
  1. Load the session from the route ID. Remove the fallback to the mock session.
  2. Load the newest 100 items. Load more when scrolling to the top, without jumping.
  3. Composer: hold the text, disable Send when empty, pass `onSend(text, disposition)`, and keep an
     unsent draft per session.
  4. While a run is active, show both Send and Stop. Today Stop replaces Send, so there is no way to
     steer. Send steers by default. Holding it offers "send after this run".
  5. Outbox: show a sent message at once as "sending". Replace it when an item with the same
     `clientMsgId` arrives. On failure, show Retry and keep the text.
  6. Retrying reuses the same `clientMsgId`.
  7. Connect Stop. Show "stopping" until the session reports idle.
  8. Don't disturb the keyboard and scroll behaviour. Re-test it by hand after every change here.
  9. While you are scrolled up, show "new activity" instead of moving the view.
  10. Tool cards open to show output. Errors show in full.
- **Tests:** outbox states, duplicate prevention, drafts.
- **Done when:** sending in airplane mode, then reconnecting, delivers the message exactly once.
- **Status:** built, and works on the iPhone. Two buttons above the
  message box pick "now" or "after this run", instead of holding Send. Messages that wait and unsent
  drafts are lost when the app is closed.

### M2-08 Live approvals

- **Goal:** the approval sheet is trustworthy.
- **Size:** M
- **Depends on:** M2-07
- **Files:** `app/approval/[id].tsx`, `ApprovalSheet.tsx`, `copy.ts` (risk wording)
- **Steps:**
  1. Load the approval by ID. Show "already answered" if it is closed, with the outcome.
  2. Add a view for each kind: command, file change with diff, confirm, select, text, editor and
     several questions.
  3. Show the complete command, scrollable and selectable. Mark hidden characters. See 7.5.
  4. Show the folder and agent. Show the time left if there is a limit.
  5. Hide "Always" unless the approval allows it.
  6. Destructive or opaque requests need Face ID or the phone's passcode.
  7. Keep the Allow button inactive for 600 ms after the sheet opens, so a stray tap can't approve.
  8. If the approval closes while the sheet is open, say so and disable the buttons.
  9. When a second approval arrives, don't swap it in under your finger. Show "1 more waiting".
  10. Vibrate lightly on success, and differently on failure.
- **Tests:** each kind, each closed state, double tap, and a failed request.
- **Done when:** all fake scenarios can be answered from the phone.
- **Status:** every fake request can be answered on the iPhone: changed lines, choices, texts and several
  questions. Risky ones ask for the passcode, because Expo Go can't use Face ID. Face ID should work once
  Cockpit has its own build, without changes: `app.json` already asks for it. Try it in M8-07. Still to do:
  time left, "1 more waiting" and vibration.

### M2-09 Component tests

- **Goal:** the app's safety-critical parts have tests.
- **Size:** M
- **Depends on:** M2-08
- **Files:** `apps/mobile/jest.config.js`, `*.rntl.tsx`, `scripts/gate.sh`, `scripts/coverage.config.ts`
- **Steps:**
  1. Add `jest-expo` and `@testing-library/react-native`. Name the files `*.rntl.tsx` and point Jest at
     that pattern. Any name with `.test.` would also be picked up by `bun test` and fail there.
  2. Test: approval sheet, composer, inbox card, session row, tool card, diff card, connection states.
  3. Check every button has a label for screen readers, and tap areas are at least 44 points.
  4. Turn on the component coverage row from M0-02, fed by Jest's own report.
  5. Teach `scan-tests.ts` to cover these files too, so skipped tests are caught.
  6. Keep the mock data for these tests and the Design Lab. Add a scan that fails if a real screen
     imports `mock.ts`.
- **Done when:** the gate runs both test runners and no real screen imports mock data.

**M2 is done when** your phone, on mobile data, approves a fake request, and airplane mode on and off
loses nothing.

---

## 12. M3: Real pi, real approvals

**Result:** the moment the project is for. A real agent asks, your phone answers, and your Mac obeys.

### M3-01 pi connection

- **Goal:** start, talk to and close a real pi process.
- **Size:** M
- **Depends on:** M1-05, M0-07
- **Files:** `src/adapters/pi-connection.ts`, `test/pi-connection.test.ts`
- **Steps:**
  1. Start one pi per session:

     ```
     pi --mode rpc --session-id <id> --extension <path to cockpit-gate.ts>
        [--model <provider/id>] [--thinking <level>]
     ```

  2. Use the same command to reopen. `--session-id` opens the session if it exists and creates it if not.
     Run it in the session's folder, because pi looks there first.
  3. Send `get_state` first. Treat an answer as "ready". Give up after 20 seconds, because
     extensions can be slow to load.
  4. Match answers to commands by ID. Use 10 seconds for quick commands and no limit for `abort`.
  5. Refuse config `extraArgs` that would turn off the gate, such as `--no-extensions`.
  6. Never send pi's RPC `bash` command. It runs without passing the gate.
  7. If pi exits, fail every open command and report it once. M3-04 passes that on, so that approvals
     are cancelled and the session shows an error and can be reopened.
  8. If pi prints three broken lines in a row, stop it and report a version mismatch.
- **Tests:** the real pi with a stand-in model, plus small scripts that play a broken pi: slow start,
  crash, garbage, silence and a missing program.
- **Done when:** a test script gets a real answer from pi through this connection.

### M3-02 The approval gate

- **Goal:** pi can't run or change anything without an answer.
- **Size:** M
- **Depends on:** M3-01
- **Files:** `packages/daemon/extensions/cockpit-gate.ts`, `test/cockpit-gate.test.ts`
- **Steps:**
  1. Start from this version. I ran it against pi 1.2.0, and it passed every check in 4.1:

     ```ts
     const AUTO_ALLOW = new Set(["read", "grep", "find", "ls"]);
     const TITLE = "cockpit:approval:v1";

     function lock(value: unknown): void {
       if (typeof value !== "object" || value === null || Object.isFrozen(value)) return;
       Object.freeze(value);
       for (const child of Object.values(value)) lock(child);
     }

     export default function cockpitGate(pi: any) {
       pi.on("tool_call", async (event: any, ctx: any) => {
         if (AUTO_ALLOW.has(event.toolName)) return undefined;
         if (!ctx.hasUI) return { block: true, reason: "Cockpit is not connected, so this was blocked." };
         lock(event);
         const payload = JSON.stringify({
           toolCallId: event.toolCallId,
           toolName: event.toolName,
           input: event.input,
           cwd: ctx.cwd,
         });
         const raw = await ctx.ui.input(TITLE, payload, { signal: ctx.signal });
         let answer: { decision?: string; message?: string } = {};
         try {
           answer = JSON.parse(raw ?? "{}");
         } catch {
           answer = {};
         }
         if (answer?.decision === "allow") return undefined;
         return { block: true, reason: answer?.message || "Denied from Cockpit." };
       });
     }
     ```

     pi sends this to the daemon as an `extension_ui_request` with the details in `placeholder`. The
     daemon answers:

     ```json
     {"type":"extension_ui_response","id":"<same id>","value":"{\"decision\":\"allow\"}"}
     ```

     Keep the `signal`. Without it, pressing Stop while an approval is open hangs pi until someone
     answers, as 4.2 describes. The gate file has a test for it.

  2. Replace `any` with pi's exported types.
  3. Keep `lock`. It stops other extensions from changing what you approved. If one tries, pi blocks the
     call, because pi treats a failing handler as a no. Show that as "blocked: another pi extension tried
     to change this command", so it isn't a mystery. An extension that rewrites commands on purpose will
     stop working in Cockpit unless it loads before the gate.
  4. Recognise the title in the adapter and build a `command` or `file_change` approval from the
     details. Any other extension's dialog becomes a normal question. Set `allowAlways` to false until
     M4-06 adds rules.
  5. Prove the gate is loaded. Have the extension announce itself at session start, for example through
     `ctx.ui.setStatus` with a fixed key. If that hasn't arrived by the time pi is ready, stop pi and
     refuse the session.
  6. Load the file from Cockpit's own install folder, never from the repo being worked on. Otherwise
     an agent could edit its own gate.
  7. Ask before reading sensitive files: anything outside the repo, and `.env`, `.ssh`, `.aws` and key
     files. Other reads, and searches inside the repo, stay automatic.
  8. Automatic tools are matched by name, and an extension can replace a built-in tool. Check that `read`,
     `grep`, `find` and `ls` are still pi's own. If not, ask for them too.
  9. Handle several open dialogs at once. Scripts can cause this. Link each to its tool card with
     `toolCallId`. Calls inside a script have IDs like `<parent>/1`.
- **Tests:** run real pi with a local stand-in model, as I did. Check the file system after allow,
  deny, garbage, `null`, cancel, daemon crash, a missing extension, a parallel script, and a second
  extension that changes the command. Install pi as a pinned development
  dependency so this runs on GitHub too, and put it in `gate:full` if it is slow.
- **Done when:** deleting the extension file makes sessions refuse to start.

### M3-03 Translate pi's messages

- **Goal:** pi's output appears as clean timeline items.
- **Size:** L
- **Depends on:** M0-07
- **Files:** `src/adapters/pi-map.ts`, `src/util/diff.ts`, `test/pi-map.test.ts`, `test/diff.test.ts`
- **Steps:**
  1. Write it as a class that takes one record at a time and returns events, with no I/O.
  2. Follow the table in `docs/PROTOCOL.md` section 1.5, with these corrections:

     | pi sends | Do |
     |---|---|
     | `message_*` with role `system` | Ignore it. It holds the whole system prompt |
     | `message_*` with role `toolResult` | Ignore it. The tool event already covers it |
     | `message_start` with role `user` | Show it, and match it to the sent message |
     | `text_*`, `thinking_*` | One item per `contentIndex`. Use the final text from the `_end` event |
     | `toolcall_end` | Create the tool card as "waiting" |
     | `tool_execution_start` | Keep "waiting" if the gate will ask. Otherwise "running" |
     | Approval allowed | Set the card to "running" |
     | `tool_execution_update` | Replace the preview |
     | `tool_execution_end` | Finish the card with its result and duration |
     | `tool_execution_end` after a denial | Show "Denied", not an error |
     | `agent_end` | Nothing. More work may follow |
     | `agent_settled` | Idle, plus a summary line |

  3. Build diffs from `result.details.patch`, which is a standard patch. I confirmed this for `edit`.
     For `write`, check the recording. If there is no patch, compare with the file's content read
     before approval.
  4. For the approval preview of an edit, build the diff from the request itself, since nothing has
     been written yet.
  5. Match user messages in order: pi doesn't return our ID, so keep a list of sent messages and take
     the first with the same text.
  6. Name tools using section 7.3 of the old plan.
  7. Cut previews to 4 KB. Keep up to `maxOutputBytes` in the database.
  8. Skip context figures when they are `null`.
- **Tests:** an expected result for every recording. A diff parser suite: new file, deleted file,
  renamed file, no final new line, several sections, broken input. A property test that no input
  throws.
- **Done when:** over 95% line coverage, and the mapper is a mutation target.

### M3-04 Run pi through the daemon

- **Goal:** the adapter passes the same suite as the fake.
- **Size:** M
- **Depends on:** M3-02, M3-03
- **Steps:**
  1. Connect the process, the gate and the mapper. `src/adapters/pi-ask.ts` turns pi's questions into
     approvals, and marks whatever it can't show in full as opaque.
  2. Always send `prompt`, with `streamingBehavior` set to `steer` or `followUp`. pi then decides by
     itself whether the message starts a run or joins one, so nothing can change in between.
  3. If pi finishes between the check and the send, accept whatever pi reports. Don't show an error.
  4. `prompt` can return `handled`, which means no run follows. Go back to idle.
  5. Update the queue from `queue_update`.
  6. After each run, read `get_session_stats` for cost and context.
  7. An extension must not wait for an answer while pi starts: pi 1.2.0 reads none until then, and ends
     itself. The session then shows that pi stopped while starting.
- **Tests:** the shared adapter suite against the real pi with a stand-in model.
- **Done when:** the suite passes for both adapters, and `cockpitd new pi <folder> "hello"` prints a
  real answer.

### M3-05 First real approval

- **Goal:** do it for real, and write down what felt wrong.
- **Size:** S
- **Depends on:** M2-08, M3-04
- **Runs on:** your Mac and phone.
- **Steps:**
  1. Make a throwaway repo. Start pi in it with `cockpitd new`.
  2. Ask it to create a file, run a command and delete something.
  3. Allow one, deny one, deny one with a message.
  4. Check the files on the Mac after each.
  5. Turn off the phone's network before answering one. Confirm pi waits.
  6. Note every moment you felt unsure or had to wait.
- **Done when:** A3, A4 and A5 from section 3 are true for pi, and your notes are issues or tasks.

### M3-06 Stop that always works

- **Goal:** Stop takes effect within two seconds in every state.
- **Size:** S
- **Depends on:** M3-04
- **Steps:** send the first three in order, without waiting for `abort` to answer before the third:
  1. `clear_queue`. Return the text to the composer, so you don't lose it.
  2. `abort`.
  3. Cancel every open dialog with `cancelled: true`.
  4. Wait for `agent_settled`.
  5. If nothing happens within 5 seconds, close the process and mark the run as stopped.
- **Tests:** stop during text, during a tool, during an approval, with messages queued, and twice in a
  row. Check that the command never ran. Include the case where the model asks for a second tool right
  after the first dialog is cancelled.
- **Done when:** the recording from M0-07 and a live test both agree.

### M3-07 Health checks

- **Goal:** the app can explain what is wrong.
- **Size:** S
- **Files:** `src/doctor.ts`
- **Steps:**
  1. Check: program found, version, signed in, gate loads, models available.
  2. Check the daemon: port, database, free disk space, Tailscale state, Funnel off.
  3. Warn when an agent's version differs from the tested one. Don't block.
  4. `cockpitd doctor` prints each result with a fix. `--json` gives the same for the app.
  5. Don't start a paid model request unless `--live` is given. `gate:full` runs `doctor.ts` as soon as
     the file exists, unless `COCKPIT_SKIP_LIVE=1` is set, so it must behave without arguments.
- **Done when:** renaming the pi program gives a clear message in the terminal and the app.

### M3-08 Protocol notes

- **Goal:** the next person doesn't have to rediscover any of this.
- **Size:** S
- **Files:** `docs/PROTOCOL.md`
- **Steps:** add the gate messages, the Stop order, the ignored messages and the tested versions.
  Update the list of captured recordings.
- **Done when:** the pi section matches the code.

**M3 is done when** you have approved a real pi command from your phone on mobile data. Stop here and
use it for a few days before M4.

---

## 13. M4: Complete daily use with pi

**Result:** you no longer need the terminal to use pi through Cockpit.

### M4-01 Repos

- **Goal:** pick any repo from the phone.
- **Size:** S
- **Files:** `src/folders.ts`, `src/routes/choices.ts`
- **Steps:**
  1. List every folder right below `repos.roots`, and git folders up to three levels down. Skip
     `node_modules` and hidden folders. Don't follow links.
  2. Read the branch from git's files, without running git for each repo.
  3. Cache the list and refresh it in the background.
  4. Sort by name. The app puts the folders of recent sessions first.
  5. Check every requested folder as in rule 7 of section 7.9.
- **Tests:** nested repos, worktrees, a detached branch, links, unreadable folders and `..`.
- **Done when:** the list loads in under 200 ms from cache.

### M4-02 New session screen

- **Goal:** start a session in under 15 seconds.
- **Size:** M
- **Depends on:** M4-01
- **Files:** `NewSessionScreen.tsx`, new picker components
- **Steps:**
  1. Repo picker with search and recents.
  2. Model picker grouped by provider, with context size and price where pi gives them.
  3. Thinking picker showing only the levels the model supports.
  4. Remember the last choice per repo.
  5. Show unavailable agents as disabled, with the reason.
  6. Start sends a `clientReqId`, opens the session at once and shows it connecting. It asks for no task:
     the first message is written in the chat, which is then named after it.
  7. On failure, return to the form with everything still filled in.
- **Done when:** a double tap on Start creates one session.
- **So far:** steps 1, 6 and 7 work, with pi only. Each model shows its provider and price. The model of
  the last chat in the folder is picked at first, or that of the last chat anywhere. A first chat has to
  pick one, because most models cost money. Step 3 works too: pi only names the levels of the model in
  use, so Cockpit lets a pi without a session use each one in turn and asks. That takes a few
  milliseconds and saves nothing. Left: the context size and the other agents.

### M4-03 Resume and history

- **Goal:** continue any pi session, including ones started on the Mac.
- **Size:** L
- **Depends on:** M3-04
- **Files:** `src/adapters/pi-history.ts`, a history screen
- **Steps:**
  1. List files under `~/.pi/agent/sessions/`. Read only the first line, the last name entry and the
     first user message. The first line holds `id`, `cwd` and `timestamp`.
  2. Show these under "On this Mac". Don't add them to the inbox until you open one.
  3. On opening, load with `get_entries` and turn entries into items. Use the entry ID as
     `native_key`, so nothing is added twice.
  4. Live items start without an entry ID. After each run, match them to their entries and fill in
     `native_key`. Without this, reopening a session would show its last run twice.
  5. Follow the current branch back from `leafId`. Ignore abandoned branches.
  6. After each run, save the last entry ID. When reopening a Cockpit session, ask only for entries
     after the saved one. If that ID is unknown,
     reload everything.
  7. Warn if the file changed in the last two minutes, because pi may still be open on the Mac.
- **Tests:** old file versions, branches, compaction, huge files, a half-written last line.
- **Done when:** a session moved Mac → phone → Mac → phone shows every message once.

### M4-04 Hand off to the Mac

- **Goal:** move to the Mac in one tap.
- **Size:** S
- **Steps:**
  1. "Continue on Mac" stops the agent, releases the session and shows the command. For pi that is
     `cd <folder> && pi --session <id>`. Quote the folder safely.
  2. Ask first if it is running.
  3. Copy to the clipboard.
  4. "Take back" attaches again and loads what changed.
  5. Say on the screen that pi on the Mac won't ask for approvals, since the gate belongs to Cockpit.
- **Done when:** A11 is true for pi.

### M4-05 Session controls

- **Goal:** rename, switch model, change thinking, hide.
- **Size:** M
- **Steps:**
  1. Add a menu in the session header.
  2. Use pi's `set_session_name`, `set_model` and `set_thinking_level`.
  3. Show the change only after pi confirms.
  4. Hiding removes it from the inbox. New activity brings it back.
  5. Show queued messages as chips. Tapping one offers to clear the queue.
- **Done when:** each control works, or is hidden when `capabilities` says no.
- **So far:** the model and the thinking level (called effort) change from a button next to Send. A chat can be
  deleted for good, from its top or by holding it in the inbox, after a question. Left: rename, hide, and the
  queue.

### M4-06 Approval modes and rules

- **Goal:** fewer interruptions, without losing control.
- **Size:** M
- **Depends on:** M3-02, and Q4
- **Files:** `src/approvals.ts`, the sheet, a rules screen
- **Steps:**
  1. Two modes per session:

     | Mode | Commands | Edits inside the repo | Anything outside the repo |
     |---|---|---|---|
     | Ask (default) | Ask | Ask | Ask |
     | Auto edits | Ask | Allowed, shown as a diff | Ask |

  2. Auto edits never covers `.git`, `.env`, git hooks, CI files, `package.json`, or agent config such
     as `AGENTS.md` and `.pi/`. Editing those can lead to code running later. `src/util/safe-edit.ts`
     goes further: every name that starts with a dot, lock files, `Makefile` and the like, links,
     programs, and names with unusual characters ask too.
  3. Resolve links before deciding whether a file is inside the repo.
  4. Decide in the daemon, not in the extension. The gate always asks, and the daemon answers at once
     when the mode or a rule allows it. That keeps one audit trail.
  5. "Always allow" for pi creates a rule for one exact command in one repo. No wildcards.
  6. Never offer it for destructive or opaque commands, for places outside the project, for secrets, or
     for a command with a variable or a wildcard.
  7. Turning on Auto edits or adding a rule needs Face ID.
  8. List rules on a screen of their own, each with a remove button. Write their use to the audit log.
  9. Show the mode in the session header whenever it isn't Ask.
  10. Done: in every mode, a few commands that only look run without asking: `pwd`, `ls`, `git status`,
      `git branch` and `git log`, each with a few known options. `src/util/look-only.ts` has the list.
      Only plain words count, so a pipe, a quote, a variable or a wildcard always asks. So do private
      folders, places outside the project, and a repo whose git or pi settings could run something.
      Each one is written to the audit log.
- **Tests:** links, `..`, different letter case (macOS usually ignores case), a command that differs by
  one space, and a removed rule.
- **Done when:** the file tests show no protected file can be changed silently.

### M4-07 Readable output

- **Goal:** the timeline is pleasant to read on a phone.
- **Size:** M
- **Steps:**
  1. Render Markdown: headings, lists, bold, links, inline code and code blocks. Check how well
     maintained a library is before adding it.
  2. Render as the text streams without flicker, including half-finished code blocks.
  3. Ask before opening links. Allow only `https`. Don't load remote images, because an agent could
     leak data through an image address.
  4. Code blocks scroll sideways and have a copy button.
  5. Diffs: list of files, tap to open, with plus and minus signs as well as colour.
  6. Full tool output opens on its own screen, from `/v1/items/:id/output`.
- **Done when:** a long real session scrolls smoothly on your phone.

### M4-08 Settings

- **Goal:** see and control everything without the terminal.
- **Size:** M
- **Files:** `app/settings/*`
- **Steps:** add these pages:
  1. Connection: address, status, delay, reconnect, unpair.
  2. Agents: version, sign-in state, what to run to fix it.
  3. Devices: list and remove.
  4. Approvals: rules, Face ID setting, audit log.
  5. About: versions and "Copy diagnostics", redacted.
  6. An app lock option: Face ID when opening, after one minute away.
- **Done when:** every problem in `cockpitd doctor` is also visible here.

### M4-09 Errors and empty states

- **Goal:** no dead ends.
- **Size:** S
- **Steps:** go through this list on the phone and fix what is unclear:

  | Situation | Must show |
  |---|---|
  | Tailscale is off on the phone | That it might be off, and a retry |
  | The Mac is asleep or offline | When it was last seen |
  | The daemon is stopped | How to start it |
  | pi is not signed in | The command to run |
  | The model returned an error | The message and Retry |
  | The account ran out of credit | The provider's message |
  | The session was removed | A way back |
  | The phone was unpaired | The pairing screen |

- **Done when:** each row has been seen on the real phone.

**M4 is done when** you have used only the phone for a full day of real pi work.

---

## 14. M5: Away from the desk

**Result:** the Mac runs Cockpit by itself, and your phone tells you when it matters.

### M5-01 Run in the background

- **Goal:** Cockpit starts at login and stays up.
- **Size:** L
- **Files:** `scripts/install.ts`, a launchd template, `cockpitd install` and `uninstall`
- **Steps:**
  1. Build the daemon into `~/.cockpit/app/<version>/`, with the gate extension beside it. Point
     `current` at it. Don't run it from your working copy, or an agent editing Cockpit would change the
     running daemon.
  2. Write the launchd file to `~/Library/LaunchAgents/`. Start from Appendix H of the old plan. Use
     a template, so no real path enters the repo.
  3. Restart after a crash, but not after a normal stop.
  4. Solve the environment problem from 4.10. During install, find `pi`, `codex` and `claude` with your
     login shell and save their full paths in config. List the variable names each agent needs, such as
     provider keys, in config. At start, read only those names from a login shell. Never write their
     values to disk.
  5. Solve the `~/Documents` problem. At start, try to read one configured repo. If macOS refuses, show
     exactly which permission to grant, to which program. Test this early, because it may affect how
     the daemon is built. A changed program can lose its permission after an update.
  6. Keep logs under `~/.cockpit/logs/`, at most three files of 10 MB.
  7. Uninstall removes the launchd file and the app. It asks before deleting data.
- **Done when:** restart the Mac, log in, touch nothing, and the phone connects. That is A10.

### M5-02 Stay awake while working

- **Goal:** the Mac doesn't sleep mid-run.
- **Size:** S
- **Files:** `src/keepawake.ts`
- **Steps:**
  1. Run `caffeinate -i -m -s -w <daemon pid>` while a session is running or waiting for you. Leave out
     `-d`, because the screen can turn off.
  2. Stop it 60 seconds after the last one finishes.
  3. Limit waiting for approval to 2 hours by default, so a forgotten question doesn't keep it awake.
  4. Say in the app and README that a closed laptop on battery still sleeps.
  5. Show "Mac was asleep" when a long gap is detected.
  6. A sleeping Mac can't be reached from the phone. Recommend a setting that keeps it awake when
     plugged in, and explain it in the setup guide.
- **Tests:** overlapping sessions, crash clean-up, the time limit.
- **Done when:** a 30-minute run finishes with the screen off.

### M5-03 Notifications with ntfy

- **Goal:** your phone buzzes when an agent needs you.
- **Size:** M
- **Depends on:** Q3
- **Files:** `src/notify.ts`, a settings page
- **Steps:**
  1. Create a random topic name of at least 32 characters. Anyone who knows a topic can read it, so
     treat it like a password and keep it out of logs and diagnostics.
  2. The settings page shows the topic as a button or QR code for the ntfy app.
  3. Send the following, and nothing more:

     | Event | Text | Priority |
     |---|---|---|
     | Approval | "pi needs your approval" | High |
     | Question | "pi has a question" | High |
     | Finished | "pi finished" | Default |
     | Failed | "pi ran into a problem" | Default |

  4. Tapping opens `cockpit://approval/<id>` or `cockpit://session/<id>`. Check this on your phone.
     Inside Expo Go the app has a different link address, so test that form too. If ntfy can't open the
     app on iPhone, the notification still tells you to open it.
  5. Don't send anything while the app is open and connected.
  6. Wait 3 seconds before sending. Skip it if it has been answered.
  7. Only announce "finished" for runs longer than 30 seconds.
  8. Remind once after 5 minutes if an approval is still waiting.
  9. At most one message per session per 30 seconds. An approval is delayed, never dropped.
  10. Sending never slows the daemon. Retry twice, then log it.
  11. Allow a self-hosted ntfy address in config.
- **Tests:** each rule with a fake clock and a fake server. One test checks that no command, path or
  repo name is ever in a message.
- **Done when:** with the app fully closed, an approval buzzes and you can get from it to the approval.
- **Status (2 January 2027):** built, and off until it is turned on in the app. Real pi and ntfy.sh were
  tried on the Mac. ntfy's source shows that its iPhone app opens any link, but this is untried on the
  iPhone, also from Expo Go. Steps 2 and 3 of M5-05 are built too, and step 4 uses the inbox as the first
  screen. Left here: nothing but the try on the iPhone.

### M5-04 Notification settings

- **Goal:** quiet when you want quiet.
- **Size:** S
- **Steps:**
  1. Quiet hours hide "finished". Approvals still come through unless you turn that off.
  2. Mute per agent and per session.
  3. A "Send test" button that reports success or the actual error.
  4. Handle quiet hours that cross midnight, and use the Mac's time zone.
- **Done when:** tests cover midnight and clock changes.

### M5-05 Open from a notification

- **Goal:** from buzz to decision in a few seconds.
- **Size:** S
- **Steps:**
  1. Load just that approval first, then the rest.
  2. Work in all three cases: app closed, in the background, already open.
  3. If it was answered elsewhere, say so and offer the session.
  4. The back button goes to the inbox, not out of the app.
- **Done when:** the sheet is usable within 2 seconds of a tap, app closed, on mobile data.

### M5-06 A week of real use

- **Goal:** find what only shows up over time.
- **Size:** S
- **Steps:** for one week, write down every missed or unwanted notification, every reconnect you
  noticed, and every time you went to the Mac because Cockpit wasn't enough. Fix the top five.
- **Done when:** three days in a row go by with no missed approval.

**M5 is done when** A1 to A12 are true for pi. This is already a useful product. Everything after this
adds agents and polish.

---

## 15. M6: Codex

**Result:** Codex sessions in the same inbox, with the same approval sheet.

### M6-01 Record Codex

- **Goal:** real recordings, including approvals.
- **Size:** M
- **Runs on:** your Mac, signed in to Codex.
- **Files:** `scripts/capture-codex.ts`, `test/fixtures/codex/`
- **Steps:**
  1. Start `codex app-server` and record both directions. Each message is one line. See 4.6.
  2. Send `initialize`, wait for the answer, send `initialized`, then `thread/start`.
  3. Record: text, reasoning, command with approval, file change with approval, decline, steer,
     interrupt, interrupt during an approval, error, and resume.
  4. Note which approval messages appear under which settings.
  5. Scrub account details, installation IDs and paths.
- **Done when:** the recordings hold at least one accepted and one declined approval, for a command and
  for a file change.

### M6-02 Types and connection

- **Goal:** a typed connection to Codex.
- **Size:** M
- **Files:** `scripts/gen-codex-types.ts`, `src/adapters/codex-gen/`, `src/adapters/codex-rpc.ts`
- **Steps:**
  1. Generate types with `codex app-server generate-ts`. Commit only the files we use, and the version
     they came from.
  2. Exclude generated code from linting and coverage.
  3. One `app-server` process serves all Codex sessions. Send each message to its session by
     `threadId`.
  4. Handle three kinds of message: answers to us, requests from Codex, and notifications. Request IDs
     can be text or numbers, so keep the type when answering.
  5. Answer every request from Codex. Unsupported ones get an error, so it never waits forever.
  6. If the process dies, mark all Codex sessions as closed and restart it when next needed, waiting
     longer each time.
  7. Identify as `cockpit` in `clientInfo`.
- **Tests:** a `fake-codex` script: mixed sessions, unknown requests, crash, slow answers.
- **Done when:** the M6-01 recordings pass through without an unhandled message.

### M6-03 Translate Codex messages

- **Goal:** clean timeline items.
- **Size:** L
- **Files:** `src/adapters/codex-map.ts`
- **Steps:**
  1. Follow section 10.2 of the old plan for notifications.
  2. Handle these item types: `userMessage`, `agentMessage`, `reasoning`, `commandExecution`,
     `fileChange`, `mcpToolCall`, `webSearch`, `plan`, `contextCompaction`. Show the rest as a simple
     notice.
  3. Match sent messages with `clientUserMessageId`. Check in the recordings where Codex returns it.
  4. `item/completed` is final and replaces streamed text.
  5. Use `thread/status/changed` to double-check status. Its `waitingOnApproval` flag should agree
     with ours. Log it if not.
- **Tests:** an expected result for every recording.
- **Done when:** over 95% line coverage.

### M6-04 Codex approvals

- **Goal:** each kind of Codex question works on the phone.
- **Size:** M
- **Files:** `src/adapters/codex.ts`
- **Steps:**
  1. Use this table:

     | Codex asks with | Phone shows | Allow | Always | Deny |
     |---|---|---|---|---|
     | `item/commandExecution/requestApproval` | Command | `accept` | `acceptForSession` | `decline` |
     | `item/fileChange/requestApproval` | Diff | `accept` | `acceptForSession` | `decline` |
     | `item/permissions/requestApproval` | List of permissions | The requested permissions, scope `turn` | Same, scope `session` | No permissions |
     | `item/tool/requestUserInput` | Questions | `answers` by question ID | – | – |
     | `mcpServer/elicitation/request` | Form | `accept` with content | – | `decline` |
     | `execCommandApproval`, `applyPatchApproval` | Older forms. Follow the generated types | | | |

  2. A file change request holds only IDs. Find the diff in the matching item that arrived earlier.
  3. Label the button "Allow for this session" here, since that is what it does.
  4. Codex can't take a message with a decline. Send the message as a steer right afterwards, or hide
     that option. Choose after testing.
  5. When `serverRequest/resolved` arrives, close the approval if it is still open.
  6. Don't pick answers on your behalf, even if a question comes with a time limit.
- **Done when:** the file system tests from M3-02 pass for Codex.

### M6-05 Codex sessions

- **Goal:** start, resume, steer and stop.
- **Size:** M
- **Steps:**
  1. Modes:

     | Cockpit mode | `approvalPolicy` | `sandbox` |
     |---|---|---|
     | Ask | `untrusted` | `workspace-write` |
     | Auto edits | `on-request` | `workspace-write` |

     Never use `never` or `danger-full-access`. Codex may run some commands without asking in either
     mode: known safe ones under `untrusted`, and sandboxed ones under `on-request`. That makes Auto
     edits looser than it is for pi, so say so in the app. Confirm the exact behaviour in the M6-01
     recordings before building the screen.
  2. Steer with `turn/steer` and the current turn's ID. If it fails because the turn just ended, start a
     new turn.
  3. Keep follow-up messages in the daemon and send each one after the turn ends. Save them, so a
     restart doesn't lose them.
  4. Stop with `turn/interrupt`. Answer open approvals with `cancel`, and check the right order in the
     recordings.
  5. List history with `thread/list`. Load with `thread/resume`, leaving out the turns, and then page
     through the items.
  6. Hand off with `codex resume <id>`.
- **Done when:** the shared adapter suite passes for Codex.

### M6-06 Codex in the app

- **Goal:** the app adapts to what Codex can do.
- **Size:** S
- **Steps:** use `capabilities` to show or hide controls, add the permissions view and the plan card,
  fill the model picker from Codex's own list, and check the inbox with both agents busy.
- **Done when:** there is no `if (agent === "codex")` in a screen, apart from names and logos.

### M6-07 Use it for real

- **Goal:** the same honesty check as M3-05.
- **Size:** S
- **Steps:** repeat the M3-05 script with Codex. Run a pi and a Codex session together. Update
  `docs/PROTOCOL.md`.
- **Done when:** A1 to A12 are true for Codex.

---

## 16. M7: Claude

**Result:** all three agents.

### M7-01 Choose the version and sign-in

- **Goal:** settle how Claude runs before writing code.
- **Size:** S
- **Steps:**
  1. Check your installed Claude Code. Either update it, or let the SDK use its own matching copy.
     Prefer the matching copy, because the two are released together.
  2. Confirm your existing sign-in works through the SDK on your Mac.
  3. Read the two policy pages in section 27 again. On 1 January 2027 they say that using the SDK while
     signed in with your plan counts towards your plan's limits, and that plan limits assume ordinary
     individual use. They also say that people building products for others should use API keys, and
     may not offer Claude sign-in inside their own app. Running it yourself on your own Mac is a
     different case from offering Cockpit to others, so check the wording again before M9.
  4. Cockpit never reads, stores or forwards Claude credentials.
- **Done when:** the choice is written in section 5.

### M7-02 Claude helper

- **Goal:** the SDK runs in its own process, so a crash can't take down the daemon.
- **Size:** L
- **Files:** `helpers/claude-helper.ts`, `src/adapters/claude.ts`
- **Steps:**
  1. One helper per session. It talks to the daemon with one JSON object per line.
  2. Give `query()` a stream of messages, not a single text, so you can keep talking and interrupt.
  3. Always set:

     ```ts
     {
       cwd,
       permissionMode: "default",         // never leave this out, see 4.7
       includePartialMessages: true,
       canUseTool,                        // asks the daemon and waits
       resume: nativeId,                  // when reopening
     }
     ```

  4. In `canUseTool`, send the request and wait. If the daemon disappears, answer deny and exit. Listen
     to the abort signal it receives, which means Claude withdrew the question.
  5. Print nothing else to standard output. Send logs to standard error.
  6. Try Bun first, since the daemon already uses it. Fall back to Node if something differs.
- **Tests:** `fake-claude`, a helper that replays recordings without the SDK.
- **Done when:** killing the daemon during an approval leaves the command not run.

### M7-03 Make sure Claude really asks

- **Goal:** no rule in your personal settings skips the phone without you knowing.
- **Size:** M
- **Steps:**
  1. Record which calls reach `canUseTool` with your normal settings. Calls that your own allow rules
     already approve never arrive.
  2. Add a `PreToolUse` hook, which runs earlier. Use it to log every tool call, so the timeline and
     audit show what ran without asking.
  3. Choose, and write it down: respect your existing Claude rules and label those calls "allowed by
     your Claude settings", or have the hook ask, so that Cockpit always decides. I suggest the second
     in Ask mode. Test that it works before relying on it.
  4. Map modes: Ask is `default`, Auto edits is `acceptEdits`. Never use `bypassPermissions`, `auto` or
     `dontAsk`. Apply the protected file list from M4-06 in the hook, and check whether `acceptEdits`
     also allows commands that change files. If it does, have the hook ask for those.
- **Tests:** a settings file that allows `Bash(*)`, in a temporary home. Ask mode must still ask.
- **Done when:** the file system tests from M3-02 pass for Claude, including that one.

### M7-04 Record and translate

- **Goal:** clean timeline items.
- **Size:** L
- **Files:** `scripts/capture-claude.ts`, `src/adapters/claude-map.ts`, `test/fixtures/claude/`
- **Steps:**
  1. Record: text, thinking, Bash, Edit, Write, a question, deny, interrupt, error, resume, and a
     subagent.
  2. Follow section 10.3 of the old plan. Correct it from the recordings.
  3. Streamed parts and the final message describe the same text. Show it once.
  4. Show subagent work inside its parent card.
  5. Build diffs from the Edit and Write inputs.
  6. Ignore message types we don't know. The SDK has many.
- **Done when:** over 95% line coverage, with an expected result for every recording.

### M7-05 Claude approvals and questions

- **Goal:** answer everything from the phone.
- **Size:** M
- **Steps:**
  1. Allow returns `{ behavior: "allow", updatedInput: input }`.
  2. Deny returns `{ behavior: "deny", message }`. Claude reads the message, so "Deny with a message"
     works fully.
  3. Show "Always" only when suggestions exist and `suppressAlwaysAllowRule` isn't set. Use only
     suggestions limited to this session. Others can write to settings files.
  4. `AskUserQuestion` holds 1 to 4 questions. Return the original `questions`, plus `answers` keyed by
     the question's text. Allow free text as "Other".
  5. Show plan approval as its own view, with the whole plan readable before you accept it.
- **Done when:** a four-question request works, including one with several choices.

### M7-06 Claude sessions

- **Goal:** start, resume, steer, stop and hand off.
- **Size:** M
- **Steps:**
  1. Stop uses `interrupt()`. Deny open approvals as well, and check the right order in the recordings.
  2. Test what happens when a message arrives mid-run. If it isn't picked up during the run, use
     interrupt then send for steer, and the daemon's own queue for follow up.
  3. List history with `listSessions`. Load with `getSessionMessages`.
  4. Change the model with `setModel`.
  5. Hand off with `claude --resume <id>`, in the same folder.
  6. Show cost as an estimate. On a subscription it isn't what you pay.
- **Done when:** the shared adapter suite passes for all three agents.

### M7-07 Use it for real

- **Goal:** all three together.
- **Size:** S
- **Steps:** repeat M3-05 with Claude. Then run all three at once in different repos and answer
  approvals starting from notifications. Update `docs/PROTOCOL.md`.
- **Done when:** A1 to A12 are true for all three agents.

---

## 17. M8: Hardening

**Result:** you trust it with real work.

### M8-01 Break it on purpose

- **Goal:** every failure has a known, safe result.
- **Size:** L
- **Files:** `packages/daemon/test/chaos/`
- **Steps:** automate these. `gate:full` already runs the folder when it exists.

  | Break | Expected |
  |---|---|
  | Kill the daemon during text | Finished items kept, session closed, can continue |
  | Kill the daemon during an approval | Command not run, approval cancelled |
  | Kill the agent during a tool | Session shows an error, others unaffected |
  | Kill the daemon between the agent's answer and the save | Audit says the outcome is unknown |
  | Fill the disk | New sessions refused, clear message |
  | Lock the database | Waits, then reports |
  | Agent prints a 20 MB line | Skipped and reported |
  | Agent asks 50 questions at once | All listed, none lost |
  | Clock jumps forward or back | No false expiry, order kept |
  | Mac sleeps for an hour | Reconnects and resyncs |
  | Two phones answer at once | One wins, both agree |
  | Network drops every 2 seconds | State stays correct |

- **Done when:** the folder passes 10 times in a row.

### M8-02 Security review

- **Goal:** look for holes as an attacker would.
- **Size:** M
- **Steps:**
  1. Go through section 7.9 line by line, and point to the test for each rule.
  2. Try: a web page on the Mac calling the daemon, a wrong `Host`, a removed device's token, guessing
     pairing codes, a repo folder that links elsewhere, a repo name containing shell characters, a
     command containing hidden characters, and a very long command.
  3. Try to make an agent approve itself: by calling the local API, reading `admin.token`, editing the
     gate file, adding a rule, or changing the config or database. An agent runs as you, so an approved
     command can reach all of these. Cockpit's defence is that you see each command first. Write this
     limit plainly in the README.
  4. Close the easiest route. The admin token must not be able to answer real approvals, pair a phone
     without a person at the terminal, or add rules.
  5. Run `/security-review` in Claude Code on the daemon.
  6. Check dependencies with `bun audit`.
- **Done when:** each attempt has a test or a written, accepted limit.

### M8-03 Performance

- **Goal:** fast, and measured.
- **Size:** M
- **Files:** `packages/daemon/test/perf/`
- **Steps:** measure, then fix only what misses:

  | What | Target |
  |---|---|
  | Event to phone screen, home Wi-Fi | Under 150 ms, 95% of the time |
  | Tap Allow to agent continuing | Under 300 ms on Wi-Fi |
  | Open the app to a usable inbox | Under 2 s |
  | Open a 1,000-item session | Under 1 s |
  | Scrolling during streaming | No visible stutter |
  | Daemon memory with 6 idle sessions | Under 150 MB, without the agents |
  | Daemon processor use when idle | Under 1% |

  If long sessions stutter, replace the scroll view now, on a branch, and repeat all keyboard checks.
- **Done when:** the numbers are in `docs/`, with the date and phone model.

### M8-04 Accessibility and polish

- **Goal:** comfortable for everyone, including you at night.
- **Size:** M
- **Steps:** try the whole approval flow with the phone's screen reader only. Test the largest text
  size, reduced motion and one-handed use. Check that status never relies on colour alone. Check that
  the small capital labels are readable. Add light haptics to send, stop and new approvals.
- **Done when:** you can approve and deny with your eyes closed.

### M8-05 Updates and backups

- **Goal:** updating never loses data.
- **Size:** M
- **Steps:**
  1. `cockpitd update` builds the new version beside the old one, backs up the database, switches, and
     checks `/health`. If that fails, it switches back and restores the backup.
  2. Warn if a session is running.
  3. Keep the last three backups, with the same file permissions as the database.
  4. If the app and daemon versions don't match, say which one to update.
  5. Test every migration from every earlier version, using saved sample databases.
- **Done when:** a deliberately broken update rolls back by itself.

### M8-06 Watch for agent changes

- **Goal:** find out about protocol changes before they hurt.
- **Size:** S
- **Steps:**
  1. Keep one file with the tested version of each agent.
  2. `cockpitd doctor` compares it with what is installed.
  3. A weekly GitHub job installs the latest pi, Codex and SDK packages. It runs the pi gate test
     against the stand-in model, compares Codex's generated types, and compiles the Claude helper. None
     of these need an account.
  4. If the pi gate test fails on a new version, treat it as urgent. It may mean approvals are being
     skipped.
- **Done when:** the job has run once and reported correctly.

### M8-07 Real push notifications (optional)

- **Goal:** notifications from Cockpit itself.
- **Size:** M
- **Needs:** a development build and the paid Apple program ($99 per year).
- **Steps:**
  1. Create the build with EAS, or with Xcode if you have it.
  2. Register the phone's push token with the daemon.
  3. Send through Expo's service, with the same rules and the same plain text as ntfy. Check delivery
     receipts, and drop tokens that report `DeviceNotRegistered`.
  4. Don't put Allow on the notification. You should see the full command first. Deny is fine.
  5. Keep ntfy as a fallback.
- **Also try here:** Face ID for a risky request. In Expo Go it is always the passcode.
- **Done when:** A7 is true using Cockpit's own notifications.

---

## 18. M9: Release

### M9-01 README and guides

- **Goal:** a stranger can install it.
- **Size:** M
- **Steps:** write what it is, a screenshot, requirements, install, pairing, everyday use, fixing
  problems, and a plain security section with the limits from M8-02. Add a licence. The repo is public
  and has none, so by default other people have no clear right to reuse the code.
- **Done when:** someone else follows it without asking you anything.

### M9-02 Clean install

- **Goal:** prove it works from nothing.
- **Size:** S
- **Steps:** use a new macOS user account or another Mac. Follow only the README. Write down every
  place you hesitate, and fix it.
- **Done when:** under 20 minutes from clone to first approval.

### M9-03 Final checks

- **Goal:** everything in section 3.2 is ticked.
- **Size:** M
- **Steps:**
  1. Run the whole device script in section 20.
  2. Run `gate:full` on a clean copy.
  3. Scan the repo and its full history for personal details again.
  4. Check the brand rules for the agent logos in `assets/agents`. If you can't confirm one is allowed,
     use the geometric marks you already designed. They are in commit `d7e3988`.
  5. Read the Claude policy pages again, as noted in M7-01.
- **Done when:** A1 to A13 are ticked, each with a date.

### M9-04 Publish

- **Goal:** version 1.0.
- **Size:** S
- **Steps:** write the changelog, tag `v1.0.0`, record a 60-second video of a real approval using a
  demo repo, and publish the release. Check the video for personal details.
- **Done when:** the release is public and the install steps point to it.

---

## 19. Testing strategy

`AGENTS.md` stays in force: tests first, never weaken a test, no `--no-verify`.

### 19.1 What kind of test goes where

| Layer | Tool | Covers |
|---|---|---|
| Pure logic | `bun test` | Types, mappers, risk, diffs, reducer, sync, time |
| Random input | `fast-check` | Guards never throw, sync always converges, parsers survive anything |
| Parts together | `bun test` | Store, hub, server, WebSocket, adapters with fake agents |
| Real pi, stand-in model | `bun test` | The gate blocks and allows, checked on disk |
| Components | `jest-expo` | Sheet, composer, cards, labels |
| Whole daemon | `scripts/e2e-local.ts` | The main flows, start to finish |
| Breaking things | `test/chaos` | M8-01 |
| Speed | `test/perf` | M8-03 |
| Real agents | `cockpitd doctor --live` | By hand, before a release. Uses credit |
| Real phone | Section 20 | By hand, at the end of each milestone |

### 19.2 The tests that matter most

If one of these seven fails, stop and fix it before anything else.

1. **Nothing runs before you answer, and only what you approved runs.** Checked on disk, for each agent.
2. **Silence means no.** Daemon killed, phone offline, garbage answer: the command did not run.
3. **Stop works during an approval,** and the command does not run afterwards.
4. **One answer wins,** even with two phones.
5. **State converges** after any pattern of disconnects.
6. **No secrets leave.** Logs, notifications and diagnostics are searched for planted secrets.
7. **No bypass flags.** Every agent's start arguments are checked for the forbidden ones.

### 19.3 The shared adapter suite

Written once in M1-05 and run against fake, pi, Codex and Claude. Start from C1 to C24 in section 14.12
of the old plan, and add:

| ID | Check |
|---|---|
| C31 | The tool card says "waiting", not "running", while an approval is open |
| C32 | Stop during an approval finishes within 2 seconds |
| C33 | A denied tool shows as denied, not as an error |
| C34 | Loading history twice adds nothing |
| C35 | A message echo carries its `clientMsgId` |
| C36 | The adapter closes all its processes on shutdown |
| C37 | Arguments never include a bypass flag, whatever the config says |
| C38 | Two approvals in one session are both answerable |

The old plan uses C25 to C30 for checks across agents. Keep those numbers.

### 19.4 About the old plan's long test list

Appendix O of the old plan names hundreds of tests. Use it for ideas, and don't chase the number. Skip
those about things this plan removed: the `events` table, overlay address checks, certificate pinning
and Telegram.

### 19.5 Keeping the gate fast

A slow gate gets resented, then skipped. Mutation testing will grow the most.

- Keep `bun run gate` under 60 seconds. Move anything slower to `gate:full`.
- Mutation testing already has a cache. Keep it working as targets are added.
- Run only the tests for the file you are editing while you work. Run the gate once, before the commit.
- No test may use the internet, a real account or the real home folder.

---

## 20. Device test script

Run the parts that exist at the end of each milestone. Do it on a real phone, on mobile data, unless it
says otherwise. Write the date and result next to each.

### 20.1 Connection

- [ ] T01 Pair with the QR code
- [ ] T02 Pair by typing the code
- [ ] T03 A used QR code is refused
- [ ] T04 Wi-Fi to mobile data while text streams: nothing lost or repeated
- [ ] T05 Airplane mode for 2 minutes, then off: catches up
- [ ] T06 Lock the phone for 10 minutes, unlock: live again within 3 seconds
- [ ] T07 Restart the daemon while the app is open: reconnects by itself
- [ ] T08 Remove the phone from the Mac: the app returns to pairing
- [ ] T09 Turn Tailscale off on the phone: a clear message appears

### 20.2 Sessions

- [ ] T10 Start a session in a repo you choose
- [ ] T11 Text appears smoothly while it is written
- [ ] T12 Send a message mid-run, as steer
- [ ] T13 Queue a follow-up: it runs afterwards
- [ ] T14 Stop during text
- [ ] T15 Stop during an open approval: the command doesn't run
- [ ] T16 Scroll up during a run: the view stays put
- [ ] T17 Keyboard opens: the last message stays visible
- [ ] T18 Keyboard closes: no gap remains
- [ ] T19 Rename, change model, change thinking
- [ ] T20 Open a session started on the Mac
- [ ] T21 Hand off to the Mac, add a message there, take it back

### 20.3 Approvals

- [ ] T22 Allow a command: it runs. Check on the Mac
- [ ] T23 Deny a command: it doesn't run. Check on the Mac
- [ ] T24 Deny with a message: the agent reacts to it
- [ ] T25 A file change shows the right diff before you allow it
- [ ] T26 A destructive command asks for Face ID or the passcode
- [ ] T27 A very long command can be read to the end
- [ ] T28 Two approvals in one session: both can be answered
- [ ] T29 Stop the run from a second device while the sheet is open: the phone says it is closed
- [ ] T30 Tap Allow twice quickly: one answer is sent
- [ ] T31 Leave an approval for 30 minutes: it is still waiting
- [ ] T32 Answer a multiple-choice question
- [ ] T33 Use "always allow", repeat the command, then remove the rule

### 20.4 Away from the desk

- [ ] T34 App closed: an approval buzzes within 10 seconds
- [ ] T35 Tap the notification: you reach the right approval
- [ ] T36 App open: no notification
- [ ] T37 Notification text shows nothing private
- [ ] T38 Quiet hours hide "finished" but not approvals
- [ ] T39 Restart the Mac and log in: the phone reconnects
- [ ] T40 A 30-minute run finishes with the Mac's screen off

### 20.5 Comfort

- [ ] T41 Largest text size: nothing is cut off
- [ ] T42 Screen reader: approve and deny
- [ ] T43 Outdoors in sunlight: readable
- [ ] T44 One hand: every main action is reachable

---

## 21. Running it: setup, upgrade, recovery

Commands marked † don't exist yet. The milestone that adds each is in brackets.

### 21.1 Development, today

```sh
git clone https://github.com/Raunak0713/cockpit
cd cockpit
bun install
bun run hooks:install
bun run gate
bun run mobile          # open the QR code in Expo Go
```

### 21.2 Development, after M2

```sh
export COCKPIT_HOME=/tmp/cockpit-dev     # † [M1] keeps test data away from real data
COCKPIT_FAKE_AGENT=1 bun run daemon      # † [M1]

# in a second terminal, with the same COCKPIT_HOME
tailscale serve --bg 4318
bun run cockpitd pair                    # † [M2]
bun run mobile
```

If the installed daemon is running, give the development one a different port in its config.

### 21.3 Normal installation, after M5

```sh
bun run cockpitd install                 # † [M5] builds, installs, starts at login
tailscale serve --bg 4318                # remembered after restarts
cockpitd doctor                          # † [M3]
cockpitd pair                            # † [M2]
```

### 21.4 When something is wrong

| Problem | First steps |
|---|---|
| The phone can't connect | Is Tailscale on, on both? Open `/health` in the phone's browser. Run `cockpitd status` |
| It worked until the Mac restarted | Did you log in? It starts at login, not before. Then `cockpitd doctor` |
| An agent is "unavailable" | `cockpitd doctor` shows the command to run |
| A session is stuck | Stop it. If that fails, hand it off, then take it back |
| Agents can't read a repo | macOS permissions. `cockpitd doctor` names the one to grant |
| The database is damaged | `cockpitd stop`, restore a backup from `~/.cockpit/backups`, start |
| The phone is lost | `cockpitd devices remove <id>` at once. Also remove it in Tailscale |
| You suspect misuse | `cockpitd stop`, turn off Tailscale on the Mac, then read the audit log |

### 21.5 Removing it

```sh
cockpitd uninstall                       # † [M5] asks before deleting data
tailscale serve reset                    # removes ALL your Serve settings, not only Cockpit's
```

Your pi, Codex and Claude sessions stay where they are. Cockpit never owned them.

---

## 22. Risks

| Risk | Chance | Impact | What we do |
|---|---|---|---|
| An agent update breaks or skips approvals | Medium | **Severe** | M3-02 proves the gate is loaded at each start. M8-06 tests new versions weekly. Versions are pinned |
| Something else in pi runs code without passing the gate, such as another extension | Low | Severe | The gate asks for every tool it doesn't know. The README states the limit |
| Another pi extension changes a command after you approve it | Low | Severe | The gate locks the input. Tested in M3-02 |
| You approve by reflex | High | High | Full command, clear labels, short delay, Face ID for destructive ones, fewer pointless prompts |
| macOS blocks access to `~/Documents` | Medium | High | Tested first in M5-01 |
| The Mac sleeps and can't be reached | Medium | High | M5-02, and a setup step for when it is plugged in |
| ntfy can't open the app on iPhone | Medium | Medium | Checked in M5-03. Real push is the upgrade |
| Tailscale Serve doesn't carry WebSockets reliably | Low | Medium | Checked first in M2-01, with a fallback ready |
| Expo Go lags behind or drops the SDK version | Medium | Medium | Don't upgrade casually. A development build removes the risk |
| Claude's rules for SDK use change | Medium | Medium | Checked in M7-01 and again before M9 |
| The work stalls before it is useful | Medium | High | M3 and M5 are useful on their own. Section 23 says what to cut |
| Personal details leak into the public repo again | Medium | Medium | M0-06 blocks them in the gate |
| The gate becomes slow | Medium | Medium | Section 19.5 |

---

## 23. What to cut if you run short

**Never cut:** M0-03, M0-05, M1-04, M2-05, M3-02, M3-06, and the seven tests in 19.2.

**Cut first, in this order:**

1. M8-07, real push. ntfy is enough.
2. M4-06, approval modes and rules. Asking every time is safe, only slower.
3. M8-03 and M8-04, apart from what bothers you.
4. M7, Claude. Anthropic has its own remote control for Claude Code, so this one has an alternative.
5. M6, Codex.
6. M4-03, resuming sessions made on the Mac.

**The smallest version worth having:** M0, M1, M2, M3, M5-01, M5-02 and M5-03, plus M4-01 and M4-02 so
you can start sessions from the phone. That is pi only, with real approvals, running in the background,
with notifications.

**After version 1, in the order I would add them:**

1. Images in prompts, because screenshots are the natural thing to send from a phone.
2. Reviewing all changes in a repo, and committing them.
3. Starting a session from a saved prompt.
4. Light mode.
5. Live Activities on the lock screen.
6. More than one Mac.

---

## 24. Working through this on the $20 plan

The main rule is one task per session. Starting fresh is cheaper than a long conversation that carries
everything along.

### 24.1 A prompt you can paste

```
Read AGENTS.md, then sections 5 and 7 of PLAN.md and the section for <M1>.
Do task <M1-03> only.

- Write the failing tests first and show me that they fail.
- Then write the code.
- Run only the tests for the files you touch. Run `bun run gate` once at the end.
- Don't start the next task.
- If the plan is wrong about something, stop and tell me instead of working around it.
- Finish with: what changed, what you tested, and anything I should check by hand.
```

### 24.2 Habits that save your limits

- Point Claude at a section, not at all of `docs/COCKPIT_PLAN.md`. That file is over 6,000 lines.
- Use medium effort for most tasks. Use high for M1-03, M2-05, M3-02, M3-03 and M7-03, where a subtle
  mistake costs the most.
- Ask for a short plan before L tasks, and correct that instead of the code.
- Split an L task at a natural line if your session runs low. Tests and types first is a good split.
- Commit after every task, so a bad session costs one task at most.
- Do the phone checks yourself. Claude can't feel a laggy scroll.

### 24.3 Review checklist for each task

- [ ] Does it do only what the task says?
- [ ] Was any existing test changed? If so, is the reason a changed requirement, and is it in the report?
- [ ] For anything about approvals: what happens if this line fails? Is the answer "nothing runs"?
- [ ] Is there any real path, name or address in the diff?
- [ ] Is the box in section 25 updated in the same commit?

---

## 25. Progress tracker

Tick a task in the same commit that finishes it.

**M0 Foundations**
- [x] M0-01 Tidy the documents
- [x] M0-02 Make the gate honest
- [x] M0-03 Extend the protocol
- [x] M0-04 Handle the new fields in the reducer
- [x] M0-05 Strengthen the risk labels
- [x] M0-06 Close the redaction gaps and protect the public repo
- [x] M0-07 Record real pi conversations (your Mac)

**M1 Daemon core**
- [x] M1-01 Logging and child processes
- [x] M1-02 Database
- [x] M1-03 The hub
- [x] M1-04 Approval manager
- [x] M1-05 Adapter interface and fake agent
- [x] M1-06 HTTP server and login
- [x] M1-07 WebSocket
- [x] M1-08 Startup, shutdown and crash recovery
- [x] M1-09 Command line tool
- [x] M1-10 End-to-end script

**M2 The phone goes live**
- [ ] M2-01 Prove the network path (your Mac and phone)
- [ ] M2-02 App foundations
- [ ] M2-03 Pairing
- [ ] M2-04 Network client
- [ ] M2-05 Sync and store
- [ ] M2-06 Live inbox
- [ ] M2-07 Live session
- [ ] M2-08 Live approvals
- [ ] M2-09 Component tests

**M3 Real pi**
- [x] M3-01 pi connection
- [x] M3-02 The approval gate
- [x] M3-03 Translate pi's messages
- [x] M3-04 Run pi through the daemon
- [ ] M3-05 First real approval (your Mac and phone)
- [x] M3-06 Stop that always works
- [ ] M3-07 Health checks
- [ ] M3-08 Protocol notes

**M4 Daily use**
- [x] M4-01 Repos
- [ ] M4-02 New session screen
- [ ] M4-03 Resume and history
- [ ] M4-04 Hand off to the Mac
- [ ] M4-05 Session controls
- [x] M4-06 Approval modes and rules
- [ ] M4-07 Readable output
- [ ] M4-08 Settings
- [ ] M4-09 Errors and empty states

**M5 Away from the desk**
- [ ] M5-01 Run in the background
- [ ] M5-02 Stay awake while working
- [ ] M5-03 Notifications with ntfy
- [ ] M5-04 Notification settings
- [ ] M5-05 Open from a notification
- [ ] M5-06 A week of real use (you)

**M6 Codex**
- [ ] M6-01 Record Codex (your Mac)
- [ ] M6-02 Types and connection
- [ ] M6-03 Translate Codex messages
- [ ] M6-04 Codex approvals
- [ ] M6-05 Codex sessions
- [ ] M6-06 Codex in the app
- [ ] M6-07 Use it for real (your Mac and phone)

**M7 Claude**
- [ ] M7-01 Choose the version and sign-in
- [ ] M7-02 Claude helper
- [ ] M7-03 Make sure Claude really asks
- [ ] M7-04 Record and translate
- [ ] M7-05 Claude approvals and questions
- [ ] M7-06 Claude sessions
- [ ] M7-07 Use it for real (your Mac and phone)

**M8 Hardening**
- [ ] M8-01 Break it on purpose
- [ ] M8-02 Security review
- [ ] M8-03 Performance
- [ ] M8-04 Accessibility and polish
- [ ] M8-05 Updates and backups
- [ ] M8-06 Watch for agent changes
- [ ] M8-07 Real push notifications (optional)

**M9 Release**
- [ ] M9-01 README and guides
- [ ] M9-02 Clean install
- [ ] M9-03 Final checks
- [ ] M9-04 Publish

---

## 26. Map to the older documents

### 26.1 Phases

| Old phase | Now |
|---|---|
| 0 Repo, gate, protocol, pi capture | Mostly done. The rest is M0 |
| 1 Daemon core, design system, mock screens | Design and mocks done. The daemon is M1 |
| 2 Pairing, WebSocket, push, reconnect | Pairing and WebSocket in M1 and M2. Push in M5 |
| 3 pi | M3 and M4 |
| 4 Codex | M6 |
| 5 Claude | M7 |
| 6 Inbox, polish, voice | Spread across M2, M4 and M8. For voice, use the phone keyboard's own dictation |
| 7 Hardening, background running | M5-01, M5-02 and M8 |
| 8 Release | M9 |

### 26.2 Parts of the old plan that are still the best reference

| Section | Use it for |
|---|---|
| 5 Screens | Wording and states. Ignore the visual style |
| 7.2, 7.3 | Field sources and tool names |
| 10.1 to 10.3 | Adapter detail, with the corrections in section 4 here |
| 14.12 | The shared adapter suite |
| Appendix A to E | Full command and event lists |
| Appendix G | Tables, with the changes in 7.7 |
| Appendix H | The launchd file |
| Appendix O | Ideas for tests |

### 26.3 Parts that no longer apply

| Section | Why |
|---|---|
| 4 Visual style | Replaced by the flat style you built |
| 6.5, 9.4 Replay from the database | Replaced by snapshots, in 7.2 |
| 8.4, 12.2 Overlay detection and bind rules | Replaced by Tailscale Serve |
| 9.5 Push | ntfy comes first |
| 11.5 WebSocket sample | The headers are in the wrong argument |
| 11.1 A new list component | Only if M8-03 shows a need |
| 17 D8 | Decided in section 5 |

---

## 27. Evidence and sources

### 27.1 What I ran

All in a Linux sandbox on 1 January 2027, not on your Mac.

| Check | Result |
|---|---|
| Full gate on a fresh clone at `940c7e0` | Passed, 192 tests, live checks skipped |
| `risk.ts` on a list of real commands | The gaps in 4.3 |
| Reducer with a repeated event | "hi" became "hihi" |
| Ring buffer, empty, asked about a gap | Said there was none |
| `redact.ts` on Cockpit's own secrets | Missed push tokens, device tokens and pairing codes |
| pi 1.2.0 with the gate extension and a stand-in model | The table in 4.1 |
| The same, with a second extension rewriting the command | It ran the rewritten command. Blocked after adding `lock` |
| pi 1.2.0 `abort` during an open dialog | No answer in 25 s. Worked when the dialog was cancelled too, in either order |
| Codex 0.178.0 `app-server` handshake and `thread/start` | Worked, one JSON message per line |
| Codex 0.178.0 type and schema generation | Worked, 294 v2 schema files |
| Agent SDK 0.3.358 | Read the types and code. Not run |

### 27.2 What I have not checked

- Anything on your Mac or phone.
- A real model turn with pi, Codex or Claude.
- Live Codex or Claude approvals.
- WebSockets through Tailscale Serve.
- Whether ntfy can open Cockpit on an iPhone.
- macOS permissions for a background daemon.

Each has a task that checks it before other work depends on it.

### 27.3 Sources

**pi**, from the `@earendil-works/pi-coding-agent` 1.2.0 package: `security.md`, `rpc.md`,
`rpc-commands.md`, `rpc-extension-ui.md`, `json.md`, `session-format.md`, `cli.md`, `codemode.md`
and `extensions.md`, all in its `docs` folder.

**Codex**, from the 0.178.0 package: output of `codex app-server generate-ts`.

**Claude**

- [Handle approvals and user input](https://code.claude.com/docs/en/agent-sdk/user-input)
- [Using the Agent SDK with your Claude plan](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)
- [Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)

**Expo**

- [Development builds FAQ](https://docs.expo.dev/develop/development-builds/faq/)
- [Notifications, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/notifications)
- [Push notifications FAQ](https://docs.expo.dev/push-notifications/faq/)
- [Free and paid Apple developer accounts](https://expo.dev/blog/apple-developer-program-explained-free-vs-paid)
- [Expo Go and the App Store](https://expo.dev/changelog/expo-go-and-app-store-may-2026)

**Tailscale**

- [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve)
- [The serve command](https://tailscale.com/docs/reference/tailscale-cli/serve)
- [HTTPS certificates and the public log](https://tailscale.com/docs/how-to/set-up-https-certificates)

**ntfy**

- [Publishing messages](https://docs.ntfy.sh/publish)
