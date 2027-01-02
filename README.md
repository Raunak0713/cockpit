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

Early. The Mac daemon runs, with a fake agent for trying it out. The app still shows sample data: it
is not connected to the daemon yet, and neither is a real agent. Progress is tracked in
[`PLAN.md`](./PLAN.md#25-progress-tracker).

## Quick start

```sh
bun install
bun run gate          # every commit must pass this
bun run e2e           # tries the whole daemon, start to finish
```

Try the daemon with the fake agent, which only writes to one small file:

```sh
mkdir -p /tmp/demo
COCKPIT_FAKE_AGENT=1 bun run daemon

# in a second terminal
bun run cockpitd new pi /tmp/demo "run the tests"
bun run cockpitd tail          # shows a question, and how to answer it
bun run cockpitd stop
```

_Mac daemon (`cockpitd`) + Expo mobile app are built milestone by milestone; see [`PLAN.md`](./PLAN.md)._
