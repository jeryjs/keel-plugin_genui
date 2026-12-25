// Vite/vitest `?raw` imports (tests only): the file's text.
declare module "*.html?raw" {
  const text: string;
  export default text;
}
