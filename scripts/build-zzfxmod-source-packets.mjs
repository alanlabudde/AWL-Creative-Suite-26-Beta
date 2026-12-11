import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const app = "artifacts/awl-suite";
const sourceRoot = `${app}/src`;
const outputDirectory = join(root, app, "public/zzfxmod26-source-packets");
const requireFromRoot = createRequire(join(root, "package.json"));
const ts = requireFromRoot("typescript");
const capBytes = 2_000_000;
const codeExtensions = new Set([".ts", ".tsx", ".js", ".jsx", ".css"]);
const mapExcludedDirectories = new Set([
  ".git", ".next", ".cache", ".turbo", "build", "coverage", "dist",
  "node_modules", "public", "threelab", "vendor",
]);
const walkExcludedDirectories = new Set([
  ".git", ".next", ".cache", ".turbo", "build", "coverage", "dist", "node_modules",
]);
const binaryExtensions = new Set([
  ".7z", ".a", ".bin", ".bmp", ".class", ".dem", ".dylib", ".eot", ".exe",
  ".flac", ".gif", ".glb", ".gz", ".hgt", ".ico", ".i16", ".jpeg", ".jpg",
  ".m4a", ".mov", ".mp3", ".mp4", ".o", ".otf", ".pdf", ".png", ".rar",
  ".so", ".tar", ".tif", ".tiff", ".ttf", ".wasm", ".wav", ".webm", ".webp",
  ".woff", ".woff2", ".zip",
]);
const dataExtensions = new Set([".bin", ".csv", ".dat", ".dem", ".geojson", ".geojsonl", ".hgt", ".i16", ".json", ".jsonl", ".tsv", ".wasm"]);
const secretPath = /(^|\/)\.env(?:\.[^/]+)?$|(^|\/)[^/]+\.(?:pem|key|p12|pfx|keystore)$/i;
const referencePattern = /zzfxmod|sammy/i;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const toRelative = (absolutePath) => relative(root, absolutePath).split("\\").join("/");
const extension = (filePath) => filePath.slice(filePath.lastIndexOf(".")).toLowerCase();

function isExcludedFile(filePath) {
  const name = filePath.split(/[\\/]/).pop() ?? "";
  return secretPath.test(filePath)
    || name === "penrose-baked.ts"
    || name.endsWith(".tsbuildinfo")
    || name.endsWith(".map")
    || /(^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/i.test(filePath);
}

function shouldSkipDirectory(name, mapMode) {
  if (walkExcludedDirectories.has(name) || name === ".replit" || name === "generated-artifacts") return true;
  return mapMode && mapExcludedDirectories.has(name);
}

function walkFiles(directory, mapMode = false) {
  if (!existsSync(directory)) return [];
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const absolutePath = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!shouldSkipDirectory(entry.name, mapMode)) files.push(...walkFiles(absolutePath, mapMode));
    } else if (entry.isFile() && !isExcludedFile(absolutePath)) {
      files.push(absolutePath);
    }
  }
  return files;
}

function readBuffer(absolutePath) {
  const bytes = readFileSync(absolutePath);
  return { bytes, size: bytes.length, text: bytes.toString("utf8") };
}

function isBinary(bytes, filePath) {
  return binaryExtensions.has(extension(filePath)) || bytes.subarray(0, Math.min(bytes.length, 8192)).includes(0);
}

function isLargeData(filePath, size) {
  return size > 200_000 && dataExtensions.has(extension(filePath));
}

