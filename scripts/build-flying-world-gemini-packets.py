"""Build explicit, auditable text snapshots. Never inspect env vars or private files."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import shutil

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "generated-artifacts/flying-world-gemini"
PUBLIC = ROOT / "artifacts/awl-suite/public/source-packets"
APP = "artifacts/awl-suite"
SKY = f"{APP}/public/cosmodial"
FW = f"{APP}/src/pages/flying-world"
GRAHAM = f"{APP}/src/pages/surface-editor"
NOW = datetime.now(timezone.utc).isoformat()
NAMES = [
    "Details-Audio.txt",
    "Details-Star-Map.txt",
    "Details-Flying-World-Integration.txt",
    "Sun-Moon-and-Rain-Brief.txt",
]
TITLES = ["Details Audio", "Details Star Map", "Details Flying World Integration", "Sun moon and rain — Brief"]


def glob_files(folder, patterns):
    return sorted({
        str(p.relative_to(ROOT))
        for pattern in patterns
        for p in (ROOT / folder).rglob(pattern)
        if p.is_file() and "node_modules" not in p.parts and "dist" not in p.parts
    })


audio = glob_files(f"{APP}/src/audio", ["*.ts", "*.md", "LICENSE*"])
audio += glob_files("lib/zzfxmod-soundbank/src", ["*.ts"])
audio += [
    "lib/zzfxmod-soundbank/package.json",
    f"{GRAHAM}/SurfaceRenderer.ts", f"{GRAHAM}/scenePhysics.ts",
    f"{GRAHAM}/polyhedronPhysics.ts", f"{GRAHAM}/sceneVolume.ts",
    f"{GRAHAM}/theaterObjectScale.ts",
]
star = [
    f for f in glob_files(f"{SKY}/js", ["*.js"])
    if "/vendor/" not in f
]
star += glob_files(f"{SKY}/css", ["*.css"])
star += [
    f"{SKY}/{name}" for name in
    ["index.html", "package.json", "LICENSE", "ATTRIBUTION.md", "UPSTREAM.md", "README.md", "sw.js"]
]
star += glob_files(f"{SKY}/tests", ["*.js"])
integration = glob_files(FW, ["*.ts", "*.tsx", "*.css"])
integration += glob_files(f"{APP}/src/shared", ["giraffeMode.ts", "GiraffeBadge.tsx"])
integration += [
    f"{APP}/package.json", f"{APP}/vite.config.ts", f"{APP}/tsconfig.json",
    "pnpm-workspace.yaml", "package.json",
    f"{GRAHAM}/polyhedronAdapter.ts", f"{GRAHAM}/space-filling.ts",
    f"{APP}/src/space-filling-solids.ts",
    ".local/briefs/flying-world-sun-moon-rain.md",
]

BRIEFS = [
"""PURPOSE: Review and work on Flying World sound, with relevant Graham Bell context.
This file contains complete shared audio modules, tests, the ZZFXMOD soundbank,
and selected Graham Bell renderer/physics context. The Flying World trigger,
input-unlock, and settings call sites are in the COMPLETE index.tsx and
FlyingWorldEngine.ts in Details-Flying-World-Integration.txt; do not invent them.
The checked Graham Bell renderer/physics code is contextual geometry/contact
code, not evidence that Graham Bell has an independent audio synthesizer.
Flying World currently uses suiteAudio and triggers an impact-soft sound.
Inspect actual code before making a more specific sound design proposal: new
sound behavior has not been specified in this handoff.
Retain mobile/iPad audio-gesture requirements and voice/resource cleanup.
Check silence recovery, rapid sounds, clipping, tails and mixing where relevant.
Do not change sky or weather from assumptions: see the other two packets.
""",
"""PURPOSE: Reuse the original Cosmodial star app, including its visual treatment.
Contains ALL non-vendor JavaScript under js/, HTML/CSS, upstream attribution,
and tests. Large catalogs, textures, and bundled third-party libraries are
OMITTED and inventoried below with file paths, sizes, and hashes.
The user's immediate visual interest is daytime and sunrise, the existing Sun
animation, sky gradations, and a real crescent Moon.
Preserve upstream source/attribution; do not replace it with a generic star sky.
Reference the vendor interfaces as used by this source; do not reimplement
astronomy-engine or paste the star catalog into a response.
Flying World's current wrapper and rendering pipeline are in
Details-Flying-World-Integration.txt. The original star app is more complete
than that wrapper; do not assume every original feature is already integrated.
""",
"""PURPOSE: Connect Flying World to the astronomical sky and plan coherent rain.
Contains the COMPLETE Flying World TypeScript/TSX/CSS and tests, shared quality
controls, configuration, selected Graham Bell geometry bridges, and the full
saved 'Sun moon and rain' brief at the end.
This snapshot includes the astronomical Sun, sky, textured Moon and naked-eye
planets integration, shared observer/time, lightweight reflection approximation,
and Sun/Moon debug preview controls. See celestialModel.ts, celestialRenderer.ts,
CelestialControls.tsx and their FlyingWorldEngine.ts call sites. The original
discussion brief at the end predates this implementation: do not mistake planned
weather features for completed code. VERIFY THE INCLUDED SOURCE before edits.
The default is Knoxville and live computer time, with optional manual previews.
Actual Knoxville solar noon is not directly overhead or always clock noon.
Keep shadows/fog/daylight coherent; no below-ground direct sunlight.
Later: coherent, stable procedural SDF rain streaks, depth-aware where feasible,
then shared world-space cloud/rain coverage. Avoid assuming SDF always means fast.
Read the final saved brief for sequence, tests, deferrals and unresolved choices.
The shared audio implementation is in Details-Audio.txt; original astronomical
and sky appearance code is in Details-Star-Map.txt.
Terrain datasets, textures, images, and generic unrelated Suite UI are omitted.
This is a source-review/editing snapshot, NOT a standalone runnable project.
""",
"""PURPOSE: Preserve the user's complete 'Sun moon and rain' discussion brief
as its own easy-to-find fourth packet. The unabridged saved brief follows.
Related actual source is in Details-Star-Map.txt and
Details-Flying-World-Integration.txt; sound context is in Details-Audio.txt.
This is a proposal and reference, not authorization to begin implementation.
""",
]


def inventory(paths):
    return "\n".join(
        f"{path} | {(ROOT / path).stat().st_size} bytes | sha256 "
        f"{hashlib.sha256((ROOT / path).read_bytes()).hexdigest()}"
        for path in sorted(set(paths))
    )


def build(index, paths, omitted):
    paths = list(dict.fromkeys(paths))
    missing = [path for path in paths if not (ROOT / path).is_file()]
    if missing:
        raise FileNotFoundError(missing)
    header = f"""FLYING WORLD — {TITLES[index]}
