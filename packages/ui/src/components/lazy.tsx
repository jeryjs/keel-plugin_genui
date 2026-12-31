// Renderers loaded on first use: their code is a separate chunk (scripts/build.mjs
// splits on dynamic import), so blocks that never use them don't pay for it.
import { useEffect, useState } from "preact/hooks";
import { register, ErrorLine, type Renderer } from "../render";
import type { Props } from "../values";

export function lazyRenderer(load: () => Promise<Renderer>): Renderer {
  let loaded: Renderer | null = null;
  let pending: Promise<Renderer> | null = null;
  return function Lazy({ props }: { props: Props }) {
    const [, bump] = useState(0);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
      if (loaded !== null) return;
      let live = true;
      pending ??= load().then((r) => (loaded = r));
      pending.then(() => live && bump((n) => n + 1), (e: unknown) => { pending = null; if (live) setError(String(e)); });
      return () => void (live = false);
    }, []);
    if (error !== null) return <ErrorLine message={error} />;
    if (loaded === null) return <div class="g-pending" role="status" />;
    const Loaded = loaded;
    return <Loaded props={props} />;
  };
}

/** A lazy renderer plus its chunk's own CSS. */
const styled = (Inner: Renderer, css: string): Renderer => ({ props }) => <><style>{css}</style><Inner props={props} /></>;

register({
  Diff: lazyRenderer(() => Promise.all([import("./diagram"), import("./code")]).then(([m, c]) => styled(m.Diff, m.CSS + c.CSS))),
  Diagram: lazyRenderer(() => Promise.all([import("./diagram"), import("./code")]).then(([m, c]) => styled(m.Diagram, m.CSS + c.CSS))),
});
register({ Chart: lazyRenderer(() => import("./chart").then((m) => styled(m.Chart, m.CSS))) });
register({
  Calendar: lazyRenderer(() => import("./calendar").then((m) => styled(m.Calendar, m.CSS))),
  CalendarHeatmap: lazyRenderer(() => import("./calendar").then((m) => styled(m.CalendarHeatmap, m.CSS))),
});

// Phase 7 groups: one chunk per group, loaded when a block first uses one of its components.
const group = (load: () => Promise<Record<string, unknown>>, names: string) =>
  register(Object.fromEntries(names.split(" ").map((name) => [name, lazyRenderer(() => load().then((m) => (typeof m.CSS === "string" ? styled(m[name] as Renderer, m.CSS) : (m[name] as Renderer))))])));
group(() => import("./code"), "Code Snippet");
group(() => import("./inputs-rare"), "ListEditor Rating Swatches EditableTable");
group(() => import("./widgets"), "Timer Quiz Flashcards Walkthrough");
group(() => import("./dev"), "Tests Json Logs StackTrace Findings Coverage Dependencies Pipeline Benchmark Waterfall Treemap");
group(() => import("./manage"), "Board Roadmap Status Plan Decision Estimate");
group(() => import("./evidence"), "Acceptance Compare Transcript Provenance");
group(() => import("./project"), "Changes Commits PullRequest Environments Threads");
group(() => import("./media"), "ImageSearch Gallery Map Hotspots");
group(() => import("./three"), "Scene Shader");

register({ Other: lazyRenderer(() => import("./other").then((m) => m.Other)) });
