// @vitest-environment happy-dom
// The project group (a lazy chunk): examples render offline with a quiet line, and with a
// bridge they show what git.* answers.
import { describe, expect, it } from "vitest";
import { renderBlock } from "./block";
import { browserAdapter, type BlockData } from "./host";
import { settled } from "./widgets.test";

const FILES = import.meta.glob<string>("../../../gallery/*.ui", { query: "?raw", import: "default", eager: true });
const read = (name: string): string => Object.entries(FILES).find(([path]) => path.endsWith("/" + name + ".ui"))![1];
const ANSWERS: Record<string, unknown> = {
  "git.changes": { target: "uncommitted", files: [{ path: "src/a.ts", status: "M", additions: 3, deletions: 1 }, { path: "notes.md", status: "?", additions: null, deletions: null }] },
  "git.commits": [{ sha: "9bf0f7f1234", author: "jeryjs", date: "2026-12-25T15:28:00+01:00", subject: "feat: add the dev group" }],
  "git.pr": { available: false, reason: "no pull requests found for branch \"main\"" },
  "git.environments": [{ path: "Y:/repo", head: "cf3398c0", branch: "main", detached: false, bare: false }],
};
const data: BlockData = { query: async (tool) => ANSWERS[tool], mutate: async () => null, read: async () => ({ ok: false, error: "no" }) };
const pause = () => new Promise((r) => setTimeout(r, 30));

describe("project group", () => {
  for (const name of ["Changes", "Changes-paths", "Changes-uncommitted", "Commits", "Commits-limit", "PullRequest", "Environments", "Threads", "Threads-ids"]) {
    it(name + " renders offline", async () => {
      const root = renderBlock(read(name)).shadowRoot!;
      await settled(root);
      expect(root.querySelector(".g-err")?.textContent ?? null).toBeNull();
      expect(root.innerHTML).not.toContain("is not available yet");
      expect(root.textContent).toMatch(/isn't available/);
    });
  }
  it("reads git through the bridge", async () => {
    const host = browserAdapter({ data });
    const changes = renderBlock(read("Changes"), undefined, host).shadowRoot!;
    const commits = renderBlock(read("Commits"), undefined, host).shadowRoot!;
    const pr = renderBlock(read("PullRequest"), undefined, host).shadowRoot!;
    const envs = renderBlock(read("Environments"), undefined, host).shadowRoot!;
    await settled(changes); await pause();
    expect(changes.textContent).toContain("2 files");
    expect(changes.textContent).toContain("untracked");
    expect(commits.textContent).toContain("9bf0f7f");
    expect(pr.textContent).toContain("needs the GitHub CLI");
    expect(envs.textContent).toContain("main worktree");
  });
});
