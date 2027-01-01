# Cockpit — rules for coding agents

## Testing Covenant (owner directive; non-negotiable)

1. NEVER commit unless `bun run gate` passes. The pre-commit hook runs it. `--no-verify` is forbidden.
2. NEVER change, skip, delete, relax, or re-snapshot an existing test to make it pass.
   - You may add tests freely (encouraged).
   - If a committed test is genuinely wrong: separate `test:` commit, with evidence, plus replacement test.
3. Bug fixes: add a failing regression test first (`regression: <bug>`), then fix.
4. Write tests first (TDD red → green → refactor); adapters are fixture-first.
5. Forbidden in test files: `.skip`/`.only`/todo, `expect(true)`, empty catch, `@ts-ignore`, `as any`,
   biome-ignore, sleeps/retries to hide flakiness, mocking the unit under test.
6. Coverage floors: repo 85% lines / 80% branches; adapters ≥ 95%; reducers ≥ 90%; theme 100%.
7. Mutation kill-rate ≥ 80% on critical modules (see `docs/COCKPIT_PLAN.md` Section 14.14).
8. Any new test is welcome. More coverage, more fixtures, more property tests = better.
9. When the gate fails, read the failing test and fix the CODE, not the test.
10. Full policy: `docs/COCKPIT_PLAN.md` (Sections 0, 13.0, 14; Appendices O, P).

## Commit format

```
<type>(<scope>): <imperative summary>

<optional body — why>

Tests: +<n> (<suites touched>)
Gate: green
```

Types: `feat`, `fix`, `test`, `refactor`, `docs`, `chore`, `build`, `ci`.
Scopes: `repo`, `gate`, `protocol`, `daemon`, `pi`, `codex`, `claude`, `app`, `design`, `docs`.
