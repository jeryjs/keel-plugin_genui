// Links plugin/ into Keel's plugin dir so a rebuild + browser refresh picks up changes.
import { existsSync, lstatSync, rmSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const target = join(process.env.KEEL_DATA_DIR ?? join(homedir(), ".keel"), "plugins", "genui");
const source = resolve("plugin");
if (existsSync(target) || lstatSync(target, { throwIfNoEntry: false })) rmSync(target, { recursive: true, force: true });
symlinkSync(source, target, "junction");
console.log(`linked ${target} -> ${source}`);
