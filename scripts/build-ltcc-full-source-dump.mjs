import ts from 'typescript';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const workspaceRoot = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const appRoot = join(workspaceRoot, 'artifacts/awl-suite');
const sourceRoot = join(appRoot, 'src');
const outputRoot = join(appRoot, 'public/ltcc-full-source-dump');
const targetPartBytes = 720 * 1024;
const allowedExtensions = new Set([
  '.cjs', '.css', '.html', '.js', '.json', '.jsx', '.mjs', '.md', '.sass',
  '.scss', '.svg', '.txt', '.ts', '.tsx', '.xml', '.yaml', '.yml',
]);
const blockedPathPattern = /(^|[/\\])(?:\.env(?:\.[^/\\]*)?|\.git|\.local|\.agents|node_modules|secrets?)([/\\]|$)/i;
const credentialPattern = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}/;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const toPosix = value => value.split(sep).join('/');

function readCompilerOptions() {
  const configPath = join(appRoot, 'tsconfig.json');
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) {
    throw new Error(ts.flattenDiagnosticMessageText(configFile.error.messageText, '\n'));
  }
  return ts.parseJsonConfigFileContent(configFile.config, ts.sys, dirname(configPath)).options;
}

const compilerOptions = readCompilerOptions();

function isAllowedSourcePath(path) {
  const local = relative(workspaceRoot, path);
  if (local.startsWith('..') || isAbsoluteOutsideWorkspace(path)) return false;
  if (blockedPathPattern.test(local) || !allowedExtensions.has(extname(path).toLowerCase())) return false;
  return true;
}

function isAbsoluteOutsideWorkspace(path) {
  const local = relative(workspaceRoot, path);
  return local === '..' || local.startsWith(`..${sep}`) || local.startsWith('/');
}

