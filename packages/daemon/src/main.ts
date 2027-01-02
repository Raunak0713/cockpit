import { runDaemon } from "./daemon.ts";
import { banner } from "./version.ts";

export * from "./version.ts";

export async function main(args: string[], env = process.env): Promise<void> {
  if (args[0] === "version") {
    console.log(banner());
    return;
  }
  try {
    await runDaemon(env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (import.meta.main) await main(process.argv.slice(2));
