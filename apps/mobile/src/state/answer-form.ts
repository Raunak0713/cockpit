import type { Approval, ResolveApprovalInput } from "@cockpit/protocol";

/** One thing to pick or to type. */
export interface Field {
  id: string;
  header?: string;
  /** Missing when the title of the request already asks it. */
  question?: string;
  options: Array<{ label: string; description?: string }>;
  canPickSeveral: boolean;
  canWrite: boolean;
  isLong: boolean;
  isSecret: boolean;
  mayBeEmpty: boolean;
  placeholder?: string;
  prefill: string;
}

/** What was picked and typed for one field. */
export interface Given {
  picked: string[];
  text: string;
}

/** By the ID of the field. */
export type Form = Record<string, Given>;

const PLAIN: Omit<Field, "id"> = {
  ...{ options: [], canPickSeveral: false, canWrite: false, isLong: false },
  ...{ isSecret: false, mayBeEmpty: false, prefill: "" },
};
const ONLY = "value";

/** What has to be filled in to say yes. Empty for a request that a plain yes answers. */
export function fieldsOf(approval: Approval): Field[] {
  const { kind, options = [], placeholder, prefill = "", questions = [] } = approval;
  switch (kind) {
    case "select":
      return [{ ...PLAIN, id: ONLY, options: options.map((label) => ({ label })) }];
    case "input":
      return [{ ...PLAIN, id: ONLY, canWrite: true, placeholder, prefill }];
    case "editor": {
      const long = { canWrite: true, isLong: true, mayBeEmpty: true };
      return [{ ...PLAIN, ...long, id: ONLY, placeholder, prefill }];
    }
    case "question":
      return questions.map(({ id, header, question, ...rest }) => ({
        ...{ ...PLAIN, id, header, question, options: rest.options ?? [] },
        canPickSeveral: rest.multiSelect === true,
        canWrite: !rest.options || rest.allowOther === true,
        isSecret: rest.isSecret === true,
      }));
    default:
      return [];
  }
}

export function givenFor(field: Field, form: Form): Given {
  return form[field.id] ?? { picked: [], text: field.prefill };
}

/** Where only one answer fits, picking one puts away the other, and what was typed. */
export function pick(field: Field, form: Form, label: string): Form {
  const { picked, text } = givenFor(field, form);
  if (!field.canPickSeveral) return { ...form, [field.id]: { picked: [label], text: "" } };
  const others = picked.filter((each) => each !== label);
  const isNew = others.length === picked.length;
  return { ...form, [field.id]: { picked: isNew ? [...picked, label] : others, text } };
}

export function write(field: Field, form: Form, text: string): Form {
  const { picked } = givenFor(field, form);
  const keep = field.canPickSeveral || text.trim() === "";
  return { ...form, [field.id]: { picked: keep ? picked : [], text } };
}

/** The whole answer, or null while something is still missing. */
export function answerFrom(approval: Approval, form: Form): ResolveApprovalInput | null {
  const decision = "allow_once";
  const fields = fieldsOf(approval);
  if (approval.kind === "question") {
    const answers = fields.map((field): [string, string[]] => {
      const { picked, text } = givenFor(field, form);
      const typed = text.trim();
      return [field.id, [...new Set(typed ? [...picked, typed] : picked)]];
    });
    if (answers.length === 0 || answers.some(([, given]) => given.length === 0)) return null;
    return { decision, answers: Object.fromEntries(answers) };
  }
  const [field] = fields;
  if (!field) return { decision };
  const { picked, text } = givenFor(field, form);
  const value = field.canWrite ? text : picked[0];
  if (value === undefined || (!field.mayBeEmpty && value.trim() === "")) return null;
  return { decision, value };
}

/** What may be kept in case the answer doesn't arrive. Never a secret. */
export function withoutSecrets(approval: Approval, form: Form): Form {
  const secret = new Set(fieldsOf(approval).flatMap(({ id, isSecret }) => (isSecret ? [id] : [])));
  return Object.fromEntries(Object.entries(form).filter(([id]) => !secret.has(id)));
}
