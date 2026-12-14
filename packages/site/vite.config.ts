import { defineConfig } from 'vite';

import { tanstackStart } from '@tanstack/react-start/plugin/vite';

import { nitro } from 'nitro/vite';

import react from '@vitejs/plugin-react';

import tailwindcss from '@tailwindcss/vite';

const config = {
  plugins: [tanstackStart(), nitro({ preset: 'node-server' }), react(), tailwindcss()],
  run: {
    tasks: {
      'site-typecheck': {
        command: 'pnpm docs:generate && vite build --mode typecheck && tsc --noEmit',
        dependsOn: [{ task: 'build', from: ['dependencies'] }],
      },
      'site-test': { command: 'node --test test/*.test.ts', dependsOn: [{ task: 'build', from: ['dependencies'] }] },
      'site-build': {
        command: 'pnpm docs:generate && pnpm docs:check && vite build && tsc --noEmit && node scripts/check-rendered.mjs',
        dependsOn: [{ task: 'build', from: ['dependencies'] }],
      },
    },
  },
};

export default defineConfig(config);
