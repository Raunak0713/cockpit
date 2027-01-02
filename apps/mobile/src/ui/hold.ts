export interface HoldTimers {
  set: (run: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

const realTimers: HoldTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Decides whether a press was held long enough. It keeps its own clock, so a slow or reduced
 * animation can never change what counts as a yes.
 */
export function createHold(
  ms: number,
  on: { confirm: () => void; tooShort: () => void },
  timers: HoldTimers = realTimers,
) {
  let handle: unknown;
  let holding = false;
  const drop = () => {
    timers.clear(handle);
    holding = false;
  };
  return {
    press() {
      if (holding) drop();
      holding = true;
      handle = timers.set(() => {
        holding = false;
        on.confirm();
      }, ms);
    },
    release() {
      if (!holding) return;
      drop();
      on.tooShort();
    },
    /** The button went away. Nothing may fire after this. */
    cancel: drop,
  };
}
