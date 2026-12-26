// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { sendButton, submitDraft } from "./submit";

const wait = async () => {};

/** Keel 0.138's composer: textarea + button.btn.send (localized title, no aria-label). */
function keel(opts: { title?: string; disabled?: boolean; clears?: number; button?: boolean } = {}) {
  document.body.innerHTML = `<div class="inputbox" data-pi-anchor="composer"><textarea></textarea><div class="inputbox-actions">${opts.button === false ? "" : `<button type="button" class="btn send" title="${opts.title ?? "发送（Enter）"}"></button>`}</div></div>`;
  const ta = document.querySelector("textarea")!;
  const btn = document.querySelector<HTMLButtonElement>("button");
  if (btn) btn.disabled = opts.disabled ?? false;
  let presses = 0;
  const onSend = () => {
    presses++;
    if (presses >= (opts.clears ?? 1)) ta.value = "";
  };
  btn?.addEventListener("click", onSend);
  ta.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") onSend(); });
  return { ta, btn, presses: () => presses };
}

describe("submitDraft", () => {
  it("finds Keel's Send button by class, whatever its localized title", () => {
    keel({ title: "发送（Enter）" });
    expect(sendButton(document)?.className).toBe("btn send");
    document.body.innerHTML = '<div data-pi-anchor="composer"><button title="Send (Enter)"></button></div>';
    expect(sendButton(document)?.title).toBe("Send (Enter)");
    document.body.innerHTML = "<button class='btn send'></button>";
    expect(sendButton(document)).toBeNull();
  });

  it("clicks Send once the draft has rendered, and reports the draft cleared", async () => {
    const k = keel();
    k.ta.value = "[genui auto-repair] fix block 1";
    expect(await submitDraft("[genui auto-repair] fix block 1", { wait, timeoutMs: 100 })).toBe("click");
    expect(k.presses()).toBe(1);
    expect(k.ta.value).toBe("");
  });

  it("waits for the draft and the enabled button before pressing", async () => {
    const k = keel({ disabled: true });
    let ticks = 0;
    const slow = async () => {
      if (++ticks === 3) { k.ta.value = "hello"; k.btn!.disabled = false; }
    };
    expect(await submitDraft("hello", { wait: slow, timeoutMs: 500 })).toBe("click");
    expect(ticks).toBeGreaterThanOrEqual(3);
  });

  it("retries once when the first press left the draft", async () => {
    const k = keel({ clears: 2 });
    k.ta.value = "x request";
    expect(await submitDraft("x request", { wait, timeoutMs: 50 })).toBe("click");
    expect(k.presses()).toBe(2);
  });

  it("falls back to Enter when the button stays disabled", async () => {
    const k = keel({ disabled: true });
    k.ta.value = "enter me";
    expect(await submitDraft("enter me", { wait, timeoutMs: 50 })).toBe("enter");
    expect(k.ta.value).toBe("");
  });

  it("gives up (null) when the draft never clears", async () => {
    const k = keel({ clears: 99 });
    k.ta.value = "stuck";
    expect(await submitDraft("stuck", { wait, timeoutMs: 50 })).toBeNull();
    expect(k.presses()).toBe(2);
  });
});
