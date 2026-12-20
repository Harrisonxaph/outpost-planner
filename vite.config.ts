import { defineConfig } from 'vite';
// base './' so the built page works from any folder (e.g. GitHub Pages).
export default defineConfig({ base: './', build: { target: 'es2022' }, worker: { format: 'es' } });
