import type { Express } from "express";
import { createServer, type Server } from "http";
import fs from "fs";
import path from "path";
import { presetSchema } from "@workspace/awl-shared/schema";
import { registerPackingSolverRoutes } from "../packing-solver/routes";

// ── Bounded in-memory map helper ──────────────────────────────────────────────
// All in-process security maps are capped so they cannot be inflated to exhaust
// server memory. When a map is full, expired entries are pruned first; if it is
// still full after pruning, the safe default is applied (see each call site).
const MAP_MAX_SIZE = 50_000;

// ── Master-preset rate limiter (dev-only route) ───────────────────────────────
const _rateCounts = new Map<string, { count: number; resetAt: number }>();
const RATE_WINDOW_MS  = 60_000; // 1 minute
const RATE_MAX_CALLS  = 10;      // max saves per minute per IP

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = _rateCounts.get(ip);
  if (!entry || now > entry.resetAt) {
    if (!entry && _rateCounts.size >= MAP_MAX_SIZE) return false; // full → reject
    _rateCounts.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_MAX_CALLS) return false;
  entry.count++;
  return true;
}


// Maximum number of master presets stored in default-presets.json.
// Prevents unbounded file growth from repeated unique-name saves.
const MAX_MASTER_PRESETS = 200;
// Maximum allowed length for a preset name.
const MAX_PRESET_NAME_LEN = 100;

const SERVER_START_TIME = new Date().toISOString();

export async function registerRoutes(app: Express): Promise<Server> {
  registerPackingSolverRoutes(app);
  // Workspace-only, read-only link to this explicitly shared document.
  // Do not expose arbitrary file paths or publish the scratchpad with the suite.
  if (process.env.NODE_ENV !== "production") {
    app.get("/api/gemini-handoff.txt", async (_req, res) => {
      try {
        const scratchPath = path.resolve(process.cwd(), "../../Gemini handoff scratch file.txt");
        const content = await fs.promises.readFile(scratchPath, "utf8");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Content-Disposition", 'inline; filename="Gemini handoff scratch file.txt"');
        res.type("text/plain").send(content);
      } catch {
        res.status(404).type("text/plain").send("The Gemini handoff scratch file could not be opened.");
      }
    });
  }
  app.get("/api/version", (_req, res) => {
    res.json({ buildTime: SERVER_START_TIME });
  });
  // Save preset to master collection (bundled presets).
  //
  // SECURITY: This route writes to the source tree (client/public/) which only
  // affects the *next* production build — not the currently-deployed static
  // files. It therefore has no legitimate use once the app is deployed.
  // We return 404 in production to eliminate the attack surface entirely.
  //
  // In development the route is protected by:
  //   • Zod schema validation — rejects any body that doesn't match presetSchema
  //   • Name-length cap — prevents oversized strings in the JSON file
  //   • Preset-count cap — bounds total file size so later requests stay cheap
  //   • Async I/O — never blocks the event loop
  //   • In-memory rate limit — 10 saves / minute / IP
  app.post("/api/save-master-preset", async (req, res) => {
    // Disabled in production — no legitimate use case after build.
    if (process.env.NODE_ENV === "production") {
      return res.status(404).json({ error: "Not found" });
    }

    // Rate limit per caller IP.
    const ip =
      (req.headers["x-forwarded-for"] as string | undefined)
        ?.split(",")[0]
        ?.trim() ||
      req.socket.remoteAddress ||
      "unknown";
    if (!checkRateLimit(ip)) {
      return res.status(429).json({ error: "Too many requests — try again later" });
    }

    // Schema validation — rejects arbitrary JSON blobs.
    const parseResult = presetSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: "Invalid preset", details: parseResult.error });
    }
    const preset = parseResult.data;

    // Enforce name length to keep the file manageable.
    if (preset.name.length > MAX_PRESET_NAME_LEN) {
      return res.status(400).json({ error: `Preset name too long (max ${MAX_PRESET_NAME_LEN} characters)` });
    }

    try {
      const presetsPath = path.resolve(import.meta.dirname, "../../awl-suite/public/default-presets.json");

      // Async read — does not block the event loop.
      let presets: typeof preset[] = [];
      try {
        const content = await fs.promises.readFile(presetsPath, "utf-8");
        const parsed = JSON.parse(content);
        if (Array.isArray(parsed)) presets = parsed;
      } catch {
        // File absent or unreadable — start fresh.
      }

      // Upsert by name.
      const existingIndex = presets.findIndex(p => p.name === preset.name);
      if (existingIndex >= 0) {
        presets[existingIndex] = preset;
      } else {
        // Enforce hard cap on total number of presets.
        if (presets.length >= MAX_MASTER_PRESETS) {
          return res.status(400).json({
            error: `Master preset limit reached (max ${MAX_MASTER_PRESETS}). Delete some presets first.`,
          });
        }
        presets.push(preset);
      }

      // Async write — does not block the event loop.
      await fs.promises.writeFile(presetsPath, JSON.stringify(presets, null, 2));
      res.json({ success: true, message: "Master preset saved" });
    } catch (error) {
      req.log.error({ err: error }, "Failed to save master preset");
      res.status(500).json({ success: false, error: "Failed to save preset" });
    }
  });

  // ── Sitemap ──────────────────────────────────────────────────────────────
  const SITEMAP_ROUTES = [
    "/",
    "/raindrop-generator",
    "/app-2", "/app-3", "/app-4", "/app-5", "/app-6",
    "/app-7", "/app-8", "/app-9", "/app-10", "/app-11",
    "/app-12", "/app-13", "/app-14", "/app-15", "/app-16",
    "/app-17", "/app-19", "/app-20", "/app-21",
    "/app-23", "/app-24", "/app-25", "/app-26", "/app-27",
    "/app-28", "/app-29", "/app-30", "/app-31", "/app-32",
  ];

  app.get("/sitemap.xml", (req, res) => {
    // Use the incoming host so the sitemap works on any domain (dev, staging, prod).
    const proto = req.headers["x-forwarded-proto"] || req.protocol || "https";
    const host  = req.headers["x-forwarded-host"]  || req.headers.host || "localhost";
    const base  = `${proto}://${host}`;
    const today = new Date().toISOString().split("T")[0];
    const urls = SITEMAP_ROUTES.map(
      (r) =>
        `  <url><loc>${base}${r}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>${r === "/" ? "1.0" : "0.8"}</priority></url>`
    ).join("\n");
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`;
    res.set("Content-Type", "application/xml");
    res.set("Cache-Control", "public, max-age=3600");
    res.send(xml);
  });

  const httpServer = createServer(app);

  return httpServer;
}
