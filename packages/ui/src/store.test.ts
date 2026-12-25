// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { blockCount, blockRecord, clearBlocks, fallbackKey, hasBlock, MAX_BLOCKS, migrateBlock, mountedKey, resolveKeyAfterMount } from "./store";

beforeEach(() => clearBlocks());

describe("block keys", () => {
  it("is msgId:index among the message's genui blocks", () => {
    document.body.innerHTML = '<div data-msg-id="m1"><p>x</p><div class="genui-block"></div><div class="genui-block" id="b"></div></div>';
    expect(mountedKey(document.getElementById("b")!)).toBe("m1:1");
  });

  it("is null outside a message", () => {
    const el = document.createElement("div");
    el.className = "genui-block";
    document.body.replaceChildren(el);
    expect(mountedKey(el)).toBeNull();
  });

  it("falls back to a hash of state declarations, stable while the rest streams", () => {
    const a = fallbackKey('$n = 1\nCard("t", [');
    const b = fallbackKey('$n = 1\nCard("t", [Text("more")])');
    expect(a).toBe(b);
    expect(fallbackKey("$n = 2")).not.toBe(a);
  });

  it("resolves after the element is attached", async () => {
    document.body.innerHTML = '<div data-msg-id="m9"></div>';
    const el = document.createElement("div");
    el.className = "genui-block";
    const key = new Promise<string | null>((resolve) => resolveKeyAfterMount(el, resolve));
    document.querySelector("[data-msg-id]")!.appendChild(el);
    expect(await key).toBe("m9:0");
  });
});

describe("block records", () => {
  it("keeps state per key and migrates a fallback record", () => {
    blockRecord("h:x").changed.n = 5;
    expect(migrateBlock("h:x", "m:0").changed.n).toBe(5);
    expect(hasBlock("h:x")).toBe(false);
  });

  it("prefers the existing record on migrate (remount)", () => {
    blockRecord("m:0").changed.n = 1;
    blockRecord("h:y").changed.n = 2;
    expect(migrateBlock("h:y", "m:0").changed.n).toBe(1);
  });

  it("evicts the least recently used past the bound", () => {
    for (let i = 0; i < MAX_BLOCKS; i++) blockRecord("k" + i);
    blockRecord("k0"); // touch: now most recent
    blockRecord("new");
    expect(blockCount()).toBe(MAX_BLOCKS);
    expect(hasBlock("k0")).toBe(true);
    expect(hasBlock("k1")).toBe(false);
  });
});
