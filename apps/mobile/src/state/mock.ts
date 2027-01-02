import type { Approval, DaemonEvent, Session } from "@cockpit/protocol";

const T0 = 1_767_225_600_000;

const crypt = { id: "r_crypt", name: "crypt", path: "~/Documents/Code/crypt", branch: "main" };
const payments = { id: "r_pay", name: "payments", path: "~/Documents/Code/payments" };

const piSession: Session = {
  id: "s_pi_migrate",
  agent: "pi",
  nativeId: "01a2cfc6-e6b1-729a-bad0-eeebe0864b14",
  title: "Migrate payments schema",
  repo: crypt,
  cwd: crypt.path,
  status: "idle",
  unread: true,
  createdAt: T0,
  updatedAt: T0 + 1_000,
  model: "claude-fable-5",
  modelDisplay: "Claude Fable 5",
  thinking: "high",
};

const claudeSession: Session = {
  id: "s_claude_auth",
  agent: "claude",
  nativeId: "claude-session-auth",
  title: "Refactoring the auth middleware",
  repo: crypt,
  cwd: crypt.path,
  status: "idle",
  unread: false,
  createdAt: T0 + 2_000,
  updatedAt: T0 + 3_000,
};

const codexSession: Session = {
  id: "s_codex_pay",
  agent: "codex",
  nativeId: "thr_payments",
  title: "Fix flaky test in payments",
  repo: payments,
  cwd: payments.path,
  status: "idle",
  unread: false,
  createdAt: T0 - 60_000,
  updatedAt: T0 - 30_000,
  costUsd: 0.14,
  lastLine: "Completed · 2m 14s",
};

export const mockApproval: Approval = {
  id: "a_migrate",
  sessionId: piSession.id,
  agent: "pi",
  createdAt: T0 + 5_000,
  kind: "command",
  title: "Run migrations?",
  message: "applies the new payments schema",
  command: "bun run migrate",
  cwd: crypt.path,
  risk: ["runs_command"],
  allowAlways: true,
  status: "pending",
};

/** A request that must never be one tap away. */
export const mockRiskyApproval: Approval = {
  id: "a_force_push",
  sessionId: codexSession.id,
  agent: "codex",
  createdAt: T0 + 5_500,
  kind: "command",
  title: "Force push to main?",
  message: "the branch was rebased",
  command: "git push --force origin main",
  cwd: payments.path,
  risk: ["runs_command", "network", "destructive"],
  destructive: true,
  status: "pending",
};

export const mockRepos = [crypt, payments];

export function findMockApproval(id: string | undefined): Approval | undefined {
  return [mockApproval, mockRiskyApproval].find((approval) => approval.id === id);
}

