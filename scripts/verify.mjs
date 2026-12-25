// Golden corpus + probe sweep over gallery/**/*.ui. Grows with phases 1 and 6.
import { readdirSync } from "node:fs";
const files = readdirSync("gallery", { recursive: true }).filter((f) => String(f).endsWith(".ui"));
console.log(`verify: ${files.length} gallery examples (checks arrive in phase 1)`);
