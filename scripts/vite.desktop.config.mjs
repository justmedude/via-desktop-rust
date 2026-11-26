import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import fs from "node:fs";
export default defineConfig({
  plugins: [
    react(),
    {
      name: "definition-hash",
      transformIndexHtml: {
        order: "pre",
        handler(html) {
          return html.replace(
            "<%-hash%>",
            fs.readFileSync("public/definitions/hash.json", "utf8"),
          );
        },
      },
    },
  ],
  assetsInclude: ["**/*.glb"],
  resolve: {
    alias: { src: path.resolve("src"), assets: path.resolve("src/assets") },
  },
});
