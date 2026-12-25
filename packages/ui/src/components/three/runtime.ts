// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/runtime.ts (AssetBytes only).
/** A scene asset (model, environment, texture) read for the GPU chunk. */
export type AssetBytes = { readonly ok: true; readonly bytes: ArrayBuffer; readonly type: string } | { readonly ok: false; readonly error: string };
