import { defineConfig } from "vite";

export default defineConfig({
  build: {
    rolldownOptions: {
      input: {
        main: "src/main.ts",
      },
      output: {
        entryFileNames: "[name].js",
        format: "iife",
      },
    },
    target: "esnext",
    emptyOutDir: true,
  },
});
