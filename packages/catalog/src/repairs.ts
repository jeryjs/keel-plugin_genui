// Deterministic repairs for props a model commonly leaves out where an obvious
// alias exists (spec 10). The language reports each as an `auto-fixed:`
// warning. Keep this list small: never guess at structure beyond it.
import type { Value } from "@genui/lang";

type Fields = Readonly<Record<string, Value>>;
const fields = (value: Value | undefined): Fields | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) && !("kind" in value) ? (value as Fields) : null;

/** `[{A: {scores}, B: {scores}}]` (an object keyed by option name, list-wrapped by the language) → `[{name: "A", scores}, …]`. */
function keyedOptions(options: readonly Value[]): Fields[] | null {
  if (options.length !== 1) return null;
  const only = fields(options[0]);
  if (only === null || "name" in only || "scores" in only) return null;
  const entries = Object.entries(only);
  if (entries.length === 0 || !entries.every(([, v]) => fields(v)?.scores !== undefined)) return null;
  return entries.map(([name, v]) => ({ name, ...fields(v)! }));
}

export function repairProps(type: string, props: Fields): { props: Fields; fixes: string[] } | undefined {
  if (type !== "Decision" || !Array.isArray(props.options)) return undefined;
  const fixes: string[] = [];
  let options: readonly Value[] = props.options;
  const keyed = keyedOptions(options);
  if (keyed !== null) {
    options = keyed;
    fixes.push(`Decision options were keyed by name; listed them as {name, scores} (${keyed.map((o) => o.name).join(", ")})`);
  }
  if (props.criteria !== undefined) return fixes.length > 0 ? { props: { options }, fixes } : undefined;
  // Decision without criteria: when every option scores by name, those names are the criteria (weight 1, first-seen order).
  const names: string[] = [];
  for (const option of options) {
    const scores = fields(fields(option)?.scores);
    if (scores === null) return fixes.length > 0 ? { props: { options }, fixes } : undefined;
    for (const key of Object.keys(scores)) if (!names.includes(key)) names.push(key);
  }
  if (names.length === 0) return fixes.length > 0 ? { props: { options }, fixes } : undefined;
  fixes.push(`Decision criteria were missing; used the options' score keys (${names.join(", ")})`);
  return { props: { options, criteria: names.map((name) => ({ name })) }, fixes };
}
