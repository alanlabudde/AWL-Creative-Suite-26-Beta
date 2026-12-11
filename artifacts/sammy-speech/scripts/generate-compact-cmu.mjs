import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dictionary } from "cmu-pronouncing-dictionary";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const dataDirectory = path.resolve(scriptDirectory, "../src/phonemes/data");
const ranksPath = path.join(dataDirectory, "cmu-common-word-ranks.json");
const outputPath = path.join(dataDirectory, "cmu-compact.json");
const ranks = JSON.parse(fs.readFileSync(ranksPath, "utf8"));
const compact = Object.fromEntries(
  ranks.flatMap((word) => dictionary[word] ? [[word, dictionary[word]]] : []),
);

fs.writeFileSync(outputPath, `${JSON.stringify(compact)}\n`);
console.log(`Wrote ${Object.keys(compact).length} CMU entries (${fs.statSync(outputPath).size} bytes).`);
