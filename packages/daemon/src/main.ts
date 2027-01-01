export const DAEMON_NAME = "cockpitd";
export const DAEMON_VERSION = "0.1.0";

export function banner(): string {
  return `${DAEMON_NAME} ${DAEMON_VERSION}`;
}

export function main(): void {
  console.log(banner());
}

if (import.meta.main) {
  main();
}
