// Daemon configuration loader + validator. Spec: docs/COCKPIT_PLAN.md §9.2, with the defaults from
// PLAN.md section 5 (P8 localhost only, P9 ntfy, P10 Agent SDK).
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { AgentKind } from "@cockpit/protocol";

export type LogLevel = "debug" | "info" | "warn" | "error";
export type PushProvider = "expo" | "ntfy" | "telegram";

export interface AgentConfig {
  binary: string;
  extraArgs: string[];
  defaultThinking?: string;
  home?: string;
  adapter?: string;
}

export interface QuietHours {
  start: string;
  end: string;
}

export interface DaemonConfig {
  version: 1;
  /** `names` are other names this Mac is reached by, such as its Tailscale name. */
  bind: { port: number; hosts: string[]; names: string[] };
  pairing: { ttlSeconds: number; requireLocalConfirm: boolean };
  repos: { roots: string[]; pinned: string[] };
  agents: { pi: AgentConfig; codex: AgentConfig; claude: AgentConfig };
  idleDetachMinutes: number;
  limits: { maxAttachedSessions: number; maxOutputBytes: number; ringEvents: number };
  /** `server` is where ntfy runs. Your own needs `upstream-base-url` to reach an iPhone in time. */
  push: {
    provider: PushProvider;
    server: string;
    quietHours: QuietHours | null;
    perAgentMute: AgentKind[];
  };
  security: { biometricForDestructive: boolean; allowPlainHttp: boolean };
  log: { level: LogLevel; redact: boolean };
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export function defaultConfig(): DaemonConfig {
  return {
    version: 1,
    bind: { port: 4318, hosts: ["127.0.0.1"], names: [] },
    pairing: { ttlSeconds: 300, requireLocalConfirm: true },
    repos: { roots: ["~/Documents/Code"], pinned: [] },
    agents: {
      pi: { binary: "pi", defaultThinking: "high", extraArgs: [] },
      codex: { binary: "codex", home: "~/.codex", extraArgs: [] },
      claude: { binary: "claude", extraArgs: [], adapter: "agent-sdk" },
    },
    idleDetachMinutes: 360,
    limits: { maxAttachedSessions: 8, maxOutputBytes: 65536, ringEvents: 5000 },
    push: { provider: "ntfy", server: "https://ntfy.sh", quietHours: null, perAgentMute: [] },
    security: { biometricForDestructive: true, allowPlainHttp: false },
    log: { level: "info", redact: true },
  };
}

export function expandTilde(input: string, home: string = homedir()): string {
  if (input === "~") return home;
  if (input.startsWith("~/")) return join(home, input.slice(2));
  return input;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function mergeSection<T extends object>(base: T, override: unknown, path: string): T {
  if (override === undefined) return { ...base };
  if (!isRecord(override)) throw new ConfigError(`${path} must be an object`);
  return deepMerge(base, override) as T;
}

function deepMerge(base: unknown, override: unknown): unknown {
  if (isRecord(base) && isRecord(override)) {
    const out: Record<string, unknown> = { ...base };
    for (const [key, value] of Object.entries(override)) {
      if (value === undefined) continue;
      out[key] = key in out ? deepMerge(out[key], value) : value;
    }
    return out;
  }
  return override;
}

function requireString(v: unknown, path: string): string {
  if (typeof v !== "string" || v.trim().length === 0) {
    throw new ConfigError(`${path} must be a non-empty string`);
  }
  return v;
}

function requireBoolean(v: unknown, path: string): boolean {
  if (typeof v !== "boolean") throw new ConfigError(`${path} must be a boolean`);
  return v;
}

function requireInt(v: unknown, path: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) {
    throw new ConfigError(`${path} must be an integer between ${min} and ${max}`);
  }
  return v;
}

function requireStringArray(v: unknown, path: string): string[] {
  if (!Array.isArray(v) || v.some((item) => typeof item !== "string")) {
    throw new ConfigError(`${path} must be an array of strings`);
  }
  return v as string[];
}

function validateAgent(raw: unknown, name: AgentKind): AgentConfig {
  const path = `agents.${name}`;
  if (!isRecord(raw)) throw new ConfigError(`${path} must be an object`);
  const cfg: AgentConfig = {
    binary: requireString(raw.binary, `${path}.binary`),
    extraArgs: requireStringArray(raw.extraArgs ?? [], `${path}.extraArgs`),
  };
  if (raw.defaultThinking !== undefined) {
    cfg.defaultThinking = requireString(raw.defaultThinking, `${path}.defaultThinking`);
  }
  if (raw.home !== undefined) cfg.home = requireString(raw.home, `${path}.home`);
  if (raw.adapter !== undefined) cfg.adapter = requireString(raw.adapter, `${path}.adapter`);
  return cfg;
}

export function validateConfig(value: unknown): DaemonConfig {
  if (!isRecord(value)) throw new ConfigError("config must be an object");
  if (value.version !== 1) throw new ConfigError("version must be 1");

  const bindRaw = value.bind;
  if (!isRecord(bindRaw)) throw new ConfigError("bind must be an object");
  const hosts = requireStringArray(bindRaw.hosts, "bind.hosts");
  if (hosts.length === 0) throw new ConfigError("bind.hosts must not be empty");
  const names = requireStringArray(bindRaw.names, "bind.names");
  if (!names.every((name) => /^[a-z0-9.-]+$/i.test(name))) {
    throw new ConfigError("bind.names must be plain host names, such as my-mac.example.ts.net");
  }

  const pairingRaw = value.pairing;
  if (!isRecord(pairingRaw)) throw new ConfigError("pairing must be an object");

  const reposRaw = value.repos;
  if (!isRecord(reposRaw)) throw new ConfigError("repos must be an object");

  const agentsRaw = value.agents;
  if (!isRecord(agentsRaw)) throw new ConfigError("agents must be an object");

  const limitsRaw = value.limits;
  if (!isRecord(limitsRaw)) throw new ConfigError("limits must be an object");

  const pushRaw = value.push;
  if (!isRecord(pushRaw)) throw new ConfigError("push must be an object");
  const provider = pushRaw.provider;
  if (provider !== "expo" && provider !== "ntfy" && provider !== "telegram") {
    throw new ConfigError("push.provider must be expo, ntfy or telegram");
  }
  const server = requireString(pushRaw.server, "push.server").replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s/?#@]+$/i.test(server)) {
    throw new ConfigError("push.server must be an address such as https://ntfy.sh");
  }
  let quietHours: QuietHours | null = null;
  if (pushRaw.quietHours !== null && pushRaw.quietHours !== undefined) {
    if (!isRecord(pushRaw.quietHours))
      throw new ConfigError("push.quietHours must be null or object");
    quietHours = {
      start: requireString(pushRaw.quietHours.start, "push.quietHours.start"),
      end: requireString(pushRaw.quietHours.end, "push.quietHours.end"),
    };
  }
  const perAgentMute = requireStringArray(pushRaw.perAgentMute ?? [], "push.perAgentMute");
  for (const agent of perAgentMute) {
    if (agent !== "pi" && agent !== "codex" && agent !== "claude") {
      throw new ConfigError("push.perAgentMute entries must be pi, codex or claude");
    }
  }

