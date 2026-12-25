import { describe, expect, it } from "vitest";
import { resolveMermaidUrl } from "./host";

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
