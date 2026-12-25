// The dev group: one lazy chunk (registered in ../lazy.tsx). Renderers read tool output
// through the domain parsers in ../../parsers, which only this chunk imports.
export { Tests, Logs, StackTrace } from "./tests";
export { Json } from "./json";
export { Findings, Coverage, Dependencies } from "./findings";
export { Pipeline, Benchmark, Waterfall, Treemap } from "./perf";
