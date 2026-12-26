# 13-repair-delivery

Status: [x] spec  [x] plan  [x] code  [x] verify  [ ] close

Owner reports after phase 12: auto-repair requests land in the composer as a draft and are not sent; the owner wants them sent automatically, ideally without a visible user turn, and wants as many render-time fixes as possible. pi and opencode (local Qwen) are confirmed passing; no retest needed.

## 1. Repair delivery (investigate, then build)
### 1a. Hidden-send options (Keel at Y:/Dev/NodeJS/node_modules/keel-agent, dist/server + web/dist/assets)
- host.steer (sendUserMessage(text, {deliverAs: 'steer'})): transcript visibility; works after the turn ended?
- host.chat / host.chatWait with `delivery`
- host.prompt options
- hidden/silent/internal/system/context flags on user messages (hidden|silent|internal|isMeta|synthetic|customType)
- pi-style custom messages / turnContextNoteFor / commitTurnContext (universal/turn-run.js)
- which of these work on KEEL and on pi
Findings (Keel 0.138.0, read from dist/server and web/dist/assets):
- **No hidden route is reachable from a plugin.** host.prompt → manager.conversationWriter → pi service `writeForPlugins` → `handlers.prompt(text)`: a normal, visible user turn. host.steer → runSteerer → `steerForPlugins` → `runtime.noteConversation(id, text)` *without* `structured` → `TurnRunner.deliver`: idle = starts a normal turn, running = steer; a plain visible user message either way. host.chat / chatWait → `chatFromPlugin` (engine-service forces `ensureEngine("pi")`) → `submitPrompt({text})`: visible; its `delivery` option only binds an outbound reply channel (`normalizeConversationDeliverySpec`: channel/target/progress), it does not hide the input.
- Custom messages (`deliverStructuredNote` → `session.sendCustomMessage`) are the only non-user-text path, but they are hard-coded `display: true` and only Keel-internal callers (job notices, terminal bash) pass `structured`; no plugin host method reaches them. `turnContextNoteFor` / `commitTurnContext` (universal-session) are a per-turn de-dup ledger for Keel's own briefings, not exposed to plugins. No hidden/silent/internal/isMeta/synthetic flag exists on plugin-sent user messages (isMeta appears only in the Claude-transcript importer).
- Engine reach: all three host routes use `pickClient()` = the pi service; KEEL/bridged (ACP/opencode) conversations answer "unknown conversation" / "not supported". So: **pi → host.prompt (visible `[genui auto-repair]` turn); KEEL and bridged engines → compose-and-submit in the reply's tab (visible).** host.steer adds nothing over host.prompt after run_end (the turn is idle, so it is the same deliver path).
- Why compose didn't submit (1b): Keel's composer Send button is `[data-pi-anchor="composer"] .inputbox-actions button.btn.send` with no aria-label and a localized title (`Send (Enter)` / `发送（Enter）`, `sessionInitializingNotice`/`netDisconnected` while not ready), and it is `disabled` until the draft state updates; while a run is streaming it is replaced by `.split-steer`/`.split-queue`. Our `aria-label^="Send"`/`title^="Send"` selector never matched in zh and raced the disabled state in en.

### 1b. Why compose doesn't submit
composeAndSubmit (plugin-src/host.ts) drafts and clicks `[data-pi-anchor="composer"] button[aria-label^="Send"]` / `[title^="Send"]`. Find Keel's real Send button; submit with a stable selector plus fallbacks (class name, then form submit / Enter); wait for the draft to render; verify the draft cleared, retry once. Test it.

### 1c. Delivery order
(a) hidden route if one exists and works on that engine; (b) host.prompt; (c) compose-and-submit, auto-sent. Repair text short and tagged `[genui auto-repair] …`. Visible repair turn only when nothing hidden exists. Keep: once per block, never repair a repair reply, the `autoRepair` setting.

