// Conditions written in a form's schema: on a question ("ask this only
// when..."), a print position ("draw this only when...") or an edition
// ("offer this printed form only when...").
//
// A condition asks for another answer to equal a value (`equals`), to be one
// of several values (`in`), or (`filled`) to be given at all. A list of
// conditions holds when any one of them does.
export function matches(when, answers) {
  if (!when) return true;
  if (Array.isArray(when)) return when.some((w) => matches(w, answers));
  const v = answers[when.field];
  if (when.filled) return v !== null && v !== undefined && v !== '';
  if (when.in) return when.in.includes(v);
  return v === when.equals;
}

// The answer ids a condition looks at, for checking a schema.
export function whenFields(when) {
  if (!when) return [];
  return Array.isArray(when) ? when.flatMap(whenFields) : [when.field];
}

// Does a question apply? A condition counts only when the question it looks
// at applies too: "correct name" depends on "what to correct", which is asked
// only when correcting, so changing the purpose drops both.
export function fieldApplies(field, fields, answers, seen = new Set()) {
  if (!field?.when) return true;
  if (seen.has(field.id)) return false; // a loop of conditions never holds
  const holds = (w) => {
    if (Array.isArray(w)) return w.some(holds);
    if (!matches(w, answers)) return false;
    const parent = fields.find((f) => f.id === w.field);
    return !parent || fieldApplies(parent, fields, answers, new Set([...seen, field.id]));
  };
  return holds(field.when);
}
