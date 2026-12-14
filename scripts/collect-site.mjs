// Build the same offline site for Pages and local previews using only Node.
// Classic scripts stay in HTML order so downloaded copies also work on file://.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = file => readFile(join(root, file), "utf8");

export async function collectSite(dest) {
  const html = await read("index.html");
  const pattern = /^[ \t]*<script src="\.\/(assets\/journal\/[\w-]+\.js|app\.js)\?v=([\w-]+)" defer><\/script>\n/gm;
  const scripts = [...html.matchAll(pattern)];
  const last = scripts.at(-1);
  if (scripts.length < 2 || last[1] !== "app.js" || scripts.some(script => script[2] !== last[2])) {
    throw new Error("Expected journal scripts followed by app.js with the same release");
  }
  const parts = await Promise.all(scripts.map(async ([, file]) => `// ${file}\n${await read(file)}`));
  const bundle = parts.join("\n;\n");
  new Script(bundle, { filename: "journal.js" }); // detect duplicate declarations before shipping
  const page = html.replace(pattern, (tag, file) =>
    file === "app.js" ? tag.replace("./app.js", "./generated/journal.js") : "");
  if (page.includes('<script src="./assets/journal/')) throw new Error("Unbundled journal script");

  await mkdir(dest, { recursive: true });
  for (const file of ["privacypolicy.html", "app.css", "packs.js", "manifest.webmanifest", "assets", "generated"]) {
    await cp(join(root, file), join(dest, file), {
      recursive: true,
      filter: source => !(dirname(source) === join(root, "assets/journal") && source.endsWith(".js")),
    });
  }
  await writeFile(join(dest, "generated/journal.js"), bundle);
  await writeFile(join(dest, "index.html"), page);
  await writeFile(join(dest, "service-worker.js"), "self.JOURNAL_BUNDLE = true;\n" + await read("service-worker.js"));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await collectSite(join(root, "_site"));