  const securityRaw = value.security;
  if (!isRecord(securityRaw)) throw new ConfigError("security must be an object");

  const logRaw = value.log;
  if (!isRecord(logRaw)) throw new ConfigError("log must be an object");
  const level = logRaw.level;
  if (level !== "debug" && level !== "info" && level !== "warn" && level !== "error") {
    throw new ConfigError("log.level must be debug, info, warn or error");
  }

  return {
    version: 1,
    bind: { port: requireInt(bindRaw.port, "bind.port", 1, 65535), hosts, names },
    pairing: {
      ttlSeconds: requireInt(pairingRaw.ttlSeconds, "pairing.ttlSeconds", 1, 86_400),
      requireLocalConfirm: requireBoolean(
        pairingRaw.requireLocalConfirm,
        "pairing.requireLocalConfirm",
      ),
    },
    repos: {
      roots: requireStringArray(reposRaw.roots ?? [], "repos.roots"),
      pinned: requireStringArray(reposRaw.pinned ?? [], "repos.pinned"),
    },
    agents: {
      pi: validateAgent(agentsRaw.pi, "pi"),
      codex: validateAgent(agentsRaw.codex, "codex"),
      claude: validateAgent(agentsRaw.claude, "claude"),
    },
    idleDetachMinutes: requireInt(value.idleDetachMinutes, "idleDetachMinutes", 0, 1_000_000),
    limits: {
      maxAttachedSessions: requireInt(
        limitsRaw.maxAttachedSessions,
        "limits.maxAttachedSessions",
        1,
        100,
      ),
      maxOutputBytes: requireInt(limitsRaw.maxOutputBytes, "limits.maxOutputBytes", 1, 100_000_000),
      ringEvents: requireInt(limitsRaw.ringEvents, "limits.ringEvents", 1, 1_000_000),
    },
    push: { provider, server, quietHours, perAgentMute: perAgentMute as AgentKind[] },
    security: {
      biometricForDestructive: requireBoolean(
        securityRaw.biometricForDestructive,
        "security.biometricForDestructive",
      ),
      allowPlainHttp: requireBoolean(securityRaw.allowPlainHttp, "security.allowPlainHttp"),
    },
    log: {
      level,
      redact: requireBoolean(logRaw.redact, "log.redact"),
    },
  };
}

