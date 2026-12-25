// The ES2023 lib has no timers; vitest (Node) provides this one to the ported streaming test.
declare const performance: { now(): number };
