// Writes the site to dist/. It uses only files in this repository, so the same
// commit always builds the same site.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { pages } from "../src/pages.ts";

const files = pages(JSON.parse(readFileSync("data/snapshot.json", "utf8")));
rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");
cpSync("site", "dist", { recursive: true });
for (const [name, content] of files) writeFileSync(`dist/${name}`, content);
console.log(`dist/: ${files.size} pages`);
