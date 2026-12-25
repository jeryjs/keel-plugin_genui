// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_UI_SETTINGS, motionOff, onUiSettings, setUiSettings, trackMotion, uiSettings } from "./settings";
import { appDocument, CSP, CSP_NETWORK } from "./app/document";
import { renderBlock } from "./block";

afterEach(() => setUiSettings(DEFAULT_UI_SETTINGS));

describe("ui settings", () => {
  it("animations off marks block hosts and turns motion off; on restores", () => {
    const el = renderBlock('Card("x", [Text("y")])');
    document.body.appendChild(el);
    expect(el.dataset.motion).toBeUndefined();
    setUiSettings({ animations: false });
    expect(el.dataset.motion).toBe("off");
    expect(motionOff()).toBe(true);
    setUiSettings({ animations: true });
    expect(el.dataset.motion).toBeUndefined();
    el.remove();
  });
  it("trackMotion marks a new host with the current value", () => {
    setUiSettings({ animations: false });
    const el = document.createElement("div");
    trackMotion(el);
    expect(el.dataset.motion).toBe("off");
  });
  it("liveContexts is clamped and notifies listeners", () => {
    const seen: number[] = [];
    const off = onUiSettings((s) => seen.push(s.liveContexts));
    setUiSettings({ liveContexts: 3 });
    setUiSettings({ liveContexts: 50 });
    setUiSettings({ liveContexts: "x" });
    off();
    expect(seen).toEqual([3, 12]);
    expect(uiSettings().liveContexts).toBe(12);
  });
  it("appNetwork opens the app CSP to https only when on", () => {
    const base = { storage: {}, standalone: false, theme: "" };
    expect(appDocument("<p>", base)).toContain(CSP);
    const open = appDocument("<p>", { ...base, network: true });
    expect(open).toContain(CSP_NETWORK);
    expect(CSP_NETWORK).toMatch(/connect-src https:/);
    expect(CSP).toMatch(/connect-src 'none'/);
  });
  it("animations off makes the app's genui.reducedMotion true", () => {
    expect(appDocument("<p>", { storage: {}, standalone: false, theme: "", still: true })).toContain('"still":true');
  });
});
