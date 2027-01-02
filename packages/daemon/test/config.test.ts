import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ConfigError,
  ConfigStore,
  defaultConfig,
  defaultConfigPath,
  expandTilde,
  loadConfig,
  validateConfig,
} from "../src/config.ts";

function withTempDir(fn: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "cockpit-config-"));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function writeConfig(dir: string, value: unknown): string {
  const path = join(dir, "config.json");
  writeFileSync(path, JSON.stringify(value));
  return path;
}

describe("defaultConfig", () => {
  test("matches the documented defaults and returns fresh objects", () => {
    const a = defaultConfig();
    const b = defaultConfig();
    expect(a.bind).toEqual({ port: 4318, hosts: ["127.0.0.1"], names: [] });
    expect(a.pairing).toEqual({ ttlSeconds: 300, requireLocalConfirm: true });
    expect(a.limits).toEqual({ maxAttachedSessions: 8, maxOutputBytes: 65536, ringEvents: 5000 });
    expect(a.agents.pi).toEqual({ binary: "pi", defaultThinking: "high", extraArgs: [] });
    expect(a.agents.claude.adapter).toBe("agent-sdk");
    expect(a).not.toBe(b);
    a.bind.hosts.push("x");
    expect(b.bind.hosts.length).toBe(1);
  });

  test("is reachable from this Mac only and notifies through ntfy", () => {
    const cfg = defaultConfig();
    expect(cfg.bind.hosts).toEqual(["127.0.0.1"]);
    expect(cfg.push).toEqual({
      ...{ provider: "ntfy", server: "https://ntfy.sh", quietHours: null, perAgentMute: [] },
    });
    expect(cfg.security).toEqual({ biometricForDestructive: true, allowPlainHttp: false });
  });
});

describe("expandTilde", () => {
  test("expands ~ and ~/ prefix only", () => {
    expect(expandTilde("~", "/home/u")).toBe("/home/u");
    expect(expandTilde("~/a/b", "/home/u")).toBe("/home/u/a/b");
    expect(expandTilde("/abs/path", "/home/u")).toBe("/abs/path");
    expect(expandTilde("rel/path", "/home/u")).toBe("rel/path");
  });
});

