import { readFileSync } from "node:fs";
import { Script } from "node:vm";

// Execute the same independent scripts, in the same order, as index.html.
// No automatic startup here. Each test supplies its own DOM and storage.
const root = new URL("../../", import.meta.url);
const html = readFileSync(new URL("index.html", root), "utf8");
export const journalFiles = [...html.matchAll(/<script\s+src="\.\/(assets\/journal\/[\w-]+\.js)(?:\?[^"]*)?"\s+defer>/g)]
  .map(([, file]) => file);
const scripts = journalFiles.map(filename =>
  new Script(readFileSync(new URL(filename, root), "utf8"), { filename })
);

export function loadJournal(context) {
  for (const script of scripts) script.runInContext(context);
}
