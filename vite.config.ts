import { renameSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  base: './',
  plugins: [
    viteSingleFile(),
    {
      name: 'name-offline-build',
      apply: 'build',
      closeBundle() {
        renameSync('dist/index.html', 'dist/Snowbound.html');
      },
    },
  ],
});
