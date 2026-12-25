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

register({ Chart: lazyRenderer(() => import("./chart").then((m) => m.Chart)) });
register({
  Calendar: lazyRenderer(() => import("./calendar").then((m) => m.Calendar)),
  CalendarHeatmap: lazyRenderer(() => import("./calendar").then((m) => m.CalendarHeatmap)),
});
