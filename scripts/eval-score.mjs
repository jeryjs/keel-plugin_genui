// Scores one tagged eval run (spec 11) from exported usage entries. Entries keep no
// reply text, so a run is matched to the prompts by order within one conversation:
// replies that answered an auto-repair request are dropped, then `skip` leading
// replies (the /genui acknowledgement), then entry i answers prompt i.

/** True when a usage entry carries a card. */
export const hasCard = (e) => (e.ui ?? 0) + (e.app ?? 0) > 0;

/** The run's entries: after `since`, in `conv` (comma-separated for a run split across chats; default: the conversation with most entries), repair replies out. */
export function runEntries(entries, { since = 0, conv, skip = 0 } = {}) {
  const after = entries.filter((e) => e.t >= since && !e.repairReply);
  let pick = conv;
  if (pick === undefined) {
    const counts = new Map();
    for (const e of after) counts.set(e.conv, (counts.get(e.conv) ?? 0) + 1);
    pick = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  }
  // Several conversations ("a,b"): one run split across chats, each opening with its own /genui; skip applies per chat.
  const convs = String(pick ?? "").split(",");
  return convs.flatMap((c) => after.filter((e) => e.conv === c).sort((x, y) => x.t - y.t).slice(skip));
}

const rate = (n, d) => (d === 0 ? null : n / d);

/**
 * Per prompt and per class: card coverage on `card` prompts, false cards on `none`
 * prompts. Prompts without a matching entry count as missing (not as misses).
 */
export function score(prompts, entries, opts = {}) {
  const run = runEntries(entries, opts);
  const rows = prompts.map((p, i) => {
    const e = run[i];
    const card = e === undefined ? null : hasCard(e);
    return { id: p.id, class: p.class, expect: p.expect, card, ok: card === null ? null : card === (p.expect === "card"), clean: e ? e.blocks.every((b) => b.clean) : null, components: e ? Object.keys(e.components) : [] };
  });
  const classes = {};
  for (const r of rows) {
    const c = (classes[r.class] ??= { expect: r.expect, n: 0, answered: 0, cards: 0 });
    c.n++;
    if (r.card !== null) c.answered++;
    if (r.card) c.cards++;
  }
  const want = rows.filter((r) => r.expect === "card" && r.card !== null);
  const avoid = rows.filter((r) => r.expect === "none" && r.card !== null);
  return {
    label: opts.label ?? "",
    matched: run.length,
    extra: Math.max(0, run.length - prompts.length),
    missing: rows.filter((r) => r.card === null).map((r) => r.id),
    cardRate: rate(want.filter((r) => r.card).length, want.length),
    falseCardRate: rate(avoid.filter((r) => r.card).length, avoid.length),
    counts: { card: [want.filter((r) => r.card).length, want.length], none: [avoid.filter((r) => r.card).length, avoid.length] },
    classes,
    rows,
  };
}

const p = (x) => (x === null ? "—" : Math.round(x * 100) + "%");

/** Markdown report of one or more scored runs (columns side by side). */
export function report(runs) {
  const head = `| Class | Expect | ${runs.map((r) => r.label || "run").join(" | ")} |\n|---|---|${runs.map(() => "---|").join("")}`;
  const names = Object.keys(runs[0].classes);
  const lines = names.map((c) => {
    const ex = runs[0].classes[c].expect;
    return `| ${c} | ${ex} | ${runs.map((r) => { const k = r.classes[c]; return k ? `${k.cards}/${k.answered}` : "—"; }).join(" | ")} |`;
  });
  const total = [
    `| **card rate** (card prompts) | card | ${runs.map((r) => `${p(r.cardRate)} (${r.counts.card.join("/")})`).join(" | ")} |`,
    `| **false-card rate** (none prompts) | none | ${runs.map((r) => `${p(r.falseCardRate)} (${r.counts.none.join("/")})`).join(" | ")} |`,
  ];
  const notes = runs.flatMap((r) => [r.missing.length ? `${r.label}: no reply recorded for ${r.missing.join(", ")}` : null, r.extra ? `${r.label}: ${r.extra} extra replies ignored` : null]).filter(Boolean);
  return [head, ...lines, ...total].join("\n") + (notes.length ? "\n\n" + notes.map((n) => "- " + n).join("\n") : "");
}