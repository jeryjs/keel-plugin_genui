// @vitest-environment happy-dom
// Every tier A gallery example renders with no Error line and no missing renderer.
import { describe, expect, it } from "vitest";
import { renderBlock } from "./block";

const FILES = import.meta.glob<string>("../../../gallery/*.ui", { query: "?raw", import: "default", eager: true });
const read = (name: string): string => {
  const hit = Object.entries(FILES).find(([path]) => path.endsWith("/" + name + ".ui"));
  if (!hit) throw new Error("missing gallery/" + name + ".ui");
  return hit[1];
};

const TIER_A = "Card Row Stack Grid Tabs Details Divider Carousel Text Callout Metric Badge Icon KeyValue Image File Entity Entity-list Sources Sources-chips List List-dots Table Chart Chart-area Chart-box Chart-funnel Chart-heatmap Chart-histogram Chart-pie Chart-radar Chart-scatter Sparkline Progress Gauge SegmentedBar SegmentedBar-status Steps Timeline Calendar CalendarHeatmap-short Tree Code Diff Diagram Diagram-flow Slider Stepper Toggle Choice Radio Select Checklist ListEditor Input TextArea DateInput Rating OptionCards OptionCards-multi Swatches Swatches-picker Swatches-long-names EditableTable Button Button-destructive Button-queue Other Form FollowUps".split(" ");

describe("gallery tier A", () => {
  for (const name of TIER_A) {
    it(name, () => {
      const code = read(name);
      const root = renderBlock(code).shadowRoot!;
      const html = root.innerHTML;
      expect(root.querySelector(".g-diag"), html.slice(0, 300)).toBeNull();
      expect(root.querySelector(".g-err")?.textContent ?? null).toBeNull();
      expect(html).not.toContain("is not available yet");
      expect(root.querySelector(".g-root")).not.toBeNull();
    });
  }
});
