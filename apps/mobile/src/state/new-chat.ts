// What a new chat can be made of, and what is picked at first. Spec: PLAN.md M4-02.
import type { Folder, ModelChoice, Session, SetModelRequest } from "@cockpit/protocol";

export interface Choices {
  state: "loading" | "ready" | "failed";
  problem?: string;
  folders: Folder[];
  models: ModelChoice[];
}

const newestFirst = (sessions: Session[]): Session[] =>
  [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);

/** The folders of recent chats come first, and then all others by name. */
export function sortFolders(folders: Folder[], sessions: Session[]): Folder[] {
  const recent = new Set(newestFirst(sessions).map(({ cwd }) => cwd));
  const known = new Map(folders.map((folder) => [folder.path, folder]));
  const first = [...recent].flatMap((path) => known.get(path) ?? []);
  return [...first, ...folders.filter(({ path }) => !recent.has(path))];
}

/** The one of the last chat in this folder, or else anywhere. If there is none, the person has to
 * pick, because most models cost money. */
export function lastModel(
  models: ModelChoice[],
  sessions: Session[],
  folder?: string,
): ModelChoice | undefined {
  const known = new Map(models.map((model) => [model.id, model]));
  const chats = newestFirst(sessions);
  return [...chats.filter(({ cwd }) => cwd === folder), ...chats].flatMap(
    ({ model = "" }) => known.get(model) ?? [],
  )[0];
}

/** What this model was last told. Nothing if it can't do that (any more), and then the Mac picks. */
export function lastLevel({ id, levels }: ModelChoice, sessions: Session[]): string | undefined {
  const used = newestFirst(sessions).find(({ model }) => model === id)?.thinking;
  return levels.find((level) => level === used);
}

/** Free ones first. The rest stays in pi's order, which is by provider. */
export const sortModels = (models: ModelChoice[]): ModelChoice[] =>
  [...models].sort((a, b) => Number(b.isFree) - Number(a.isFree));

/** Every word has to be there, in any order. */
export function matches(text: string, query: string): boolean {
  const all = text.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => all.includes(word));
}

export function priceText({ isFree, price }: Pick<ModelChoice, "isFree" | "price">): string {
  if (isFree) return "Free";
  if (!price) return "Price not known";
  return `$${price.input} in, $${price.output} out per million tokens`;
}

/** A chat with the model and effort that were picked for it, before the agent has answered. */
export function asPicked(
  session: Session,
  { model, thinking = session.thinking }: SetModelRequest = {},
  models: ModelChoice[] = [],
): Session {
  if (!model) return { ...session, thinking };
  const { name = model, levels = [] } = models.find(({ id }) => id === model) ?? {};
  const level = thinking && levels.includes(thinking) ? thinking : undefined;
  return { ...session, model, modelDisplay: name, thinking: level };
}
