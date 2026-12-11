import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const appDirectory = fileURLToPath(new URL(".", import.meta.url));
const rawPort = Number(process.env.PORT ?? 5173);
const basePath = process.env.BASE_PATH ?? "/";
const packetPath = fileURLToPath(new URL("../../generated-artifacts/SAMMY-code-for-Gemini.md", import.meta.url));
const basePrefix = `/${basePath.split("/").filter(Boolean).join("/")}`;
const packetRoutes = new Set([
  "/sammy-code-download",
  `${basePrefix}/sammy-code-download`,
]);

if (!Number.isInteger(rawPort) || rawPort <= 0 || rawPort > 65_535) {
  throw new Error(`Invalid PORT value: "${process.env.PORT}"`);
}

export default defineConfig({
  root: appDirectory,
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "sammy-source-download",
      apply: "serve",
      configureServer(server) {
        const downloadPacket = async (
          _request: IncomingMessage,
          response: ServerResponse,
          next: (error?: Error) => void,
        ) => {
          try {
            const packet = await readFile(packetPath);
            response.statusCode = 200;
            response.setHeader("Content-Type", "text/markdown; charset=utf-8");
            response.setHeader("Content-Disposition", 'attachment; filename="SAMMY-code-for-Gemini.md"');
            response.setHeader("Content-Length", packet.byteLength);
            response.setHeader("Cache-Control", "no-store");
            response.end(packet);
          } catch {
            next();
          }
        };
        for (const route of packetRoutes) server.middlewares.use(route, downloadPacket);
      },
    },
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
    dedupe: ["react", "react-dom"],
  },
  build: {
    outDir: fileURLToPath(new URL("./dist/public", import.meta.url)),
    emptyOutDir: true,
  },
  server: {
    port: rawPort,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
  },
  preview: {
    port: rawPort,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
