// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
// The genui component catalog, and the language bound to it.
import { compile as compileWith, compileStreaming as compileStreamingWith, type Catalog } from "@genui/lang";
import { COMPONENTS } from "./catalog";
import { repairProps } from "./repairs";


export * from "./catalog";
export { formMessage } from "./form";

/** Components whose strings are prose the reader reads, so a half-written one shows while streaming (upstream streaming.ts PROSE_CALLS). */
export const PROSE_CALLS: ReadonlySet<string> = new Set(["Card","Details","Tabs","Text","Callout","Metric","Badge","KeyValue","List","Table","Steps","Timeline","Code","Walkthrough","Quiz","Flashcards","Findings"]);

/** The catalog as the compiler sees it. Scene/Shader prop checks live in ./strict (server) and the 3d chunk, keeping the eager bundle small. */
export const CATALOG: Catalog = {
  components: new Map(Object.entries(COMPONENTS)),
  proseCalls: PROSE_CALLS,
  sourced: new Set(["Table", "Chart", "Metric"]),
  literalPaths: new Map([["Snippet", "path"]]),
  repairProps,
};

/** `compile` from @genui/lang against this catalog. */
export function compile(source: string): ReturnType<typeof compileWith> {
  return compileWith(source, CATALOG);
}

/** `compileStreaming` from @genui/lang against this catalog. */
export function compileStreaming(source: string): ReturnType<typeof compileStreamingWith> {
  return compileStreamingWith(source, CATALOG);
}
export { ALWAYS_ON_GROUPS, alwaysOnText, HOST_TOOLS, referenceText, UI_CHECK_DESCRIPTION, UI_EXAMPLES_DESCRIPTION, examplesDescription } from "./reference";
