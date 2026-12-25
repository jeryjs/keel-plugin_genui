# 05-answers

Status: [x] spec  [x] plan  [x] code  [x] verify  [ ] close

Send → host.prompt on the active conversation; Queue/Comment/Other → composer draft; answer sheet per message; answered blocks fold their choices.

## As built
- Send → bridge op `send` → `host.prompt(getActiveConversation({clientId}).conversationId)`.
- Queue → `__piWebUiHost.compose({text})` (Keel appends on a new line, so queued lines stack).
- Answered choices (Button without actions, FollowUps) fold to the picked one; state in the block record (`sent`), keyed msgId:fence.
- Open: lang emits no `queue`/`other` actions and no Comment/Other components yet (needs a lang/catalog change); the upstream composer-tracking answer sheet is BB-specific and not ported.
