# Cockpit

**Unified phone control for pi, Codex & Claude.**

Cockpit turns an always-on MacBook into a private agent server and gives you a calm, native-feeling
phone app that shows every pi, Codex and Claude session as one inbox — stream work as structured
cards, approve commands with one thumb, steer runs mid-flight, and get a push the moment an agent
needs you. Local-first, private overlay only, exactly three agents.

## Docs

- [`PLAN.md`](./PLAN.md) — the current plan: what is built, what is next, and in what order
- [`docs/PROTOCOL.md`](./docs/PROTOCOL.md) — what each agent's protocol really sends
- [`docs/DESIGN_RESEARCH.md`](./docs/DESIGN_RESEARCH.md) — how the app looks and why
- [`docs/COCKPIT_PLAN.md`](./docs/COCKPIT_PLAN.md) — the original spec, kept for reference
- [`docs/IMPLEMENTATION.md`](./docs/IMPLEMENTATION.md) — the original checklist, kept for reference
- [`AGENTS.md`](./AGENTS.md) — rules for coding agents working in this repo

## Status

Early. The shared types, the daemon's utilities, the commit gate and the app's screens exist. The
app still shows sample data: the daemon does not run yet and no agent is connected. Progress is
tracked in [`PLAN.md`](./PLAN.md#25-progress-tracker).

## Quick start

```sh
bun install
bun run gate          # every commit must pass this
```

_Mac daemon (`cockpitd`) + Expo mobile app are built milestone by milestone; see [`PLAN.md`](./PLAN.md)._
