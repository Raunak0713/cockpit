import type { Schedule } from "../../src/hub.ts";

/** Timers that only run when a test moves the time forward. */
export function fakeClock() {
  let now = 0;
  let timers: Array<{ at: number; work: () => void }> = [];
  const schedule: Schedule = (work, ms) => {
    const timer = { at: now + ms, work };
    timers.push(timer);
    return () => {
      timers = timers.filter((t) => t !== timer);
    };
  };
  return {
    schedule,
    now: () => now,
    advance: (ms: number) => {
      const end = now + ms;
      for (;;) {
        const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        now = next.at;
        timers = timers.filter((t) => t !== next);
        next.work();
      }
      now = end;
    },
    waiting: () => timers.length,
    /** As after a crash: nothing that was planned happens. */
    drop: () => {
      timers = [];
    },
  };
}
