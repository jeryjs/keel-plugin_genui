# 05-answers

Status: [x] spec  [x] plan  [x] code  [x] verify  [ ] close

Send → host.prompt on the active conversation; Queue/Comment/Other → composer draft; answer sheet per message; answered blocks fold their choices.

## As built
- Send → bridge op `send` → `host.prompt(getActiveConversation({clientId}).conversationId)`.
- Queue → `__piWebUiHost.compose({text})` (Keel appends on a new line, so queued lines stack).
- Answered choices (Button without actions, FollowUps) fold to the picked one; state in the block record (`sent`), keyed msgId:fence.
- `Queue(text)` → `{type:"queue"}` → `host.queue` → composer draft line. `Other(label?, placeholder?)` sends now or queues; `comments`/`editable` on Steps, List, Table, OptionCards, Plan, Findings, Decision queue `On …:` / `Edit …:` lines (ported from paseo-plugin-genui). Plan/Findings/Decision accept the params; their renderers arrive with tier B.
- Not ported: the upstream composer-tracking answer sheet (BB-specific).
