import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const output = fileURLToPath(
  new URL("../server/ILW.Api/wwwroot", import.meta.url),
);
const resources = fileURLToPath(
  new URL("./node_modules/pdfjs-dist/", import.meta.url),
);

export default defineConfig({
  plugins: [
    react(),
    {
      name: "pdf-resources",
      apply: "build",
      async closeBundle() {
        await Promise.all(
          ["cmaps", "standard_fonts", "wasm", "iccs"].map((folder) =>
            cp(join(resources, folder), join(output, "pdf-resources", folder), {
              recursive: true,
            }),
          ),
        );
      },
    },
  ],
  build: { outDir: output, emptyOutDir: true },
});
