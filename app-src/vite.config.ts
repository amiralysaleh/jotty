import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function walk(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out;
}

/** بعد از ساخت، sw.js را با فهرست کامل دارایی‌های build (فونت‌ها، آیکون‌ها، WASM و…) می‌نویسد */
function jottyServiceWorker(): Plugin {
  return {
    name: "jotty-service-worker",
    apply: "build",
    closeBundle() {
      const outDir = path.resolve(__dirname, "dist");
      const template = fs.readFileSync(path.resolve(__dirname, "sw.template.js"), "utf8");
      const files = walk(outDir).filter((f) => f !== "sw.js");
      const include = files.filter(
        (f) =>
          f === "index.html" ||
          f === "manifest.json" ||
          f.startsWith("assets/") ||
          f.startsWith("icons/") ||
          f.startsWith("vendor/"),
      );
      const precache = ["./", ...include.map((f) => "./" + f)];
      const sw = template
        .replace("__PRECACHE__", JSON.stringify(precache, null, 2))
        .replace("__VERSION__", "2.1.0");
      fs.writeFileSync(path.join(outDir, "sw.js"), sw);
      console.log(`[jotty-sw] precache ${precache.length} files`);
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss(), jottyServiceWorker()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2020",
    chunkSizeWarningLimit: 2500,
  },
});
