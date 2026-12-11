import path from 'path';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import runtimeErrorOverlay from '@replit/vite-plugin-runtime-error-modal';

const rawPort = process.env.PORT;

if (!rawPort) {
  throw new Error(
    'PORT environment variable is required but was not provided.',
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = process.env.BASE_PATH;

if (!basePath) {
  throw new Error(
    'BASE_PATH environment variable is required but was not provided.',
  );
}

const normalizedBasePath = basePath.endsWith('/') ? basePath : `${basePath}/`;
const sourceDumpRoute = `${normalizedBasePath}ltcc-full-source-dump/`.replace(/\/{2,}/g, '/');
const sourceDumpDirectory = path.resolve(import.meta.dirname, 'public/ltcc-full-source-dump');

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    runtimeErrorOverlay(),
    {
      name: 'serve-ltcc-full-source-dump',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          let pathname: string;
          try {
            pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
          } catch {
            next();
            return;
          }
          if (!pathname.startsWith(sourceDumpRoute)) {
            next();
            return;
          }
          const filename = decodeURIComponent(pathname.slice(sourceDumpRoute.length));
          if (
            filename !== 'manifest.json'
            && filename !== 'gemini-brief.md'
            && filename !== 'ltcc-missing-parts.txt'
            && !/^source-part-\d{2}\.txt$/.test(filename)
          ) {
            next();
            return;
          }
          const filePath = path.resolve(sourceDumpDirectory, filename);
          if (!filePath.startsWith(`${sourceDumpDirectory}${path.sep}`)) {
            response.statusCode = 400;
            response.end('Invalid source part path.');
            return;
          }
          try {
            const contents = readFileSync(filePath);
            response.statusCode = 200;
            const contentType = filename.endsWith('.json')
              ? 'application/json; charset=utf-8'
              : filename.endsWith('.md')
                ? 'text/markdown; charset=utf-8'
                : 'text/plain; charset=utf-8';
            response.setHeader('Content-Type', contentType);
            response.setHeader('Content-Length', contents.length);
            response.setHeader('Cache-Control', 'no-cache');
            response.end(contents);
          } catch {
            response.statusCode = 404;
            response.end('Source dump file not found.');
          }
        });
      },
    },
    ...(process.env.NODE_ENV !== 'production' &&
    process.env.REPL_ID !== undefined
      ? [
          await import('@replit/vite-plugin-cartographer').then((m) =>
            m.cartographer({
              root: path.resolve(import.meta.dirname, '..'),
            }),
          ),
          await import('@replit/vite-plugin-dev-banner').then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      '@shared': path.resolve(import.meta.dirname, '../../lib/awl-shared/src'),
      '@assets': path.resolve(
        import.meta.dirname,
        '..',
        '..',
        'attached_assets',
      ),
    },
    dedupe: ['react', 'react-dom'],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist/public'),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: '0.0.0.0',
    allowedHosts: true,
    fs: {
      strict: false,
    },
  },
  preview: {
    port,
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
