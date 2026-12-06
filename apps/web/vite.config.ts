import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The commit the SPA was built from (GitHub Actions sets GITHUB_SHA), shown in Settings so the
  // owner can tell which build their phone is running.
  define: { __BUILD_SHA__: JSON.stringify((process.env.GITHUB_SHA ?? 'dev').slice(0, 7)) },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8787' },
  },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'] },
});
