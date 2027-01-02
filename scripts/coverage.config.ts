// Coverage floors from docs/COCKPIT_PLAN.md Section 14.10.
// Daemon module names follow PLAN.md Section 6.3.
// `branches: null` means "no branch floor configured". The other branch floors only apply when the
// report has branch data. Bun's lcov output has none today, so mutation testing covers this instead.
export type SfMatcher = (sf: string) => boolean;

export interface ThresholdRow {
  name: string;
  /** The row applies once any of these paths exist in the repo. */
  existsPaths: string[];
  match: SfMatcher;
  lines: number;
  branches: number | null;
  functions: number;
}

const under =
  (prefix: string): SfMatcher =>
  (sf) =>
    sf.startsWith(prefix);

const exact =
  (files: string[]): SfMatcher =>
  (sf) =>
    files.some((f) => sf === f || sf.endsWith(`/${f}`));

const DAEMON_CORE_FILES = [
  "packages/daemon/src/hub.ts",
  "packages/daemon/src/store.ts",
  "packages/daemon/src/approvals.ts",
  "packages/daemon/src/sessions.ts",
  "packages/daemon/src/auth.ts",
  "packages/daemon/src/body.ts",
  "packages/daemon/src/requests.ts",
  "packages/daemon/src/ws.ts",
  "packages/daemon/src/lock.ts",
  "packages/daemon/src/children.ts",
  "packages/daemon/src/daemon.ts",
  "packages/daemon/src/cli.ts",
  "packages/daemon/src/pairing.ts",
  "packages/daemon/src/pair-cli.ts",
  "packages/daemon/src/notify.ts",
];

export const THRESHOLDS: ThresholdRow[] = [
  {
    name: "protocol/src",
    existsPaths: ["packages/protocol/src"],
    match: under("packages/protocol/src/"),
    lines: 95,
    branches: 90,
    functions: 95,
  },
  {
    // The fake agent needs no mapper, so the folder alone says nothing. A new agent's mapper goes here.
    name: "daemon/adapters/*-map.ts",
    existsPaths: [
      "packages/daemon/src/adapters/pi-map.ts",
      "packages/daemon/src/adapters/codex-map.ts",
      "packages/daemon/src/adapters/claude-map.ts",
    ],
    match: (sf) => /packages\/daemon\/src\/adapters\/[^/]+-map\.ts$/.test(sf),
    lines: 95,
    branches: 90,
    functions: 95,
  },
  {
    name: "daemon/adapters IO",
    existsPaths: ["packages/daemon/src/adapters"],
    match: (sf) =>
      /packages\/daemon\/src\/adapters\/[^/]+\.ts$/.test(sf) &&
      !/packages\/daemon\/src\/adapters\/[^/]+-map\.ts$/.test(sf),
    lines: 80,
    branches: 70,
    functions: 80,
  },
  {
    name: "daemon/core",
    existsPaths: [...DAEMON_CORE_FILES, "packages/daemon/src/util"],
    match: (sf) => exact(DAEMON_CORE_FILES)(sf) || sf.startsWith("packages/daemon/src/util/"),
    lines: 90,
    branches: 85,
    functions: 90,
  },
  {
    name: "daemon/server.ts",
    existsPaths: ["packages/daemon/src/server.ts"],
    match: exact(["packages/daemon/src/server.ts"]),
    lines: 85,
    branches: 80,
    functions: 85,
  },
  {
    name: "daemon/main.ts",
    existsPaths: ["packages/daemon/src/main.ts"],
    match: exact(["packages/daemon/src/main.ts"]),
    lines: 60,
    branches: null,
    functions: 60,
  },
  {
    name: "app/state",
    existsPaths: ["apps/mobile/src/state"],
    match: under("apps/mobile/src/state/"),
    lines: 90,
    branches: 85,
    functions: 90,
  },
  {
    name: "app/net",
    existsPaths: ["apps/mobile/src/net"],
    match: under("apps/mobile/src/net/"),
    lines: 90,
    branches: 85,
    functions: 90,
  },
  {
    name: "app/util",
    existsPaths: ["apps/mobile/src/util"],
    match: under("apps/mobile/src/util/"),
    lines: 95,
    branches: 90,
    functions: 95,
  },
  {
    // Not active yet. The components live in apps/mobile/src/ui and have no tests. Point this row
    // there in M2-09, when component tests exist.
    name: "app/components",
    existsPaths: ["apps/mobile/src/components"],
    match: under("apps/mobile/src/components/"),
    lines: 75,
    branches: 70,
    functions: 75,
  },
  {
    name: "app/theme",
    existsPaths: ["apps/mobile/src/theme"],
    match: under("apps/mobile/src/theme/"),
    lines: 100,
    branches: 100,
    functions: 100,
  },
];

export const WHOLE_REPO_FLOOR = { lines: 85, branches: 80, functions: 85 };

/** Product code only — scripts/tooling are not part of the repo coverage floor. */
export function isProductSource(sf: string): boolean {
  return sf.startsWith("packages/") || sf.startsWith("apps/");
}
