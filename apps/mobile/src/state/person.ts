/** What the phone answers after it asked for a face, a finger or the passcode. */
export type PersonResult = { success: true } | { success: false; error: string };

export type AskPerson = (question: string) => Promise<PersonResult>;

const NO_LOCK = ["passcode_not_set", "not_enrolled", "not_available"];

/** Makes sure that the owner of the phone holds it. Returns null, or why the answer must not be sent. */
export async function checkPerson(ask: AskPerson, title: string): Promise<string | null> {
  const result = await ask(`Allow "${title}"?`).catch(() => null);
  if (result?.success === true) return null;
  if (result && NO_LOCK.includes(result.error)) {
    return "Set a passcode on this phone first. Risky requests need it.";
  }
  return "Nothing was allowed, because you didn't confirm that it's you.";
}
