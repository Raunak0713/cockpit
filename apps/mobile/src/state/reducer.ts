import type {
  AgentHealth,
  AgentKind,
  Approval,
  ApprovalDecision,
  DaemonEvent,
  Session,
  SessionPatch,
  TimelineItem,
} from "@cockpit/protocol";

export interface AppState {
  sessions: Record<string, Session>;
  itemsBySession: Record<string, TimelineItem[]>;
  approvals: Record<string, Approval>;
  lastSeq: number;
  connected: boolean;
  agents: Record<AgentKind, AgentHealth> | null;
}

export function initialState(): AppState {
  return {
    sessions: {},
    itemsBySession: {},
    approvals: {},
    lastSeq: 0,
    connected: false,
    agents: null,
  };
}

function advance(state: AppState, seq: number): number {
  return Math.max(seq, state.lastSeq);
}

/** `null` removes a field. The protocol guard only lets `null` through for optional fields. */
function patchSession(session: Session, patch: SessionPatch): Session {
  const merged = { ...session, ...patch, id: session.id };
  return Object.fromEntries(
    Object.entries(merged).filter(([, value]) => value !== null),
  ) as unknown as Session;
}

function closedStatus(decision: ApprovalDecision): Approval["status"] {
  if (decision === "expired") return "expired";
  if (decision === "cancel") return "cancelled";
  return "resolved";
}

function oldestPending(approvals: Record<string, Approval>, sessionId: string): Approval | null {
  const pending = Object.values(approvals)
    .filter((a) => a.sessionId === sessionId && a.status === "pending")
    .sort((a, b) => a.createdAt - b.createdAt);
  return pending[0] ?? null;
}

function upsertItem(items: TimelineItem[], item: TimelineItem): TimelineItem[] {
  const idx = items.findIndex((i) => i.id === item.id);
  if (idx === -1) return [...items, item];
  const copy = items.slice();
  copy[idx] = item;
  return copy;
}

