import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // runs server/worker.ts and its Durable Objects in workerd during `vite dev`, and builds
    // the client and the Worker together (settings in cloudflare.config.ts)
    cloudflare(),
  ],
  server: {
    // .cloudflare/ holds the local Durable Object databases: writes there must not reload the page
    watch: { ignored: ['**/.cloudflare/**'] },
  },
});
