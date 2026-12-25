// Vite's import.meta.glob, for tests that read gallery files (no vite/client types in this package).
interface ImportMeta {
  glob<T = unknown>(pattern: string, options: { query: "?raw"; import: "default"; eager: true }): Record<string, T>;
}