describe("loadConfig", () => {
  test("missing config file returns defaults with expanded paths", () => {
    withTempDir((dir) => {
      const cfg = loadConfig({ configPath: join(dir, "nope.json"), home: "/tmp/fakehome" });
      expect(cfg.bind.port).toBe(4318);
      expect(cfg.repos.roots).toEqual(["/tmp/fakehome/Documents/Code"]);
      expect(cfg.agents.codex.home).toBe("/tmp/fakehome/.codex");
      expect(defaultConfigPath("/tmp/fakehome")).toBe("/tmp/fakehome/.cockpit/config.json");
    });
  });

  test("partial config deep-merges with defaults", () => {
    withTempDir((dir) => {
      const path = writeConfig(dir, {
        bind: { port: 5555 },
        agents: { pi: { defaultThinking: "low" } },
        push: { provider: "ntfy", quietHours: { start: "22:00", end: "07:00" } },
      });
      const cfg = loadConfig({ configPath: path, home: dir });
      expect(cfg.bind.port).toBe(5555);
      expect(cfg.bind.hosts).toEqual(["127.0.0.1"]);
      expect(cfg.agents.pi.binary).toBe("pi");
      expect(cfg.agents.pi.defaultThinking).toBe("low");
      expect(cfg.push.provider).toBe("ntfy");
      expect(cfg.push.quietHours).toEqual({ start: "22:00", end: "07:00" });
      expect(cfg.agents.claude.adapter).toBe("agent-sdk");
    });
  });

  test("a config file can still choose another host, provider and adapter", () => {
    withTempDir((dir) => {
      const path = writeConfig(dir, {
        bind: { hosts: ["127.0.0.1", "::1"] },
        push: { provider: "expo" },
        agents: { claude: { adapter: "stream-json" } },
      });
      const cfg = loadConfig({ configPath: path, home: dir });
      expect(cfg.bind.hosts).toEqual(["127.0.0.1", "::1"]);
      expect(cfg.push.provider).toBe("expo");
      expect(cfg.agents.claude.adapter).toBe("stream-json");
      expect(cfg.agents.claude.binary).toBe("claude");
    });
  });

  test("other names for this Mac can be added without listening anywhere else", () => {
    withTempDir((dir) => {
      const path = writeConfig(dir, { bind: { names: ["my-mac.example.ts.net"] } });
      const cfg = loadConfig({ configPath: path, home: dir });
      expect(cfg.bind).toEqual({
        ...{ port: 4318, hosts: ["127.0.0.1"] },
        names: ["my-mac.example.ts.net"],
      });
    });
  });

  test.each(["https://my-mac.ts.net", "my-mac.ts.net:443", "my-mac.ts.net/", "*", "", 1])(
    "a name must be a plain host name, not %p",
    (name) => {
      withTempDir((dir) => {
        const path = writeConfig(dir, { bind: { names: [name] } });
        expect(() => loadConfig({ configPath: path, home: dir })).toThrow("bind.names");
      });
    },
  );

  test("absolute pinned repos are resolved and kept", () => {
    withTempDir((dir) => {
      const path = writeConfig(dir, {
        repos: { roots: ["~/Code"], pinned: ["/abs/repo", "~/pinned"] },
      });
      const cfg = loadConfig({ configPath: path, home: "/tmp/h" });
      expect(cfg.repos.roots).toEqual(["/tmp/h/Code"]);
      expect(cfg.repos.pinned).toEqual(["/abs/repo", "/tmp/h/pinned"]);
    });
  });

  test("invalid JSON and non-object roots throw ConfigError", () => {
    withTempDir((dir) => {
      const badJson = join(dir, "bad.json");
      writeFileSync(badJson, "{not json");
      expect(() => loadConfig({ configPath: badJson })).toThrow(ConfigError);
      const arr = join(dir, "arr.json");
      writeFileSync(arr, "[]");
      expect(() => loadConfig({ configPath: arr })).toThrow(ConfigError);
      const badSection = writeConfig(dir, { bind: "nope" });
      expect(() => loadConfig({ configPath: badSection })).toThrow(ConfigError);
    });
  });

  test("validateConfig is reachable via loadConfig for bad values", () => {
    withTempDir((dir) => {
      const path = writeConfig(dir, { bind: { port: 0 } });
      expect(() => loadConfig({ configPath: path })).toThrow(ConfigError);
    });
  });
});