function compact(text, maxLength = 220) {
  const normalized = String(text ?? "").replace(/\s+/g, " ").trim();
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}…` : normalized;
}

function scriptKind(filePath) {
  switch (extension(filePath)) {
    case ".tsx": return ts.ScriptKind.TSX;
    case ".jsx": return ts.ScriptKind.JSX;
    case ".js": return ts.ScriptKind.JS;
    default: return ts.ScriptKind.TS;
  }
}

function nodeModifiers(node) {
  return ts.canHaveModifiers(node) ? ts.getModifiers(node) ?? [] : node.modifiers ?? [];
}

function hasModifier(node, kind) {
  return nodeModifiers(node).some((modifier) => modifier.kind === kind);
}

function formatTypeParameters(parameters, sourceFile) {
  return parameters?.length
    ? `<${parameters.map((parameter) => compact(parameter.getText(sourceFile), 100)).join(", ")}>`
    : "";
}

function formatParameters(parameters, sourceFile) {
  return (parameters ?? []).map((parameter) => {
    const rest = parameter.dotDotDotToken ? "..." : "";
    const optional = parameter.questionToken ? "?" : "";
    const type = parameter.type ? `: ${compact(parameter.type.getText(sourceFile), 120)}` : "";
    return `${rest}${compact(parameter.name.getText(sourceFile), 100)}${optional}${type}`;
  }).join(", ");
}

function exportedDeclarations(filePath, text) {
  if (extension(filePath) === ".css") return ["[CSS file; no JS/TS exports]"];
  const sourceFile = ts.createSourceFile(filePath, text, ts.ScriptTarget.Latest, true, scriptKind(filePath));
  const exports = [];
  const prefix = (node) => hasModifier(node, ts.SyntaxKind.DefaultKeyword) ? "export default" : "export";

  for (const node of sourceFile.statements) {
    if (ts.isFunctionDeclaration(node) && hasModifier(node, ts.SyntaxKind.ExportKeyword)) {
      const asyncPrefix = hasModifier(node, ts.SyntaxKind.AsyncKeyword) ? "async " : "";
      const name = node.name?.getText(sourceFile) ?? "default";
      const star = node.asteriskToken ? "*" : "";
      const returnType = node.type ? `: ${compact(node.type.getText(sourceFile), 180)}` : "";
      exports.push(`${prefix(node)} ${asyncPrefix}function${star} ${name}${formatTypeParameters(node.typeParameters, sourceFile)}(${formatParameters(node.parameters, sourceFile)})${returnType}`);
    } else if (
      (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)
        || ts.isEnumDeclaration(node) || ts.isModuleDeclaration(node))
      && hasModifier(node, ts.SyntaxKind.ExportKeyword)
    ) {
      const kind = ts.isClassDeclaration(node) ? "class"
        : ts.isInterfaceDeclaration(node) ? "interface"
          : ts.isTypeAliasDeclaration(node) ? "type"
            : ts.isEnumDeclaration(node) ? "enum" : "namespace";
      const name = node.name?.getText(sourceFile) ?? "default";
      const generics = "typeParameters" in node ? formatTypeParameters(node.typeParameters, sourceFile) : "";
      exports.push(`${prefix(node)} ${kind} ${name}${generics}`);
    } else if (ts.isVariableStatement(node) && hasModifier(node, ts.SyntaxKind.ExportKeyword)) {
      const flags = node.declarationList.flags;
      const kind = flags & ts.NodeFlags.Const ? "const" : flags & ts.NodeFlags.Let ? "let" : "var";
      for (const declaration of node.declarationList.declarations) {
        const name = compact(declaration.name.getText(sourceFile), 100);
        const type = declaration.type ? `: ${compact(declaration.type.getText(sourceFile), 160)}` : "";
        const initializer = declaration.initializer;
        if (initializer && (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))) {
          const returnType = initializer.type ? `: ${compact(initializer.type.getText(sourceFile), 160)}` : "";
          exports.push(`export ${kind} ${name} = (${formatParameters(initializer.parameters, sourceFile)})${returnType} [body omitted]`);
        } else {
          exports.push(`export ${kind} ${name}${type}`);
        }
      }
    } else if (ts.isExportDeclaration(node)) {
      exports.push(compact(node.getText(sourceFile), 240));
    } else if (ts.isExportAssignment(node)) {
      const expression = node.expression;
      const value = ts.isArrowFunction(expression) || ts.isFunctionExpression(expression)
        ? "[function body omitted]" : compact(expression.getText(sourceFile), 160);
      exports.push(`export ${node.isExportEquals ? "=" : "default"} ${value}`);
    }
  }
  return [...new Set(exports)].sort((a, b) => a.localeCompare(b));
}

const architectureRoots = ["artifacts/awl-suite/src", "artifacts/sammy-speech", "lib", "artifacts/api-server"];
const mapEntries = [];
for (const rootPath of architectureRoots) {
  for (const absolutePath of walkFiles(join(root, rootPath), true)) {
    if (!codeExtensions.has(extension(absolutePath))) continue;
    const { text, size } = readBuffer(absolutePath);
    const lines = exportedDeclarations(absolutePath, text);
    mapEntries.push(`--- ${toRelative(absolutePath)} (${size} bytes) ---\n${lines.length ? lines.map((line) => `  ${line}`).join("\n") : "  [no exported declarations]"}`);
  }
}
mapEntries.sort((a, b) => a.localeCompare(b));
const architectureText = [
  "SECTION 1: WHOLE-SUITE ARCHITECTURE MAP",
  "",
  `Scanned: ${architectureRoots.join(", ")}. Excluded public/, vendor/, threelab/, penrose-baked.ts, generated caches, and dependency/build directories.`,
  "Export bodies are omitted; CSS files are listed without JS/TS exports.",
  "",
  ...mapEntries,
  "",
].join("\n");

const sourceFiles = new Set();
const skippedFiles = new Map();
const addFile = (relativePath) => {
  const absolutePath = join(root, relativePath);
  if (existsSync(absolutePath)) sourceFiles.add(absolutePath);
};
const addDirectory = (relativePath) => {
  for (const absolutePath of walkFiles(join(root, relativePath))) sourceFiles.add(absolutePath);
};

for (const relativePath of ["package.json", `${app}/package.json`]) addFile(relativePath);
for (const relativePath of ["artifacts/sammy-speech", "lib", "artifacts/api-server"]) addDirectory(relativePath);
for (const relativePath of [
  `${sourceRoot}/main.tsx`,
  `${sourceRoot}/App.tsx`,
  `${sourceRoot}/index.css`,
  `${sourceRoot}/lib/routeMeta.ts`,
  `${sourceRoot}/lib/utils.ts`,
  `${sourceRoot}/components/home-button.tsx`,
  `${sourceRoot}/components/error-boundary.tsx`,
  `${sourceRoot}/components/loading-screen.tsx`,
  `${sourceRoot}/pages/home.tsx`,
  `${sourceRoot}/pages/zzfxmod26/SourceDownloads.tsx`,
  `${sourceRoot}/audio/vendor/UPSTREAM.md`,
  `${sourceRoot}/audio/types.ts`,
  `${sourceRoot}/audio/wavExport.ts`,
]) addFile(relativePath);
for (const relativePath of [`${sourceRoot}/pages/zzfxmod26`, `${sourceRoot}/audio/engine`]) addDirectory(relativePath);

for (const absolutePath of walkFiles(join(root, sourceRoot))) {
  const pathMatch = referencePattern.test(toRelative(absolutePath));
  const { bytes, size, text } = readBuffer(absolutePath);
  if (isBinary(bytes, absolutePath)) {
    if (pathMatch) skippedFiles.set(toRelative(absolutePath), size);
    continue;
  }
  if (pathMatch || referencePattern.test(text)) {
    if (isLargeData(absolutePath, size)) skippedFiles.set(toRelative(absolutePath), size);
    else sourceFiles.add(absolutePath);
  }
}

const includedFiles = [];
const sourceBlocks = [];
for (const absolutePath of [...sourceFiles].sort((a, b) => toRelative(a).localeCompare(toRelative(b)))) {
  const relativePath = toRelative(absolutePath);
  if (isExcludedFile(relativePath)) continue;
  const { bytes, size, text } = readBuffer(absolutePath);
  if (isBinary(bytes, absolutePath) || text.includes("\uFFFD") || isLargeData(absolutePath, size)) {
    skippedFiles.set(relativePath, size);
    continue;
  }
  includedFiles.push({ path: relativePath, bytes: size });
  sourceBlocks.push(`=== FILE: ${relativePath} ===\n${text}${text.endsWith("\n") ? "" : "\n"}`);
}

const sourceText = [
  "SECTION 2: FULL SOURCE CODE (ZZFXMOD26 + SAMMY + CORE SHELL)",
  "",
  ...sourceBlocks,
  "=== SECTION 2 FILE MANIFEST ===",
  ...includedFiles.map(({ path, bytes }) => `${path} (${bytes} bytes)`),
  "",
  "=== SKIPPED BINARY/LARGE DATA PATHS ===",
  ...(skippedFiles.size
    ? [...skippedFiles.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([path, bytes]) => `${path} (${bytes} bytes)`)
    : ["[none]"]),
  "",
].join("\n");

const packets = [
  { name: "AWLCS-architecture-map.txt", title: "Whole-suite architecture map", text: architectureText },
  { name: "ZZFXMOD26-and-SAMMY-source.txt", title: "ZZFXMOD26 and SAMMY source", text: sourceText },
];
const manifest = {
  packets: packets.map(({ name, title, text }) => {
    const bytes = Buffer.from(text, "utf8");
    return { name, title, bytes: bytes.length, sha256: hash(bytes) };
  }),
};
const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
const totalBytes = packets.reduce((total, packet) => total + Buffer.byteLength(packet.text, "utf8"), 0)
  + Buffer.byteLength(manifestText, "utf8");
if (totalBytes >= capBytes) {
  throw new Error(`Source packets would be ${totalBytes} bytes; refusing to publish exports at or above the 2 MB limit.`);
}

mkdirSync(outputDirectory, { recursive: true });
function writeIfChanged(filePath, content) {
  if (existsSync(filePath) && readFileSync(filePath, "utf8") === content) return;
  writeFileSync(filePath, content);
}
for (const packet of packets) writeIfChanged(join(outputDirectory, packet.name), packet.text);
writeIfChanged(join(outputDirectory, "manifest.json"), manifestText);
console.log(`ZZFXMOD26/SAMMY source downloads: ${packets.map(({ name, text }) => `${name} ${(Buffer.byteLength(text, "utf8") / 1_000_000).toFixed(3)} MB`).join("; ")}; total ${(totalBytes / 1_000_000).toFixed(3)} MB.`);
