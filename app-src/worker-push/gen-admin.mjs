/* Generates admin-page.js (an ES module exporting the admin HTML as a string)
 * from the source file admin.html, so the Worker can serve it without any
 * runtime file access. Run after editing admin.html:
 *
 *   node app-src/worker-push/gen-admin.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(dir, "admin.html"), "utf8");
const escaped = html.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
const out = `/* AUTO-GENERATED from admin.html by gen-admin.mjs — do not edit directly. */
export const ADMIN_HTML = \`${escaped}\`;
`;
fs.writeFileSync(path.join(dir, "admin-page.js"), out);
console.log(`[jotty-admin] admin-page.js written (${html.length} chars)`);
