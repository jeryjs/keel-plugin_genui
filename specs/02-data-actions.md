# 02-data-actions

Status: [ ] spec  [ ] plan  [ ] code  [ ] verify  [ ] close

Grammar+evaluator: Query(tool,args,default,refresh?), Mutation(tool,args), Run, Reset, Do. Query/Mutation are statements only (error if inline). Evaluator emits data-source descriptors; runtime-agnostic interface DataHost{query,mutate}. Probes exercise Run paths with a fake DataHost.
