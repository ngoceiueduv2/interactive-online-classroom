import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { cp } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const output = fileURLToPath(
  new URL("../server/ILW.Api/wwwroot", import.meta.url),
);
const resources = fileURLToPath(
  new URL("./node_modules/pdfjs-dist/", import.meta.url),
);
let resourceOutput = output;

export default defineConfig({
  plugins: [
    react(),
    {
      name: "pdf-resources",
      apply: "build",
      configResolved(config) {
        resourceOutput = resolve(config.root, config.build.outDir);
      },
      async closeBundle() {
        await Promise.all(
          ["cmaps", "standard_fonts", "wasm", "iccs"].map((folder) =>
            cp(
              join(resources, folder),
              join(resourceOutput, "pdf-resources", folder),
              {
                recursive: true,
              },
            ),
          ),
        );
      },
    },
  ],
  build: { outDir: output, emptyOutDir: true },
});
