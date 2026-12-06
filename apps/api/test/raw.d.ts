// Vite's ?raw imports (a file's contents as a string), used to test the preview seed.
declare module "*?raw" {
  const content: string;
  export default content;
}
