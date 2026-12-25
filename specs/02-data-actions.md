# 02-data-actions

Status: [ ] spec  [ ] plan  [ ] code  [ ] verify  [ ] close

Query(tool,args,default,refresh?), Mutation(tool,args), Run, Reset, Do. Query/Mutation are statement-only (diagnostic if inline). Evaluator yields descriptors; DataHost{query,mutate} interface; probes exercise Run paths with a fake DataHost.
