export interface MutationTarget {
  name: string;
  file: string;
  /** One test file, or several when a module's tests are split. */
  test: string | string[];
  threshold: number;
}

export interface MutationConfig {
  overallThreshold: number;
  targets: MutationTarget[];
}

const config: MutationConfig = {
  overallThreshold: 85,
  targets: [
    {
      name: "protocol/ids",
      file: "packages/protocol/src/ids.ts",
      test: "packages/protocol/test/ids.test.ts",
      threshold: 80,
    },
    {
      name: "protocol/guards",
      file: "packages/protocol/src/guards.ts",
      test: ["packages/protocol/test/guards.test.ts", "packages/protocol/test/fields.test.ts"],
      threshold: 80,
    },
    {
      name: "protocol/api",
      file: "packages/protocol/src/api.ts",
      test: "packages/protocol/test/api.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/util-jsonl",
      file: "packages/daemon/src/util/jsonl.ts",
      test: "packages/daemon/test/util/jsonl.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/util-ring",
      file: "packages/daemon/src/util/ring.ts",
      test: "packages/daemon/test/util/ring.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/util-redact",
      file: "packages/daemon/src/util/redact.ts",
      test: [
        "packages/daemon/test/util/redact.test.ts",
        "packages/daemon/test/util/redact-cockpit.test.ts",
      ],
      threshold: 80,
    },
    {
      name: "daemon/util-risk",
      file: "packages/daemon/src/util/risk.ts",
      test: [
        "packages/daemon/test/util/risk.test.ts",
        "packages/daemon/test/util/risk-commands.test.ts",
      ],
      threshold: 80,
    },
    {
      name: "daemon/util-command-rules",
      file: "packages/daemon/src/util/command-rules.ts",
      test: "packages/daemon/test/util/risk-commands.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/util-shell",
      file: "packages/daemon/src/util/shell.ts",
      test: "packages/daemon/test/util/shell.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/util-log",
      file: "packages/daemon/src/util/log.ts",
      test: "packages/daemon/test/util/log.test.ts",
      threshold: 80,
    },
    {
      name: "protocol/patch",
      file: "packages/protocol/src/patch.ts",
      test: "packages/protocol/test/patch.test.ts",
      threshold: 80,
    },
    {
      name: "protocol/pair-link",
      file: "packages/protocol/src/pair-link.ts",
      test: "packages/protocol/test/pair-link.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/store",
      file: "packages/daemon/src/store.ts",
      test: "packages/daemon/test/store.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/migrations",
      file: "packages/daemon/src/migrations.ts",
      test: ["packages/daemon/test/migrations.test.ts", "packages/daemon/test/store.test.ts"],
      threshold: 80,
    },
    {
      name: "daemon/hub",
      file: "packages/daemon/src/hub.ts",
      test: "packages/daemon/test/hub.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/approvals",
      file: "packages/daemon/src/approvals.ts",
      test: "packages/daemon/test/approvals.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/util-look-only",
      file: "packages/daemon/src/util/look-only.ts",
      test: "packages/daemon/test/util/look-only.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/util-safe-edit",
      file: "packages/daemon/src/util/safe-edit.ts",
      test: "packages/daemon/test/util/safe-edit.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/sessions",
      file: "packages/daemon/src/sessions.ts",
      test: "packages/daemon/test/sessions.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/auth",
      file: "packages/daemon/src/auth.ts",
      test: ["packages/daemon/test/auth.test.ts", "packages/daemon/test/local-login.test.ts"],
      threshold: 80,
    },
    {
      name: "daemon/pairing",
      file: "packages/daemon/src/pairing.ts",
      test: "packages/daemon/test/pairing.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/body",
      file: "packages/daemon/src/body.ts",
      test: "packages/daemon/test/body.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/requests",
      file: "packages/daemon/src/requests.ts",
      test: "packages/daemon/test/requests.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/server",
      file: "packages/daemon/src/server.ts",
      test: [
        "packages/daemon/test/server.test.ts",
        "packages/daemon/test/ws.test.ts",
        "packages/daemon/test/pair-routes.test.ts",
        "packages/daemon/test/device-routes.test.ts",
      ],
      threshold: 80,
    },
    {
      name: "daemon/ws",
      file: "packages/daemon/src/ws.ts",
      test: "packages/daemon/test/ws.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/notify",
      file: "packages/daemon/src/notify.ts",
      test: "packages/daemon/test/notify.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/push",
      file: "packages/daemon/src/push.ts",
      test: "packages/daemon/test/push.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/lock",
      file: "packages/daemon/src/lock.ts",
      test: "packages/daemon/test/lock.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/children",
      file: "packages/daemon/src/children.ts",
      test: "packages/daemon/test/children.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/pi-ask",
      file: "packages/daemon/src/adapters/pi-ask.ts",
      test: "packages/daemon/test/pi-ask.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/pi-map",
      file: "packages/daemon/src/adapters/pi-map.ts",
      test: "packages/daemon/test/pi-map.test.ts",
      threshold: 80,
    },
    {
      name: "daemon/util-diff",
      file: "packages/daemon/src/util/diff.ts",
      test: "packages/daemon/test/util/diff.test.ts",
      threshold: 80,
    },
    {
      name: "app/net-pair",
      file: "apps/mobile/src/net/pair.ts",
      test: "apps/mobile/src/net/pair.test.ts",
      threshold: 80,
    },
    {
      name: "app/net-pair-steps",
      file: "apps/mobile/src/net/pair-steps.ts",
      test: "apps/mobile/src/net/pair-steps.test.ts",
      threshold: 80,
    },
    {
      name: "app/net-login",
      file: "apps/mobile/src/net/login.ts",
      test: "apps/mobile/src/net/login.test.ts",
      threshold: 80,
    },
    {
      name: "app/net-api",
      file: "apps/mobile/src/net/api.ts",
      test: "apps/mobile/src/net/api.test.ts",
      threshold: 80,
    },
    {
      name: "app/net-socket",
      file: "apps/mobile/src/net/socket.ts",
      test: "apps/mobile/src/net/socket.test.ts",
      threshold: 80,
    },
    {
      name: "app/net-sync",
      file: "apps/mobile/src/net/sync.ts",
      test: ["apps/mobile/src/net/sync.test.ts", "packages/daemon/test/app-sync.test.ts"],
      threshold: 80,
    },
    {
      name: "app/state-outbox",
      file: "apps/mobile/src/state/outbox.ts",
      test: ["apps/mobile/src/state/outbox.test.ts"],
      threshold: 80,
    },
    {
      name: "app/util-diff",
      file: "apps/mobile/src/util/diff.ts",
      test: ["apps/mobile/src/util/diff.test.ts"],
      threshold: 80,
    },
    {
      name: "app/state-person",
      file: "apps/mobile/src/state/person.ts",
      test: ["apps/mobile/src/state/person.test.ts"],
      threshold: 80,
    },
    {
      name: "app/state-answer-form",
      file: "apps/mobile/src/state/answer-form.ts",
      test: ["apps/mobile/src/state/answer-form.test.ts"],
      threshold: 80,
    },
    {
      name: "app/state-live",
      file: "apps/mobile/src/state/live.ts",
      test: ["apps/mobile/src/state/live.test.ts"],
      threshold: 80,
    },
    {
      name: "app/state-reducer",
      file: "apps/mobile/src/state/reducer.ts",
      test: [
        "apps/mobile/src/state/reducer.test.ts",
        "apps/mobile/src/state/reducer-approvals.test.ts",
      ],
      threshold: 80,
    },
  ],
};

export default config;
