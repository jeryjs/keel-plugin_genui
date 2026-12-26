# 12-engines

Status: [x] spec  [x] plan  [x] code  [x] verify  [ ] close  (12b: [x] code  [x] verify  [ ] live)

`instructions=always` reaches only the KEEL engine today: Keel 0.138 hands plugin tools to KEEL with promptGuidelines, drops promptGuidelines on the bridge to other engines, and gives pi no plugin tools. This phase gets the reference to every engine without /genui, and makes /genui as short as each engine allows.

## Host facts (Keel 0.138, dist/server)
| Route | Engines | What reaches the model |
|---|---|---|
| Native agent tools | KEEL | description + promptGuidelines (already works) |
| Internal MCP bridge (universal/session-tool-bridge.js buildInternalMcpTools, internal-mcp.js tools/list) | agy, opencode, codex, claude (ACP, `mcpTransport: "http"`) | `description` only, passed through untruncated |
| Marker guidance (marker-service.js buildGuidance → core-settings-adapter.js:220 markersGuidance) | pi | every enabled marker's `guidance` lines in the system prompt |
| Marker guidance via ACP appendix (universal/turn-send.js:24 setSystemPromptAppendix) | ACP engines | the same text as a session system prompt, or prefixed to the first turn |
| None | KEEL never gets markers (keel-prompt.js:70 sets markersGuidance to "") | |

- Marker contract (plugin-registries.js:76-130): `host.registerMarker({name, guidance: string[], apply})`; needs the `tools` permission, a name outside the built-ins (todo, notify, conv, rename, title, action, suggest) and non-empty guidance. Returns an unregister function.
- `apply(token, ctx, state, lang)` runs only for `[[genui:op:args]]` tokens the model writes; it returns `{applied, error?, feedback?}`. A marker the model never writes does nothing.
- Markers are globally on while any visible marker is enabled; Keel's default disables notify, action and suggest and leaves rename on. `disabledMarkers` containing `genui` hides the guidance.
- No plugin API injects a per-chat system prompt (plugin-host.js has no systemPrompt/appendSystemPrompt).

## 1. Bridged engines
When `instructions=always`, ui_examples' `description` is its short line, a blank line, then the reference. KEEL keeps promptGuidelines too, so it pays for the reference twice; measure that and pick the cheaper split if it is over budget.

## 2. pi
When `instructions=always`, register marker `genui` with the reference as guidance and an `apply` that returns `{applied: false}` without side effects. Unregister on `command` / `off`. If markers are globally off or `genui` is disabled, pi falls back to /genui.

## 3. Quiet /genui
- Engine from the active conversation snapshot.
- Engines the routes above reach (KEEL, ACP with the bridge, pi with markers on): a one-line nudge, "Use ```ui cards in this chat; see ui_examples."
- Elsewhere: the full reference, as today.

## 4. Phase 11 follow-ups
- Apply .scratch/p11-tuning.diff (owner accepts it: false cards 1/4 → 0/4). Record the new token count.
- Auto-repair `answering` flag: set only once the repair request reached the session. If host.prompt reports ok but no repair turn arrives, clear the flag on the next run_end that isn't a repair reply. Test it.

## 5. Streaming limitation
Keel 0.138 renders an unclosed fence as plain code (web index s1/h1), so a card appears when its fence closes, not while it streams. Accepted; possible upstream request.

## Live tests
One new Keel tab, project Y:\All-Projects\keel-genui, no /genui, one chat per engine, sequential. Prompt: "Compare in-memory, Redis and SQLite for caching sessions in this repo and let me pick one. Answer only, don't edit files." pi (Nemotron) tests the marker; agy (free model) or opencode (hy4-flash-free) tests the bridge description. Screenshots .scratch/e2e/phase12-*.png; `git status` and revert afterwards.

## Gates
- typecheck, test, build, verify
- First load ≤ 150 KB; always-on prompt ≤ 4,000 tokens; neither budget raised
- Tests: description carries the reference only on always; marker registered/unregistered with the mode and apply is inert; /genui length per engine; repair flag cleared after a lost request

