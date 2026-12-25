# 05-answers

Status: [x] spec  [x] plan  [x] code  [x] verify  [ ] close

Send → host.prompt on the active conversation; Queue/Comment/Other → composer draft; answer sheet per message; answered blocks fold their choices.

## As built
- Send → bridge op `send` → `host.prompt(getActiveConversation({clientId}).conversationId)`.
- Queue → `__piWebUiHost.compose({text})` (Keel appends on a new line, so queued lines stack).
- Answered choices (Button without actions, FollowUps) fold to the picked one; state in the block record (`sent`), keyed msgId:fence.
- `Queue(text)` → `{type:"queue"}` → `host.queue` → composer draft line. `Other(label?, placeholder?)` sends now or queues; `comments`/`editable` on Steps, List, Table, OptionCards, Plan, Findings, Decision queue `On …:` / `Edit …:` lines (ported from paseo-plugin-genui). Plan/Findings/Decision accept the params; their renderers arrive with tier B.
- Not ported: the upstream composer-tracking answer sheet (BB-specific).

## Live check (2026-12-25, Keel KEEL engine, claude-sonnet-5.5)
- Caching prompt → ```ui card with choice Buttons; clicking one posted a user message (composer fallback). .scratch/e2e/phase6-01-caching.png, phase6-02-send.png
- packages/ prompt → ui_check called, filterable Table of 68 files; filter "client" → 1 row. phase6-03-files-table.png, phase6-04-filtered.png
- Queue button appended its line to the draft without sending; draft cleared. phase6-05-queue-draft.png
- Always-on cost: 2,221 o200k tokens.
- Keel limits: plugin tools reach only the KEEL engine (not pi CLI); host.prompt resolves only pi conversations, hence the composer fallback.
