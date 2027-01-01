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

- The other ten are whole conversations, recorded with **pi 1.2.0** and a free DeepSeek model. Each line
  is `{"t": <ms since pi started>, "dir": "in" | "out", "msg": <the record>}`, where `in` is what we
  sent to pi.

| File | Contents |
|---|---|
| `text.jsonl` | A plain answer, plus the state and usage |
| `thinking.jsonl` | A model that shows its thinking |
| `tools.jsonl` | Read, edit, write and bash, including a command that fails |
| `approve.jsonl`, `deny.jsonl` | The approval gate asking, with each answer |
| `steer.jsonl` | A message sent during a run, and one queued for after it |
| `stop.jsonl` | Stop during an approval, then stop during an answer |
| `error.jsonl` | An unknown model, then a refused key |
| `compact.jsonl` | A manual compaction |
| `entries.jsonl` | `get_entries` with no `since`, a known one and an unknown one |

## Record the conversations again

```sh
bun run packages/daemon/scripts/record-pi.ts --model <provider/id>
```

Add `--only text,stop` to record just some. The script uses a throwaway folder and leaves out your
own extensions, skills and project rules. It writes to `.gate/pi-recordings`, which git ignores. Read
every file there, then copy it here. Words in `.gate/private-patterns.txt` are removed too, so add
your provider's name if its error messages mention it.

## Rules

- Fixtures are append-only and scrubbed of secrets and user paths (`<HOME>`, `<TOKEN>`,
  `<EMAIL>` placeholders) by `scripts/scrub-fixtures.ts`. `bun run scrub:check` must stay clean.
- Re-capture with the commands above and commit as a `Test (Pi)` change with the pi version noted.
