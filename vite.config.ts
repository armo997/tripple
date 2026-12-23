import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset URLs, so the build works under /tripple/ on GitHub Pages and anywhere else.
  base: './',
  plugins: [react()],
  test: { include: ['tests/**/*.test.ts'] },
});