## Results
Live, no /genui, new tab, project keel-genui:

| Engine | Model | Route | Result | Screenshot |
|---|---|---|---|---|
| pi | Nemotron 3.5 Super | marker | **pass**: "Session cache choice" card (Table + In-memory/Redis/SQLite/Other buttons) | phase12-pi.png |
| agy | Gemini 4 Hydrogen | bridge description | not run: Keel reported "Authentication failed" before the model ran | phase12-agy.png |
| opencode | hy4-flash-free | bridge description | not run: "provider authentication required" | phase12-opencode.png |

- The chats changed no files (`git status` clean).
- Bridge route: covered by unit tests (description = short line + reference, untruncated per internal-mcp.js tools/list); live check open until agy/opencode credentials work.
- Tokens: always-on 2,300 o200k (2,221 before the tuning diff). The reference now rides once in ui_examples' description; KEEL no longer also gets a promptGuidelines copy (that would have been ~4,600). pi pays the same reference once through the marker.
- /genui lengths: 46 chars on KEEL/agy/opencode/claude/codex, 79 on pi, 7,632 (full reference) on pi-acp, any engine with instructions command/off, or with --full.
- Markers are globally on (Keel's defaults disable only notify/action/suggest); if the owner turns them off, pi needs /genui --full.
- Flaky UI tests (Toggle, ListEditor, genui.answer) failed once under full-suite load and pass alone and on rerun; untouched by this phase.

## 12b. One copy per engine
Phase 12 put the reference in ui_examples' description, but turn-send.js:24 also appends the marker guidance to every ACP engine's system prompt, so agy/opencode/claude/codex got it twice. Now each engine gets exactly one copy:

| Engine | Tool descriptions | promptGuidelines | genui marker | Reference copies | Always-on o200k (checkTool off / on) |
|---|---|---|---|---|---|
| KEEL | short lines | reference (ui_examples) | never (keel-prompt.js:70) | 1 | 2,237 / 2,300 |
| agy, opencode, claude, codex | short lines over the bridge | dropped by the bridge | lead + reference (turn-send.js:24) | 1 | 2,255 / 2,294 |
| pi | none (no plugin tools) | none | lead + reference (core-settings-adapter.js:220) | 1 | 2,229 / 2,229 |

- ui_examples' description is back to its one short line in every mode; `always` adds `promptGuidelines: [referenceText({check})]` (no self-prefixed "- "). The marker is `[MARKER_LEAD, referenceText()]`.
- verify's `alwaysOnText()` now measures the larger of the KEEL and ACP payloads with checkTool on: 2,300 o200k, unchanged.
- /genui's nudge is one line for every taught engine: "Use ```ui cards in this chat; see the Inline UI reference in your instructions."
- Marker off (globally or `genui` in disabledMarkers) now leaves ACP engines without the reference too; /genui --full covers them.
- Correction: commit 122cb9a's body says "/genui undefined/undefined/undefined chars" (a script slip). The real lengths are in e7988a1 and the Results above: 46 / 79 / 7,632. History is left as is.

### 12b live (new tab, rescanned, new chats, no /genui)
| Engine | Model | Route | Result | Screenshot |
|---|---|---|---|---|
| opencode | openrouter/nvidia/nemotron-3.5-super-vl:free | marker | not run: "Authentication failed" before the model ran | phase12b-05-model-picked.png |
| opencode | Qwen4-35B-A3B (local; the picker fell back to it after a failed switch, not a free cloud model) | marker | **pass**: "Session cache — pick one" card (Table, Callout, In-memory/Redis/SQLite/Other buttons). Asked for the first line of its Inline UI instructions, it quoted the reference's opening sentence | phase12b-opencode.png, phase12b-opencode-quote.png |
| pi | Nemotron 3.5 Super VL 120B A12B | marker | block written; auto-repair caught one error (Radio value not a $state) and the model resent the block | phase12b-pi*.png |

- hy4-flash-free isn't in opencode's model list; the only free models are kilo/*:free, and the one tried failed auth.
- `git status` was unchanged after every chat.

## Open decisions
- Re-run the bridge live test once agy or opencode is signed in.
