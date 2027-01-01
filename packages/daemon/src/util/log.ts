// Structured log: one JSON object per line. Everything is redacted on the way in. Spec: PLAN.md M1-01.
import type { LogLevel } from "../config.ts";
import { redactText, redactValue } from "./redact.ts";

export interface LogEntry {
  time: string;
  level: LogLevel;
  message: string;
  context?: Record<string, unknown>;
}

type Write = (message: string, context?: Record<string, unknown>) => void;

export interface Logger {
  debug: Write;
  info: Write;
  warn: Write;
  error: Write;
  /** A logger that adds this context to every line. */
  child: (context: Record<string, unknown>) => Logger;
  /** The latest warnings and errors, oldest first, for diagnostics. */
  recent: () => LogEntry[];
}

export interface LoggerOptions {
  level?: LogLevel;
  /** Receives one finished line, with its line feed. */
  write?: (line: string) => void;
  now?: () => number;
}

export const RECENT_LIMIT = 50;

const LEVELS: readonly LogLevel[] = ["debug", "info", "warn", "error"];
const rank = (level: LogLevel): number => LEVELS.indexOf(level);

/** An Error has no enumerable fields, so it would be logged as `{}`. */
function readable(value: unknown): unknown {
  return value instanceof Error ? { name: value.name, message: value.message } : value;
}

function clean(context: Record<string, unknown>): Record<string, unknown> {
  const plain = Object.entries(context).map(([key, value]) => [key, readable(value)]);
  return redactValue(Object.fromEntries(plain)) as Record<string, unknown>;
}

export function createLogger(options: LoggerOptions = {}): Logger {
  const minimum = rank(options.level ?? "info");
  const write = options.write ?? ((line) => void process.stderr.write(line));
  const now = options.now ?? Date.now;
  const recent: LogEntry[] = [];

  const log = (level: LogLevel, message: string, context: Record<string, unknown>): void => {
    const entry: LogEntry = {
      time: new Date(now()).toISOString(),
      level,
      message: redactText(message),
    };
    if (Object.keys(context).length > 0) entry.context = clean(context);
    let line: string;
    try {
      line = JSON.stringify(entry);
    } catch {
      // A BigInt, for example. Logging must never stop the work it describes.
      entry.context = { dropped: "the context could not be written as JSON" };
      line = JSON.stringify(entry);
    }
    if (rank(level) >= rank("warn")) {
      recent.push(entry);
      if (recent.length > RECENT_LIMIT) recent.shift();
    }
    if (rank(level) >= minimum) write(`${line}\n`);
  };

  const build = (base: Record<string, unknown>): Logger => {
    const at =
      (level: LogLevel): Write =>
      (message, context = {}) =>
        log(level, message, { ...base, ...context });
    return {
      debug: at("debug"),
      info: at("info"),
      warn: at("warn"),
      error: at("error"),
      child: (context) => build({ ...base, ...context }),
      recent: () => [...recent],
    };
  };
  return build({});
}
