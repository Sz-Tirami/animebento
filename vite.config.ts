import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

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
  },
  test: {
    environment: 'jsdom',
    globals: false,
  },
});
