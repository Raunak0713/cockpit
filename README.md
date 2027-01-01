# Cockpit

**Unified phone control for pi, Codex & Claude.**

Cockpit turns an always-on MacBook into a private agent server and gives you a calm, native-feeling
phone app that shows every pi, Codex and Claude session as one inbox — stream work as structured
cards, approve commands with one thumb, steer runs mid-flight, and get a push the moment an agent
needs you. Local-first, private overlay only, exactly three agents.

## Docs

- [`docs/COCKPIT_PLAN.md`](./docs/COCKPIT_PLAN.md) — product spec, design system, protocol
  reference, verification report and testing covenant
- [`docs/IMPLEMENTATION.md`](./docs/IMPLEMENTATION.md) — step-by-step build plan
  (pi → Codex → Claude)
- [`AGENTS.md`](./AGENTS.md) — rules for coding agents working in this repo

## Status

Phase 0 — repo, commit gate, protocol package and pi protocol capture.

## Quick start

```sh
bun install
bun run gate          # every commit must pass this
```

_Mac daemon (`cockpitd`) + Expo mobile app are built phase by phase; see the implementation plan._
