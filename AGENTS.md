# Cockpit — rules for coding agents

The current plan is [`PLAN.md`](./PLAN.md). Work on one task at a time and tick it in section 25.

## Testing Covenant (owner directive; non-negotiable)

1. NEVER commit if even one test fails, or unless `bun run gate` passes. The pre-commit hook runs it. `--no-verify` is forbidden.
2. NEVER remove, skip or weaken a test to get a pass.
   - You may update an existing test when the requirement it checks has changed, or the test is wrong.
     Say which tests changed and why when you report the work.
   - All new code comes with tests that cover it. More tests are always welcome.
3. Bug fixes: add a failing regression test first (named `regression: <bug>`), then fix.
4. Write tests first (TDD red → green → refactor); adapters are fixture-first.
5. Forbidden in test files: `.skip`/`.only`/todo, `expect(true)`, empty catch, `@ts-ignore`, `as any`,
   biome-ignore, sleeps/retries to hide flakiness, mocking the unit under test.
6. Coverage floors: repo 85% lines; adapter mappings ≥ 95%; reducers ≥ 90%; theme 100%.
   Branch coverage is not checked, because Bun's report has no branch data. Mutation testing (rule 7)
   covers that gap on critical modules.
7. Mutation kill-rate ≥ 80% on critical modules (see `docs/COCKPIT_PLAN.md` Section 14.14).
8. Any new test is welcome. More coverage, more fixtures, more property tests = better.
9. When the gate fails, read the failing test and fix the CODE, not the test.
10. Full policy: `docs/COCKPIT_PLAN.md` (Sections 0, 13.0, 14; Appendices O, P).

## Commit format

```
<Type> (<Scope>) : <Imperative summary>
```

One title line only. No description, no trailers, no credit to an AI tool.

Example: `Feat (App) : Add pairing screen`

Types: `Feat`, `Fix`, `Test`, `Refactor`, `Docs`, `Chore`, `Build`, `CI`.
Scopes: `Repo`, `Gate`, `Scripts`, `Protocol`, `Daemon`, `Pi`, `Codex`, `Claude`, `App`, `Design`, `Plan`.
