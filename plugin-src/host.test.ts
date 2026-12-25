import { describe, expect, it } from "vitest";
import { listenForCompose, PLUGIN_DATA_EVENT, resolveMermaidUrl } from "./host";

describe("resolveMermaidUrl", () => {
  it("finds Keel's hashed mermaid chunk next to its index bundle", async () => {
    const fetcher = (async () => new Response('x=()=>import(`./mermaid.core-DtznpFQq.js`).then(e=>e.default)')) as unknown as typeof fetch;
    expect(await resolveMermaidUrl(["http://k/assets/vendor.js", "http://k/assets/index-AbC1.js"], fetcher)).toBe("http://k/assets/mermaid.core-DtznpFQq.js");
  });

  it("fails when no index bundle mentions mermaid", async () => {
    const fetcher = (async () => new Response("nothing")) as unknown as typeof fetch;
    await expect(resolveMermaidUrl(["http://k/assets/vendor.js", "http://k/assets/index-AbC1.js"], fetcher)).rejects.toThrow(/not found/);
  });
});

describe("listenForCompose", () => {
  const compose = (text: string) => ({ ns: "genui", v: 1, push: "compose", data: { text } });
  const fire = (target: EventTarget, pluginId: string, payload: unknown) =>
    target.dispatchEvent(new CustomEvent(PLUGIN_DATA_EVENT, { detail: { pluginId, payload } }));
  it("sends /genui's compose push with no card rendered, only for this plugin's tagged pushes", () => {
    const target = new EventTarget();
    const sent: string[] = [];
    const off = listenForCompose("genui", target, (t) => sent.push(t));
    fire(target, "other", compose("not ours"));
    fire(target, "genui", { push: "compose", data: { text: "untagged" } });
    fire(target, "genui", { ns: "genui", v: 1, push: "settings", data: {} });
    fire(target, "genui", compose("teach me"));
    off();
    fire(target, "genui", compose("after off"));
    expect(sent).toEqual(["teach me"]);
  });
});