Generated UTC: {NOW}
THIS FILE IS PART {index + 1} OF {len(NAMES)} RELATED HANDOFF PACKETS.

COMPANION FILES — attach these to the same Gemini conversation:
{chr(10).join(f'- {name}' for name in NAMES)}

Read the opening briefs before changing code. Each original file belongs
to the packet indicated in these inventories; request a missing dependency
rather than guessing its contents. Give exact path-labeled patches for changes.
Do not truncate or rewrite an entire large file when a focused patch suffices.
This snapshot is not a live export. Later game edits require regenerating it.
The user is handing you source for discussion/collaboration; this document alone
does NOT authorize a background build, a deployment, or unrelated work.

BRIEF
{BRIEFS[index]}
INCLUDED FILE INVENTORY
{inventory(paths)}

OMITTED REFERENCE ASSETS / DEPENDENCIES (not code included in this packet)
{inventory(omitted) if omitted else 'See companion file inventories and source import statements.'}

Third-party imports (React, Three.js, Rapier, astronomy.js, satellite.js, etc.)
remain dependencies, not expanded source unless explicitly listed above.
Environment files, secrets, private user data, node_modules, build output and
browser-saved uploads are not included. No runtime storage contents are exported.

==================== ORIGINAL SOURCE FILES ====================
"""
    chunks = [header]
    for path in paths:
        text = (ROOT / path).read_text(encoding="utf-8")
        chunks.append(f"\n\n===== BEGIN FILE: {path} =====\n{text}\n===== END FILE: {path} =====\n")
    chunks.append(f"\nEND OF {NAMES[index]}. Companion files: {', '.join(n for n in NAMES if n != NAMES[index])}\n")
    output = OUT / NAMES[index]
    output.write_text("".join(chunks), encoding="utf-8")
    shutil.copyfile(output, PUBLIC / output.name)
    return {"name": output.name, "title": TITLES[index], "bytes": output.stat().st_size,
            "sha256": hashlib.sha256(output.read_bytes()).hexdigest(), "sourceFiles": len(paths)}


OUT.mkdir(parents=True, exist_ok=True)
PUBLIC.mkdir(parents=True, exist_ok=True)
sky_omissions = glob_files(f"{SKY}/js/vendor", ["*.js"])
sky_omissions += [str(p.relative_to(ROOT)) for folder in ["data", "images"]
                  for p in (ROOT / SKY / folder).rglob("*") if p.is_file()]
terrain = [str(p.relative_to(ROOT)) for p in (ROOT / FW / "terrain-data").rglob("*") if p.is_file()]
graham_omissions = glob_files(f"{GRAHAM}/vendor", ["*.js"])
packets = [
    build(0, audio, graham_omissions),
    build(1, star, sky_omissions),
    build(2, integration, terrain + graham_omissions),
    build(3, [".local/briefs/flying-world-sun-moon-rain.md"], []),
]
manifest = {"generatedAt": NOW, "packets": packets}
for dest in [OUT, PUBLIC]:
    (dest / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
print(json.dumps(manifest, indent=2))