describe("validateConfig", () => {
  test("rejects malformed values with ConfigError messages", () => {
    const cases: Array<(cfg: Record<string, unknown>) => void> = [
      (c) => (c.version = 2),
      (c) => (c.bind = null),
      (c) => ((c.bind as Record<string, unknown>).hosts = []),
      (c) => ((c.bind as Record<string, unknown>).hosts = [1]),
      (c) => ((c.bind as Record<string, unknown>).port = 70000),
      (c) => ((c.bind as Record<string, unknown>).port = 1.5),
      (c) => (c.pairing = "x"),
      (c) => ((c.pairing as Record<string, unknown>).ttlSeconds = 0),
      (c) => ((c.pairing as Record<string, unknown>).requireLocalConfirm = "yes"),
      (c) => (c.repos = []),
      (c) => ((c.repos as Record<string, unknown>).roots = "nope"),
      (c) => ((c.repos as Record<string, unknown>).pinned = [1]),
      (c) => (c.agents = null),
      (c) => ((c.agents as Record<string, unknown>).pi = null),
      (c) => (((c.agents as Record<string, unknown>).pi as Record<string, unknown>).binary = ""),
      (c) =>
        (((c.agents as Record<string, unknown>).pi as Record<string, unknown>).extraArgs = "x"),
      (c) =>
        (((c.agents as Record<string, unknown>).pi as Record<string, unknown>).defaultThinking =
          ""),
      (c) => (((c.agents as Record<string, unknown>).codex as Record<string, unknown>).home = 1),
      (c) =>
        (((c.agents as Record<string, unknown>).claude as Record<string, unknown>).adapter = ""),
      (c) => (c.idleDetachMinutes = -1),
      (c) => (c.limits = null),
      (c) => ((c.limits as Record<string, unknown>).maxAttachedSessions = 0),
      (c) => ((c.limits as Record<string, unknown>).maxOutputBytes = 0),
      (c) => ((c.limits as Record<string, unknown>).ringEvents = 0),
      (c) => (c.push = null),
      (c) => ((c.push as Record<string, unknown>).provider = "carrier-pigeon"),
      (c) => ((c.push as Record<string, unknown>).server = "ntfy.sh"),
      (c) => ((c.push as Record<string, unknown>).server = "https://ntfy.sh/topic"),
      (c) => ((c.push as Record<string, unknown>).server = "https://me:pw@ntfy.sh"),
      (c) => ((c.push as Record<string, unknown>).quietHours = "night"),
      (c) => ((c.push as Record<string, unknown>).quietHours = { start: "22:00", end: "" }),
      (c) => ((c.push as Record<string, unknown>).perAgentMute = ["opencode"]),
      (c) => (c.security = null),
      (c) => ((c.security as Record<string, unknown>).allowPlainHttp = "no"),
      (c) => (c.log = null),
      (c) => ((c.log as Record<string, unknown>).level = "trace"),
      (c) => ((c.log as Record<string, unknown>).redact = 1),
    ];
    for (const mutate of cases) {
      const cfg = defaultConfig() as unknown as Record<string, unknown>;
      mutate(cfg);
      expect(() => validateConfig(cfg)).toThrow(ConfigError);
    }
    expect(() => validateConfig("string")).toThrow(ConfigError);
    expect(() => validateConfig(defaultConfig())).not.toThrow();
  });

  test("accepts null quiet hours and valid per-agent mute", () => {
    const cfg = defaultConfig();
    cfg.push.perAgentMute = ["pi", "codex", "claude"];
    cfg.push.quietHours = null;
    cfg.push.server = "http://192.0.2.1:8080/";
    expect(validateConfig(cfg).push.server).toBe("http://192.0.2.1:8080");
    expect(validateConfig(cfg).push.perAgentMute).toEqual(["pi", "codex", "claude"]);
  });
});

describe("ConfigStore", () => {
  test("reload notifies only when the file changes and keeps old config on error", () => {
    withTempDir((dir) => {
      const path = writeConfig(dir, { bind: { port: 5000 } });
      const reloads: number[] = [];
      const store = new ConfigStore({
        configPath: path,
        home: dir,
        onReload: (c) => reloads.push(c.bind.port),
      });
      expect(store.current.bind.port).toBe(5000);
      store.reload();
      expect(reloads).toEqual([]);
      writeConfig(dir, { bind: { port: 6000 } });
      expect(store.reload().bind.port).toBe(6000);
      expect(reloads).toEqual([6000]);
      writeConfig(dir, { bind: { port: -5 } });
      expect(() => store.reload()).toThrow(ConfigError);
      expect(store.current.bind.port).toBe(6000);
    });
  });

  test("configPath defaults to ~/.cockpit/config.json", () => {
    withTempDir((dir) => {
      const cfgDir = join(dir, ".cockpit");
      mkdirSync(cfgDir, { recursive: true });
      writeFileSync(join(cfgDir, "config.json"), JSON.stringify({ idleDetachMinutes: 10 }));
      const cfg = loadConfig({ home: dir });
      expect(cfg.idleDetachMinutes).toBe(10);
    });
  });
});
