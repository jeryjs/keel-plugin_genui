// Ported from ComicBit/bb-plugin-genui ui/components/explain-logic.ts (Apache-2.0), modified:
// only the Walkthrough part; List, Calendar and Diagram details have tier A renderers.
import type { Value } from "@genui/lang";
import { isObject, isScalar, list, optionalText, text } from "../../values";

// ── Walkthrough ─────────────────────────────────────────────────────────

export interface WalkthroughStep {
  readonly title: string;
  readonly body: string;
  readonly code: string | null;
  readonly language: string | null;
}

/** Steps with a title, a body or code; a bare string is a step's body. Others are counted as skipped. */
export function parseSteps(value: Value | undefined): { steps: WalkthroughStep[]; skipped: number } {
  const steps: WalkthroughStep[] = [];
  let skipped = 0;
  for (const item of list(value)) {
    if (typeof item === "string" || typeof item === "number") {
      const body = String(item).trim();
      if (body === "") skipped += 1;
      else steps.push({ title: "", body, code: null, language: null });
      continue;
    }
    if (!isObject(item) || "kind" in item) {
      skipped += 1;
      continue;
    }
    const title = text(item.title).trim();
    const body = text(item.body ?? item.text).trim();
    const rawCode = optionalText(item.code);
    const code = rawCode === null || rawCode.trim() === "" ? null : rawCode.replace(/\n+$/, "");
    if (title === "" && body === "" && code === null) {
      skipped += 1;
      continue;
    }
    steps.push({ title, body, code, language: optionalText(item.language)?.trim() || null });
  }
  return { steps, skipped };
}