export function buildMockEvents(): DaemonEvent[] {
  return [
    {
      seq: 1,
      type: "daemon_status",
      connected: true,
      agents: {
        pi: { available: true, version: "1.2.0", authed: true },
        codex: { available: true, version: "0.178.0", authed: true },
        claude: { available: true, version: "2.1.215", authed: true },
      },
    },
    { seq: 2, type: "session_upsert", session: codexSession },
    { seq: 3, type: "session_upsert", session: claudeSession },
    {
      seq: 4,
      type: "session_status",
      sessionId: claudeSession.id,
      status: "running",
      lastLine: "Editing src/auth.ts…",
    },
    { seq: 5, type: "session_upsert", session: piSession },
    {
      seq: 6,
      type: "approval_request",
      approval: mockApproval,
    },
    {
      seq: 7,
      type: "session_status",
      sessionId: piSession.id,
      status: "needs_you",
      lastLine: "Waiting for approval: bun run migrate",
    },
    {
      seq: 8,
      type: "approval_resolved",
      approvalId: mockApproval.id,
      sessionId: piSession.id,
      resolution: { decision: "allow_once", by: "phone", at: T0 + 6_000 },
    },
    {
      seq: 9,
      type: "session_status",
      sessionId: piSession.id,
      status: "running",
      lastLine: "Applying 2 files…",
    },
    {
      seq: 10,
      type: "item_start",
      item: {
        id: "i_user_1",
        sessionId: piSession.id,
        seq: 10,
        kind: "user_message",
        createdAt: T0 + 6_100,
        status: "done",
        text: "Add the migration and run the tests",
      },
    },
    {
      seq: 11,
      type: "item_start",
      item: {
        id: "i_text_1",
        sessionId: piSession.id,
        seq: 11,
        kind: "assistant_text",
        createdAt: T0 + 6_200,
        status: "streaming",
        text: "",
      },
    },
    {
      seq: 12,
      type: "item_delta",
      sessionId: piSession.id,
      itemId: "i_text_1",
      channel: "text",
      delta: "I'll inspect the schema, add ",
    },
    {
      seq: 13,
      type: "item_delta",
      sessionId: piSession.id,
      itemId: "i_text_1",
      channel: "text",
      delta: "the migration and run the test suite.",
    },
    {
      seq: 14,
      type: "item_end",
      sessionId: piSession.id,
      itemId: "i_text_1",
      item: {
        id: "i_text_1",
        sessionId: piSession.id,
        seq: 11,
        kind: "assistant_text",
        createdAt: T0 + 6_200,
        status: "done",
        text: "I'll inspect the schema, add the migration and run the test suite.",
      },
    },
    {
      seq: 15,
      type: "item_start",
      item: {
        id: "i_tool_1",
        sessionId: piSession.id,
        seq: 15,
        kind: "tool_call",
        createdAt: T0 + 6_300,
        status: "streaming",
        tool: {
          callId: "call_1",
          name: "edit",
          title: "Edited 2 files",
          subtitle: "src/db/schema.ts · src/db/migrate.ts",
        },
      },
    },
    {
      seq: 16,
      type: "item_update",
      sessionId: piSession.id,
      itemId: "i_tool_1",
      patch: {
        status: "done",
        durationMs: 42,
        tool: {
          callId: "call_1",
          name: "edit",
          title: "Edited 2 files",
          subtitle: "src/db/schema.ts · src/db/migrate.ts",
        },
        diff: {
          files: [
            { path: "src/db/schema.ts", additions: 28, deletions: 4 },
            { path: "src/db/migrate.ts", additions: 14, deletions: 0 },
          ],
          additions: 42,
          deletions: 4,
        },
      },
    },
    {
      seq: 17,
      type: "item_start",
      item: {
        id: "i_turn_1",
        sessionId: piSession.id,
        seq: 17,
        kind: "turn_summary",
        createdAt: T0 + 6_400,
        status: "done",
        notice: {
          code: "completed",
          text: "Completed · 14s · 8.2k tokens · $0.14",
          severity: "info",
        },
      },
    },
    {
      seq: 18,
      type: "session_patch",
      sessionId: piSession.id,
      patch: { lastLine: "Completed · 14s", contextPct: 12.4, costUsd: 0.14 },
    },
    {
      seq: 19,
      type: "session_status",
      sessionId: piSession.id,
      status: "idle",
      lastLine: "Completed · 14s",
    },
    {
      seq: 20,
      type: "item_start",
      item: {
        id: "i_text_2",
        sessionId: claudeSession.id,
        seq: 20,
        kind: "assistant_text",
        createdAt: T0 + 7_000,
        status: "streaming",
        text: "Looking at the auth middleware now…",
      },
    },
    {
      seq: 21,
      type: "item_start",
      item: {
        id: "i_tool_2",
        sessionId: claudeSession.id,
        seq: 21,
        kind: "tool_call",
        createdAt: T0 + 7_100,
        status: "done",
        durationMs: 1200,
        tool: {
          callId: "call_2",
          name: "test",
          rawName: "Bash",
          title: "Ran bun test",
          subtitle: "bun test --bail",
          resultPreview: "12 passed",
        },
      },
    },
    {
      seq: 22,
      type: "heartbeat",
      at: T0 + 7_500,
    },
  ];
}

