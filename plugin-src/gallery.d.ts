// Built by scripts/build.mjs from gallery/*.ui: example name → source.
declare module "virtual:gallery" {
  const gallery: Readonly<Record<string, string>>;
  export default gallery;
}
