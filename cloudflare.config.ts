// FLARE OPS — Cloudflare configuration (read by the cf CLI and the Cloudflare Vite plugin).
//
//   npm run dev                  → Vite dev server; the Worker and its Durable Objects run in workerd
//   npm run dev -- --mode turnstile   same, with Turnstile on using Cloudflare's always-pass test keys
//   npm run deploy               → cf deploy (builds, then uploads)
//
// Turnstile keys in production are Worker secrets (not in this file): see README "Deployment".
import { bindings, defineConfig, exports } from 'cf/config';

/** Cloudflare's public Turnstile test keys: always pass, work on localhost. Never used in production. */
const TURNSTILE_TEST = {
  siteKey: '1x00000000000000000000AA',
  secretKey: '1x0000000000000000000000000000000AA',
};

export default defineConfig(({ mode }) => {
  // --mode turnstile: real siteverify with the test keys (needs internet)
  // --mode turnstile-test: siteverify replaced by the local mock used by tests/turnstile.e2e.mjs
  const turnstileDev = mode === 'turnstile' || mode === 'turnstile-test';
  return {
    worker: {
      name: 'flare-ops',
      compatibilityDate: '2026-12-01',
      entrypoint: './server/worker.ts',
      assets: {
        notFoundHandling: 'single-page-application',
        // only the multiplayer API runs the Worker; everything else is a static file
        runWorkerFirst: ['/api/*'],
      },
      // Workers Logs (needed by `cf observability tail`)
      observability: { enabled: true },
      env: {
        ASSETS: bindings.assets(),
        LOBBY: bindings.durableObject({ worker: 'flare-ops', exportName: 'Lobby' }),
        ROOM: bindings.durableObject({ worker: 'flare-ops', exportName: 'Room' }),
        // Upper limit of human players per room; the room creator picks 2..this number.
        MAX_PLAYERS_PER_ROOM: bindings.text('8'),
        // Upper limit of bots per room (split between the teams).
        MAX_BOTS_PER_ROOM: bindings.text('20'),
        TURNSTILE_SITE_KEY: turnstileDev && bindings.text(TURNSTILE_TEST.siteKey),
        TURNSTILE_SECRET_KEY: turnstileDev && bindings.text(TURNSTILE_TEST.secretKey),
        SESSION_SECRET: turnstileDev && bindings.text('local-development-only-not-a-secret'),
        TURNSTILE_SITEVERIFY_URL: mode === 'turnstile-test' && bindings.text('http://127.0.0.1:8790/siteverify'),
      },
      // Durable Object classes. SQLite storage is required on the Workers Free plan.
      // (Replaces the `migrations` [{ tag: "v1", new_sqlite_classes: ["Lobby", "Room"] }] of wrangler.jsonc.)
      exports: {
        Lobby: exports.durableObject({ storage: 'sqlite' }),
        Room: exports.durableObject({ storage: 'sqlite' }),
      },
    },
  };
});
