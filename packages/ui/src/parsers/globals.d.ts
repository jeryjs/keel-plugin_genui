// The WHATWG URL class (an ES runtime global in browsers, Node and workers), which
// two parsers use only to split a string into parts. This project has no DOM lib on
// purpose, so the parsers can't reach document, fetch or other browser globals.
declare class URL {
  constructor(url: string, base?: string | URL);
  readonly href: string;
  readonly origin: string;
  readonly protocol: string;
  readonly host: string;
  readonly hostname: string;
  readonly port: string;
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
  readonly searchParams: { get(name: string): string | null; has(name: string): boolean };
  toString(): string;
}
