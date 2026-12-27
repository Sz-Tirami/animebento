import fs from 'node:fs';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

function normalizeBasePath(raw?: string): string {
  const value = raw?.trim();
  if (!value || value === './') return './';
  const stripped = value.replace(/^\/+|\/+$/g, '');
  return stripped ? `/${stripped}/` : '/';
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: normalizeBasePath(process.env.VITE_BASE_PATH),
  define: {
    __BUILD_TIME__: JSON.stringify(Date.now().toString()),
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  test: {
    environment: 'jsdom',
    globals: false,
  },
});
