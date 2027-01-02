import type { Live } from "./live.ts";

/** The part of React Native's AppState that we use. */
interface AppStates {
  addEventListener: (type: "change", listener: (state: string) => void) => { remove: () => void };
}

/** Connects, and lets go of the Mac while the app is in the back. Returns how to stop that. */
export function followApp(live: Pick<Live, "start" | "setInFront">, app: AppStates): () => void {
  void live.start();
  // `inactive` is only a glance at something else, such as the Control Centre.
  const heard = app.addEventListener("change", (state) => live.setInFront(state !== "background"));
  return () => heard.remove();
}