export interface LoadConfigOptions {
  configPath?: string;
  home?: string;
}

export function defaultConfigPath(home: string = homedir()): string {
  return join(home, ".cockpit", "config.json");
}

export function loadConfig(options: LoadConfigOptions = {}): DaemonConfig {
  const home = options.home ?? homedir();
  const configPath = options.configPath ?? defaultConfigPath(home);
  const defaults = defaultConfig();
  let merged: DaemonConfig = defaults;
  if (existsSync(configPath)) {
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(configPath, "utf8"));
    } catch (err) {
      throw new ConfigError(
        `failed to parse ${configPath}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    if (!isRecord(raw)) throw new ConfigError("config root must be a JSON object");
    const sections = [
      "bind",
      "pairing",
      "repos",
      "agents",
      "limits",
      "push",
      "security",
      "log",
    ] as const;
    const candidate: Record<string, unknown> = { ...defaults };
    candidate.version = raw.version ?? defaults.version;
    candidate.idleDetachMinutes = raw.idleDetachMinutes ?? defaults.idleDetachMinutes;
    for (const section of sections) {
      candidate[section] = mergeSection(
        defaults[section] as unknown as object,
        raw[section],
        section,
      );
    }
    if (isRecord(raw.agents)) {
      for (const name of ["pi", "codex", "claude"] as const) {
        if (raw.agents[name] !== undefined) {
          candidate.agents = {
            ...(candidate.agents as Record<string, unknown>),
            [name]: deepMerge(defaults.agents[name], raw.agents[name]),
          };
        }
      }
    }
    merged = validateConfig(candidate);
  }
  const withPaths: DaemonConfig = {
    ...merged,
    repos: {
      roots: merged.repos.roots.map((r) => expandTilde(r, home)).map((r) => resolve(r)),
      pinned: merged.repos.pinned.map((r) => expandTilde(r, home)).map((r) => resolve(r)),
    },
    agents: {
      pi: { ...merged.agents.pi },
      codex: {
        ...merged.agents.codex,
        ...(merged.agents.codex.home
          ? { home: resolve(expandTilde(merged.agents.codex.home, home)) }
          : {}),
      },
      claude: { ...merged.agents.claude },
    },
  };
  return withPaths;
}

export interface ConfigStoreOptions extends LoadConfigOptions {
  onReload?: (config: DaemonConfig) => void;
}

export class ConfigStore {
  private config: DaemonConfig;
  private readonly options: ConfigStoreOptions;

  constructor(options: ConfigStoreOptions = {}) {
    this.options = options;
    this.config = loadConfig(options);
  }

  get current(): DaemonConfig {
    return this.config;
  }

  reload(): DaemonConfig {
    const next = loadConfig(this.options);
    const changed = JSON.stringify(next) !== JSON.stringify(this.config);
    this.config = next;
    if (changed) this.options.onReload?.(next);
    return next;
  }
}
