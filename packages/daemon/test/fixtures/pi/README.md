# pi RPC fixtures

Captured from **pi 1.2.0** (`/opt/homebrew/bin/pi`) on the target Mac (macOS arm64) with:

```sh
bun run packages/daemon/scripts/capture-pi.ts --out packages/daemon/test/fixtures/pi/basic.jsonl
bun run scrub:fixtures
```

## Files

- `basic.jsonl` — verbatim stdout lines for five read-only RPC commands, driven in this order:
  `get_state`, `get_available_models`, `get_available_thinking_levels`, `get_commands`,
  `get_session_stats`. Started with `--mode rpc --no-session --offline`.

## Rules

- Fixtures are append-only and scrubbed of secrets and user paths (`<HOME>`, `<TOKEN>`,
  `<EMAIL>` placeholders) by `scripts/scrub-fixtures.ts`. `bun run scrub:check` must stay clean.
- Re-capture with the commands above and commit as a `Test (Pi)` change with the pi version noted.
