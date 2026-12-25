# 01-lang-port

Status: [x] spec  [x] plan  [x] code  [x] verify  [x] close

Copy bb-plugin-genui core/{lexer,parser,ast,diagnostics,types,validate,evaluate,streaming,probe,index}.ts + tests into packages/lang; move the component table out to packages/catalog. Strip BB-only code. Domain parsers (junit, coverage, findings…) stay for phases 7/8. Gate: ported tests pass with only import-path changes.
