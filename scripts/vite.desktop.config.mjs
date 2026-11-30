import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import fs from "node:fs";
export default defineConfig({
  plugins: [
    ...(process.env.VIA_2D_ONLY === "1" ? [{
      name: "verify-2d-only",
      generateBundle(_, bundle) {
        const forbidden = /(?:components\/three-fiber\/|node_modules\/@react-three\/|node_modules\/@react-spring\/three\/|node_modules\/three\/|three\/examples\/jsm\/loaders\/(?:GLTF|DRACO)Loader)/;
        for (const chunk of Object.values(bundle)) {
          if (chunk.type === "chunk") for (const [id, info] of Object.entries(chunk.modules)) {
            if (info.renderedLength && forbidden.test(id)) this.error("3D runtime retained in 2D build: " + id);
          }
          if (chunk.fileName.endsWith(".glb")) this.error("3D model retained in 2D build");
        }
        console.log("Verified 2D module graph: no scene modules, React Three runtime, WebGL renderer, or GLTF/Draco loader.");
      },
      writeBundle(options) {
        let removed = 0;
        const visit = dir => {
          for (const item of fs.readdirSync(dir, {withFileTypes: true})) {
            const full = path.join(dir, item.name);
            if (item.isDirectory()) visit(full);
            else if (/\.(?:glb|gltf)$/.test(item.name)) { fs.unlinkSync(full); removed++; }
          }
        };
        visit(options.dir || path.resolve("dist"));
        console.log(`Verified 2D output; removed ${removed} unused public model assets.`);
      },
    }] : []),
    react(),
    ...(process.env.VIA_2D_ONLY === "1" ? [{
      name: "verify-lazy-panels",
      generateBundle(_, bundle) {
        const panel = /\/src\/components\/(?:panes\/(?:design|settings|debug|hid-console|test)|n-links\/keyboard\/(?:test|design))\.tsx$/;
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== "chunk" || !chunk.isEntry) continue;
          for (const [id, info] of Object.entries(chunk.modules)) {
            if (info.renderedLength && panel.test(id)) this.error("Secondary panel retained in entry chunk: " + id);
          }
        }
        console.log("Verified lazy panels: secondary panel modules excluded from the entry chunk.");
      },
    }] : []),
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
