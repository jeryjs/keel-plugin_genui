# 04-bridge

Status: [ ] spec  [ ] plan  [ ] code  [ ] verify  [ ] close

Server: onClientMessage RPC {op:'query'|'mutate', tool, args, blockKey}; allowlist setting; timeout 15s; 256KB result cap. Client: Query cache, refetch on dep change/interval, Mutation confirm sheet showing resolved args.