## 2. More automatic fixes (packages/catalog/src/repairs.ts, lang validate/evaluate hooks)
Deterministic, tested, each emits an `auto-fixed:` warning, never invents content. Mine phase 9/11/12 diagnostics, .scratch/e2e/*.txt, usage stats in ~/.keel/plugin-data/genui and the gallery; fix every repeating class. Minimum:
1. Input component with no `$state` → bind to an auto-declared hidden state seeded with the literal or first option.
2. Undeclared `$x` that is read → auto-declare with a type-appropriate default.
3. Unsupported JS list/string methods → exact equivalents, else a precise message.
4. Named-arg aliases: case, title↔label where unambiguous, onClick/onPress→action, color→tone; tone synonyms success→good, danger/error→bad, warning→warn.
5. Enum close matches via explicit tables (Chart "bars"→"bar", "doughnut"→"pie").
6. Table rows: objects → rows by column keys; single row → wrapped.
7. Chart series: bare number list → one unnamed series; labels/series length mismatch → pad/trim with a warning.
8. Button string action → Send(text).
9. Wrappers: extra top-level Card / multiple roots fine; nested ```ui fence stripped.
10. Component aliases via an explicit table: Column→Stack, Paragraph→Text, Heading→Text (bold title), Alert→Callout, Image src variants.

Corpus: packages/catalog/src/repairs-corpus.test.ts, one failing spec per class asserting it now renders. Report repaired count vs classes found.

## Live check
New agent-browser tab (`--auto-connect tab new`), other tabs untouched, plugin rescanned, project Y:\\All-Projects\\keel-genui. pi with Nemotron (else DeepSeek via TokenHarbor; never Claude), new chat:
`Card("x", [Radio("a", ["A","B"]), Text($missing)])` must render with no round-trip; then an unfixable block must auto-send its repair (hidden or visibly sent, never left in the draft). Result per engine. git status and revert afterwards. Screenshots .scratch/e2e/phase13-*.png.

## Gates
typecheck, test, build, verify; first load ≤ 150 KB (now 149.5; new client code in lazy chunks); always-on prompt ≤ 4,000 tokens (now 2,300). No budget raised.

## Results
- Delivery: no hidden route exists (see 1a). pi → host.prompt (visible `[genui auto-repair]` turn); KEEL and bridged engines → compose-and-submit in the reply's tab. Request text is now about 100 chars plus diagnostics.
- Compose submit: new lazy chunk `plugin-src/submit.ts` (1.3 KB). It finds `button.btn.send` (falling back to label/title in en and zh, then submit), waits for the draft and the enabled state, checks the draft cleared, retries once, then falls back to Enter. 6 tests.
- Auto-fixes: `packages/catalog/src/fixes.ts`, an AST rewrite run through a new optional `rewrite` hook in lang's `compile`. The browser loads it lazily only for a settled failing block (11.2 KB chunk); the server's strict compile (auto-repair, ui_check) always applies it.
  - Classes found: the 10 in §2, plus 5 mined from .scratch/e2e (`.sort()`, `JSON.parse`, `.pop()`, `.localeCompare()`, `String()`). Before this phase 6 of the 10 already rendered (JS methods case 3a, table objects, single row, bare series, multiple roots, Image src) and `Math.x`/`Object.x` were already read by the parser.
  - Now repaired: input with no `$state`, undeclared reads, arg aliases (onClick/onPress→action, color→tone, title↔label), tone synonyms, Chart/Button enum tables, `[{name,data}]` series, series length pad/trim (labelled chart types only), string action→Send, nested fence, component aliases (Column, Paragraph, Heading→bold Text, Alert, …), `.pop()`, `String()`, `.toString()`, `.charAt`, `.substring`, `.replaceAll`. That is all 10 spec classes plus 2 of the 5 mined JS classes.
  - Precise messages instead (no exact equivalent): `.sort()`, `.reverse()`, `.localeCompare()`, `JSON`, `Date`, in-place list methods, `.reduce`, `.forEach`.
  - Corpus `repairs-corpus.test.ts`: 42 tests; plus 1 block test for the lazy fallback.
- Live (Keel 0.138, pi, project keel-genui, new agent-browser tab t9, plugin rescanned):
  - Nemotron 3.5 Super VL: twice it wrote the fence as a bare ``` with `ui` on the next line (confirmed in the pi transcript), so Keel never routed the block to the plugin. Not testable on this model.
  - DeepSeek V4.1 Flash via TokenHarbor: `Card("x", [Radio("a", ["A","B"]), Text($missing)])` rendered with no round-trip and both fixes in the footnote (phase13-02-fixable.png). An unfixable `Sparkle` block auto-sent `[genui auto-repair] …` through host.prompt as a visible turn; the draft was empty and the repaired reply rendered (phase13-03-repair.png).
- Gates: typecheck, 905 tests, build, verify 139/139 + 1/1 app; first load 149.9 KB (≤150); always-on prompt 2,300 tokens (≤4,000).
