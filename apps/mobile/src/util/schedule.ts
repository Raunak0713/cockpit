/** Runs the work once, after this long. Returns a function that calls it off. */
export type Schedule = (work: () => void, ms: number) => () => void;

export const withTimer: Schedule = (work, ms) => {
  const timer = setTimeout(work, ms);
  return () => clearTimeout(timer);
};