/** Events for the interactive live-session mock: approval pending + streamed text + diff card. */
export function buildMockLiveSessionEvents(): DaemonEvent[] {
  const session: Session = {
    ...piSession,
    status: "running",
    contextPct: 12.4,
    lastLine: "Editing src/db/schema.ts…",
  };
  const approval: Approval = { ...mockApproval, createdAt: T0 + 1_000, status: "pending" };
  return [
    { seq: 1, type: "session_upsert", session },
    {
      seq: 2,
      type: "item_start",
      item: {
        id: "i_user_live",
        sessionId: session.id,
        seq: 2,
        kind: "user_message",
        createdAt: T0 + 100,
        status: "done",
        text: "Add the migration and run the tests",
      },
    },
    {
      seq: 3,
      type: "item_start",
      item: {
        id: "i_think_live",
        sessionId: session.id,
        seq: 3,
        kind: "thinking",
        createdAt: T0 + 200,
        status: "done",
        durationMs: 6000,
        text: "Inspect schema, write migration, run bun test.",
      },
    },
    {
      seq: 4,
      type: "item_start",
      item: {
        id: "i_text_live",
        sessionId: session.id,
        seq: 4,
        kind: "assistant_text",
        createdAt: T0 + 300,
        status: "streaming",
        text: "I'll inspect the payments schema first, then add the migration and run the test suite.",
      },
    },
    {
      seq: 5,
      type: "item_start",
      item: {
        id: "i_tool_live",
        sessionId: session.id,
        seq: 5,
        kind: "tool_call",
        createdAt: T0 + 400,
        status: "done",
        durationMs: 42,
        tool: {
          callId: "call_live",
          name: "edit",
          title: "Edited 2 files",
          subtitle: "src/db/schema.ts · src/db/migrate.ts",
          resultPreview: "2 files changed",
        },
        diff: {
          files: [
            { path: "src/db/schema.ts", additions: 28, deletions: 4 },
            { path: "src/db/migrate.ts", additions: 14, deletions: 0 },
          ],
          additions: 42,
          deletions: 4,
        },
      },
    },
    { seq: 6, type: "approval_request", approval },
    {
      seq: 7,
      type: "session_status",
      sessionId: session.id,
      status: "needs_you",
      lastLine: "Waiting for approval: bun run migrate",
    },
  ];
}

/** What a session screen opens with. Each session has its own agent, title and history. */
export function buildMockSessionEvents(id: string): DaemonEvent[] {
  if (id === piSession.id) return buildMockLiveSessionEvents();
  if (id === claudeSession.id) {
    return [
      {
        seq: 1,
        type: "session_upsert",
        session: { ...claudeSession, status: "running", lastLine: "Editing src/auth.ts…" },
      },
      {
        seq: 2,
        type: "item_start",
        item: {
          id: "i_user_claude",
          sessionId: id,
          seq: 2,
          kind: "user_message",
          createdAt: T0 + 2_100,
          status: "done",
          text: "Split the auth middleware into smaller steps",
        },
      },
      {
        seq: 3,
        type: "item_start",
        item: {
          id: "i_text_claude",
          sessionId: id,
          seq: 3,
          kind: "assistant_text",
          createdAt: T0 + 2_200,
          status: "done",
          text: "Looking at the auth middleware now. I'll run its tests before I change anything.",
        },
      },
      {
        seq: 4,
        type: "item_start",
        item: {
          id: "i_tool_claude",
          sessionId: id,
          seq: 4,
          kind: "tool_call",
          createdAt: T0 + 2_300,
          status: "done",
          durationMs: 1_200,
          tool: {
            callId: "call_claude",
            name: "test",
            rawName: "Bash",
            title: "Ran bun test",
            subtitle: "bun test --bail",
            resultPreview: "12 passed",
          },
        },
      },
    ];
  }
  if (id === codexSession.id) {
    return [
      { seq: 1, type: "session_upsert", session: codexSession },
      {
        seq: 2,
        type: "item_start",
        item: {
          id: "i_user_codex",
          sessionId: id,
          seq: 2,
          kind: "user_message",
          createdAt: T0 - 59_000,
          status: "done",
          text: "The refund test fails about one run in ten. Find out why and fix it",
        },
      },
      {
        seq: 3,
        type: "item_start",
        item: {
          id: "i_text_codex",
          sessionId: id,
          seq: 3,
          kind: "assistant_text",
          createdAt: T0 - 58_000,
          status: "done",
          text: "The test read the clock twice, so it failed when a second passed in between. It now uses one fixed time.",
        },
      },
      {
        seq: 4,
        type: "item_start",
        item: {
          id: "i_tool_codex",
          sessionId: id,
          seq: 4,
          kind: "tool_call",
          createdAt: T0 - 57_000,
          status: "done",
          durationMs: 64,
          tool: { callId: "call_codex", name: "edit", title: "Edited 1 file" },
          diff: {
            files: [{ path: "src/refund.test.ts", additions: 6, deletions: 3 }],
            additions: 6,
            deletions: 3,
          },
        },
      },
      {
        seq: 5,
        type: "item_start",
        item: {
          id: "i_turn_codex",
          sessionId: id,
          seq: 5,
          kind: "turn_summary",
          createdAt: T0 - 30_000,
          status: "done",
          notice: { code: "completed", text: "Completed · 2m 14s · $0.14", severity: "info" },
        },
      },
    ];
  }
  return [];
}
