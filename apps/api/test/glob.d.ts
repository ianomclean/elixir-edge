// Vite's import.meta.glob, used to read every fixture file as text in the workerd test runtime.
interface ImportMeta {
  glob(
    pattern: string,
    options: { query: "?raw"; import: "default"; eager: true },
  ): Record<string, string>;
}
