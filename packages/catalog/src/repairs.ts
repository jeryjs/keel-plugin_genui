// Deterministic repairs for props a model commonly leaves out where an obvious
// alias exists (spec 10). The language reports each as an `auto-fixed:`
// warning. Keep this list small: never guess at structure beyond it.
import type { Value } from "@genui/lang";

type Fields = Readonly<Record<string, Value>>;
const fields = (value: Value | undefined): Fields | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) && !("kind" in value) ? (value as Fields) : null;

export function repairProps(type: string, props: Fields): { props: Fields; fixes: string[] } | undefined {
  // Decision without criteria: when every option scores by name, those names are the criteria (weight 1, first-seen order).
  if (type !== "Decision" || props.criteria !== undefined || !Array.isArray(props.options)) return undefined;
  const names: string[] = [];
  for (const option of props.options) {
    const scores = fields(fields(option)?.scores);
    if (scores === null) return undefined;
    for (const key of Object.keys(scores)) if (!names.includes(key)) names.push(key);
  }
  if (names.length === 0) return undefined;
  return { props: { criteria: names.map((name) => ({ name })) }, fixes: [`Decision criteria were missing; used the options' score keys (${names.join(", ")})`] };
}
