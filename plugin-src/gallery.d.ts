// Built by scripts/build.mjs: gallery/*.ui (example name → source) and gallery/apps/*.html.
declare module "virtual:gallery" {
  const gallery: Readonly<Record<string, string>>;
  export const apps: Readonly<Record<string, string>>;
  export default gallery;
}
