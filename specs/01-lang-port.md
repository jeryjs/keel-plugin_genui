# 01-lang-port

Status: [ ] spec  [ ] plan  [ ] code  [ ] verify  [ ] close

Copy .references/bb-plugin-genui/core/{lexer,parser,ast,diagnostics,types,validate,evaluate,streaming,probe,index,catalog}.ts + their tests into packages/lang. Strip bb-specific imports. Leave domain parsers (junit, coverage…) for phase 7. Gate: ported tests pass unchanged except import paths.
