// The one Node API the ported tests use (fixture reads); no @types/node in this repo.
declare module "node:fs" {
  export function readFileSync(path: URL | string, encoding: "utf8"): string;
}
interface ImportMeta {
  readonly url: string;
}
declare const performance: { now(): number };