export function applyEvent(state: AppState, event: DaemonEvent): AppState {
  switch (event.type) {
    case "session_upsert": {
      return {
        ...state,
        lastSeq: advance(state, event.seq),
        sessions: { ...state.sessions, [event.session.id]: event.session },
      };
    }
    case "session_status": {
      const existing = state.sessions[event.sessionId];
      if (!existing) return { ...state, lastSeq: advance(state, event.seq) };
      const next: Session = {
        ...existing,
        status: event.status,
        lastLine: event.lastLine ?? existing.lastLine,
        error: event.error ?? (event.status === "error" ? existing.error : undefined),
      };
      return {
        ...state,
        lastSeq: advance(state, event.seq),
        sessions: { ...state.sessions, [existing.id]: next },
      };
    }
    case "session_patch": {
      const existing = state.sessions[event.sessionId];
      if (!existing) return { ...state, lastSeq: advance(state, event.seq) };
      return {
        ...state,
        lastSeq: advance(state, event.seq),
        sessions: { ...state.sessions, [existing.id]: patchSession(existing, event.patch) },
      };
    }
    case "item_start": {
      const sessionId = event.item.sessionId;
      const items = state.itemsBySession[sessionId] ?? [];
      return {
        ...state,
        lastSeq: advance(state, event.seq),
        itemsBySession: { ...state.itemsBySession, [sessionId]: upsertItem(items, event.item) },
      };
    }
    case "item_delta": {
      const items = state.itemsBySession[event.sessionId] ?? [];
      const idx = items.findIndex((i) => i.id === event.itemId);
      if (idx === -1) return { ...state, lastSeq: advance(state, event.seq) };
      const current = items[idx];
      if (!current) return { ...state, lastSeq: advance(state, event.seq) };
      const updated: TimelineItem = {
        ...current,
        text: `${current.text ?? ""}${event.delta}`,
        status: current.status ?? "streaming",
      };
      const copy = items.slice();
      copy[idx] = updated;
      return {
        ...state,
        lastSeq: advance(state, event.seq),
        itemsBySession: { ...state.itemsBySession, [event.sessionId]: copy },
      };
    }
    case "item_update": {
      const items = state.itemsBySession[event.sessionId] ?? [];
      const idx = items.findIndex((i) => i.id === event.itemId);
      if (idx === -1) return { ...state, lastSeq: advance(state, event.seq) };
      const current = items[idx];
      if (!current) return { ...state, lastSeq: advance(state, event.seq) };
      const copy = items.slice();
      copy[idx] = { ...current, ...event.patch };
      return {
        ...state,
        lastSeq: advance(state, event.seq),
        itemsBySession: { ...state.itemsBySession, [event.sessionId]: copy },
      };
    }
    case "item_end": {
      const sessionId = event.item.sessionId;
      const items = state.itemsBySession[sessionId] ?? [];
      return {
        ...state,
        lastSeq: advance(state, event.seq),
        itemsBySession: { ...state.itemsBySession, [sessionId]: upsertItem(items, event.item) },
      };
    }
    case "approval_request": {
      const approval = event.approval;
      const approvals = { ...state.approvals, [approval.id]: approval };
      const session = state.sessions[approval.sessionId];
      const oldest = oldestPending(approvals, approval.sessionId) ?? approval;
      const sessions = session
        ? { ...state.sessions, [session.id]: { ...session, pendingApprovalId: oldest.id } }
        : state.sessions;
      return { ...state, lastSeq: advance(state, event.seq), approvals, sessions };
    }
    case "approval_resolved": {
      const approval = state.approvals[event.approvalId];
      const approvals = approval
        ? {
            ...state.approvals,
            [event.approvalId]: {
              ...approval,
              status: closedStatus(event.resolution.decision),
              resolution: event.resolution,
            },
          }
        : state.approvals;
      const session = state.sessions[event.sessionId];
      let sessions = state.sessions;
      if (session && session.pendingApprovalId === event.approvalId) {
        const { pendingApprovalId: _closed, ...rest } = session;
        const next = oldestPending(approvals, session.id);
        sessions = {
          ...state.sessions,
          [session.id]: next ? { ...rest, pendingApprovalId: next.id } : rest,
        };
      }
      return { ...state, lastSeq: advance(state, event.seq), approvals, sessions };
    }
    case "session_removed": {
      const sessions = { ...state.sessions };
      delete sessions[event.sessionId];
      const itemsBySession = { ...state.itemsBySession };
      delete itemsBySession[event.sessionId];
      const approvals: Record<string, Approval> = {};
      for (const [id, approval] of Object.entries(state.approvals)) {
        if (approval.sessionId !== event.sessionId) approvals[id] = approval;
      }
      return {
        ...state,
        lastSeq: advance(state, event.seq),
        sessions,
        itemsBySession,
        approvals,
      };
    }
    case "daemon_status": {
      return {
        ...state,
        lastSeq: advance(state, event.seq),
        connected: event.connected,
        agents: event.agents,
      };
    }
    case "heartbeat": {
      return { ...state, lastSeq: advance(state, event.seq) };
    }
    default: {
      return state;
    }
  }
}

export function applyEvents(state: AppState, events: DaemonEvent[]): AppState {
  let next = state;
  for (const event of events) next = applyEvent(next, event);
  return next;
}

export interface InboxSections {
  needsYou: Session[];
  running: Session[];
  recent: Session[];
}

function approvalTimestamp(state: AppState, session: Session): number {
  const approval = session.pendingApprovalId
    ? state.approvals[session.pendingApprovalId]
    : undefined;
  return approval?.createdAt ?? session.updatedAt;
}

export function inboxSections(state: AppState): InboxSections {
  const sessions = Object.values(state.sessions);
  const needsYou = sessions
    .filter((s) => s.status === "needs_you")
    .sort((a, b) => approvalTimestamp(state, a) - approvalTimestamp(state, b));
  const running = sessions
    .filter((s) => s.status === "running")
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const recent = sessions
    .filter((s) => s.status !== "needs_you" && s.status !== "running")
    .sort((a, b) => b.updatedAt - a.updatedAt);
  return { needsYou, running, recent };
}

export function pendingApprovalForSession(state: AppState, sessionId: string): Approval | null {
  return oldestPending(state.approvals, sessionId);
}

export function sessionItems(state: AppState, sessionId: string): TimelineItem[] {
  return state.itemsBySession[sessionId] ?? [];
}

export function unreadCount(state: AppState): number {
  return Object.values(state.sessions).filter((s) => s.unread).length;
}