function resolveImport(specifier, importer) {
  const cleanSpecifier = specifier.replace(/[?#].*$/, '');
  const resolved = ts.resolveModuleName(
    cleanSpecifier,
    importer,
    compilerOptions,
    ts.sys,
  ).resolvedModule?.resolvedFileName;
  if (resolved && isAllowedSourcePath(resolve(resolved))) return realpathSync(resolved);

  const baseCandidates = [];
  if (cleanSpecifier.startsWith('@/')) {
    baseCandidates.push(join(sourceRoot, cleanSpecifier.slice(2)));
  } else if (cleanSpecifier.startsWith('@shared/')) {
    baseCandidates.push(join(workspaceRoot, 'lib/awl-shared/src', cleanSpecifier.slice('@shared/'.length)));
  } else if (cleanSpecifier.startsWith('.')) {
    baseCandidates.push(resolve(dirname(importer), cleanSpecifier));
  }

  const suffixes = ['', ...[...allowedExtensions].map(extension => extension), ...[...allowedExtensions].map(extension => `/index${extension}`)];
  for (const base of baseCandidates) {
    for (const suffix of suffixes) {
      const candidate = `${base}${suffix}`;
      if (existsSync(candidate) && statSync(candidate).isFile() && isAllowedSourcePath(candidate)) {
        return realpathSync(candidate);
      }
    }
  }
  return null;
}

function getImportedSpecifiers(path, content) {
  const sourceFile = ts.createSourceFile(path, content, ts.ScriptTarget.Latest, true);
  const specifiers = new Set();
  const addLiteral = node => {
    if (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) {
      specifiers.add(node.text);
    }
  };

  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      addLiteral(node.moduleSpecifier);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      addLiteral(node.argument.literal);
    } else if (
      ts.isCallExpression(node)
      && node.expression.kind === ts.SyntaxKind.ImportKeyword
      && node.arguments.length === 1
    ) {
      addLiteral(node.arguments[0]);
    } else if (
      ts.isCallExpression(node)
      && ts.isIdentifier(node.expression)
      && node.expression.text === 'require'
      && node.arguments.length === 1
    ) {
      addLiteral(node.arguments[0]);
    } else if (
      ts.isNewExpression(node)
      && ts.isIdentifier(node.expression)
      && node.expression.text === 'URL'
      && node.arguments?.length
    ) {
      addLiteral(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return [...specifiers];
}

function walkFiles(directory) {
  if (!existsSync(directory)) return [];
  const results = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) results.push(...walkFiles(path));
    else if (entry.isFile() && isAllowedSourcePath(path)) results.push(realpathSync(path));
  }
  return results;
}

function sortAlphabetically(values, getText = value => value) {
  return values.sort((a, b) => {
    const left = getText(a).toLowerCase();
    const right = getText(b).toLowerCase();
    return left < right ? -1 : left > right ? 1 : getText(a) < getText(b) ? -1 : getText(a) > getText(b) ? 1 : 0;
  });
}

const roots = [
  join(sourceRoot, 'pages/app-6.tsx'),
  join(sourceRoot, 'pages/conway-way.tsx'),
  ...walkFiles(join(sourceRoot, 'pages/app6')),
  ...walkFiles(join(sourceRoot, 'lib/ltcc')),
  ...walkFiles(join(sourceRoot, 'lib/conway-way')),
  join(appRoot, 'package.json'),
  join(appRoot, 'tsconfig.json'),
  join(appRoot, 'vite.config.ts'),
].filter(path => existsSync(path) && isAllowedSourcePath(path));

const included = new Map();
const pending = [...new Set(roots.map(path => realpathSync(path)))];
while (pending.length) {
  const path = pending.pop();
  if (included.has(path)) continue;
  const bytes = readFileSync(path);
  if (bytes.includes(0)) continue;
  const content = bytes.toString('utf8');
  const relativePath = toPosix(relative(workspaceRoot, path));
  if (credentialPattern.test(content)) {
    throw new Error(`Refusing to include credential-shaped content from ${relativePath}.`);
  }
  included.set(path, { path: relativePath, bytes, content });
  for (const specifier of getImportedSpecifiers(path, content)) {
    const importedPath = resolveImport(specifier, path);
    if (importedPath && !included.has(importedPath)) pending.push(importedPath);
  }
}

const files = sortAlphabetically([...included.values()], file => file.path);
const sourceBytes = files.reduce((sum, file) => sum + file.bytes.length, 0);
const missingPartsPath = join(workspaceRoot, 'ltcc-missing-parts.txt');
if (!existsSync(missingPartsPath)) throw new Error('ltcc-missing-parts.txt is missing.');
const missingPartsBytes = readFileSync(missingPartsPath);
const geminiBrief = [
  '# Chaotic Pendulums and Conway: debugging brief',
  '',
  '## Goal',
  'Trace and fix the torus-topology failure when hand-drawn Chaotic Pendulums paths enter Conway LTCC. Use the complete source parts in this Shit Box. Do not send anything to an external service automatically.',
  '',
  '## Reproduction and observed result',
  '- The user draws two circles/curved loops in the 600 by 600 Chaotic Pendulums tile, then opens Conway LTCC.',
  '- The Conway overlay shows long horizontal lines spanning the tile. The user identifies these as classic torus seam/wrap artifacts, not intended drawing strokes.',
  '- Circle closure can be accidental. A small endpoint gap should not be silently joined; preserve open curves and S-shaped strokes.',
  '- The user wants the negative space to become a real Conway face, including holes and shared boundaries, rather than a renderer-only background mask.',
  '',
  '## Debug snapshot supplied by the user',
  '- Frame: 600 by 600; 6 strokes; 480 source points.',
  '- Simplification: 500% reduction, 50% detail, 12.6 px tolerance; endpoint join setting 2%.',
  '- Prepared packet: 220 segments and 5 supplied polygons.',
  '- Source graph: 217 vertices, 218 edges, 3 faces.',
  '- LTCC source mesh: 212 vertices, 1,168 half-edges, 1 face.',
  '- Result: 928 vertices, 1,841 half-edges, 346 faces.',
  '- Torus seam report: 1 paired, 0 unmatched. Build completed in 489 ms with no reported error.',
  '- These are values from one screenshot, not proof that each count describes the same topology stage. Trace the actual code and explain the 3-face to 1-face change.',
  '',
  '## User priorities',
  '- Fix the visible torus seam lines and preserve the intended faces before adding new Conway features.',
  '- The Chaotic Pendulums simplification slider has flickered and behaved unpredictably. The user has considered removing it; inspect its role and remove it only if that is the correct fix. Do not add competing sliders or slider echo loops.',
  '- The user wants Conway to work directly with the Chaotic Pendulums drawing and its current settings, rather than relying on a fragile send-to-Conway copy. Keep changes focused; avoid unrelated pendulum physics and gravity work.',
  '- Keep the full-resolution vector strokes authoritative. Simplification must derive from the retained master, not from the previous reduced result.',
  '- Keep open strokes open. Offer explicit gap closure only for a clear, near-closed loop; never silently close an ambiguous path.',
  '- Treat negative space, including a region with circular holes, as actual topology that Conway can transform. Do not substitute a visual mask for Conway geometry.',
  '',
  '## Work requested',
  '1. Trace the full path from recorded strokes through simplification, endpoint handling, periodic preparation, graph construction, LTCC bridge, seam pairing/normalization, operators, and SVG rendering.',
  '2. Identify the exact stage that creates the horizontal spans and the exact reason face topology changes from the reported 3 source faces to 1 LTCC source face.',
  '3. Make the smallest safe code fix so seam-crossing edges wrap as paired opposite-edge fragments without visible tile-spanning connector lines, while retaining distinct faces, holes, and shared boundaries.',
  '4. Address the slider feedback loop only as needed to make the source stable; preserve one authoritative setting and prevent stale rebuilds from replacing the current result.',
  '5. Add focused regression tests for the two-loop torus drawing, seam-crossing edges, face preservation, open curves, and repeated drawing without restarting the browser.',
  '6. Run the relevant tests and build. Clearly state what was verified in code and what still needs an iPad visual check. Do not stop at a generic plan or claim a visual fix without seeing it.',
  '',
  '## Scope',
  'Work only on Chaotic Pendulums, Conway Way/LTCC, and their shared drawing/torus code. Preserve unrelated app behavior. Do not add packages or create background tasks.',
].join('\n');

function makeFileBlock(file) {
  const header = `===== BEGIN FILE: ${file.path} (${file.bytes.length} bytes) =====\n`;
  const footer = `\n===== END FILE: ${file.path} =====\n\n`;
  return `${header}${file.content}${file.content.endsWith('\n') ? '' : '\n'}${footer}`;
}

const parts = [];
const filePartIndexes = new Map();
let currentPart = { blocks: [], files: [], bytes: 0 };

function addBlock(block, filePath, partIndex) {
  currentPart.blocks.push(block);
  currentPart.bytes += Buffer.byteLength(block, 'utf8');
  if (!currentPart.files.includes(filePath)) currentPart.files.push(filePath);
  const indexes = filePartIndexes.get(filePath) ?? [];
  if (!indexes.includes(partIndex + 1)) indexes.push(partIndex + 1);
  filePartIndexes.set(filePath, indexes);
}

for (const file of files) {
  const block = makeFileBlock(file);
  const blockBytes = Buffer.byteLength(block, 'utf8');
  if (currentPart.bytes + blockBytes > targetPartBytes) {
    if (currentPart.blocks.length) parts.push(currentPart);
    currentPart = { blocks: [], files: [], bytes: 0 };
  }
  addBlock(block, file.path, parts.length);
}
if (currentPart.blocks.length) parts.push(currentPart);

rmSync(outputRoot, { recursive: true, force: true });
mkdirSync(outputRoot, { recursive: true });
const manifest = {
  targetPartBytes,
  totalSourceFiles: files.length,
  totalSourceBytes: sourceBytes,
  brief: {
    name: 'gemini-brief.md',
    bytes: Buffer.byteLength(geminiBrief, 'utf8'),
    sha256: hash(Buffer.from(geminiBrief, 'utf8')),
  },
  missingParts: {
    name: 'ltcc-missing-parts.txt',
    bytes: missingPartsBytes.length,
    sha256: hash(missingPartsBytes),
  },
  parts: [],
  files: [],
};

parts.forEach((part, index) => {
  const number = String(index + 1).padStart(2, '0');
  const name = `source-part-${number}.txt`;
  const bytes = Buffer.from(part.blocks.join(''), 'utf8');
  const paths = [...part.files];
  writeFileSync(join(outputRoot, name), bytes);
  manifest.parts.push({
    name,
    bytes: bytes.length,
    sha256: hash(bytes),
    files: paths,
  });
  for (const path of paths) manifest.files.push({ path, part: index + 1 });
});
writeFileSync(join(outputRoot, manifest.brief.name), geminiBrief);
copyFileSync(missingPartsPath, join(outputRoot, manifest.missingParts.name));
manifest.files = sortAlphabetically(manifest.files, file => file.path).map(file => {
  const source = included.get(resolve(workspaceRoot, file.path)).bytes;
  return {
    path: file.path,
    bytes: source.length,
    sha256: hash(source),
    parts: filePartIndexes.get(file.path) ?? [],
  };
});
writeFileSync(join(outputRoot, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

console.log(
  `Full source dump: ${manifest.totalSourceFiles} files, ${Math.ceil(sourceBytes / 1024)} KB; `
  + manifest.parts.map((part, index) => `part ${index + 1}: ${Math.ceil(part.bytes / 1024)} KB`).join('; '),
);
