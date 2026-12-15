import { defineConfig } from 'vite';

import { tanstackStart } from '@tanstack/react-start/plugin/vite';

import { cloudflare } from '@cloudflare/vite-plugin';

import react from '@vitejs/plugin-react';

import tailwindcss from '@tailwindcss/vite';

const config = {
  plugins: [cloudflare({ viteEnvironment: { name: 'ssr' } }), tanstackStart(), react(), tailwindcss()],
  run: {
    tasks: {
      'site-docs': {
        command: 'pnpm docs:generate',
        dependsOn: [{ task: 'build', from: ['dependencies', 'devDependencies'] }],
      },
      'site-typecheck': {
        command: 'pnpm cf-typegen && vite build --mode typecheck && tsc --noEmit',
        dependsOn: ['site-docs'],
      },
      'site-test': { command: 'node --test test/*.test.ts', dependsOn: [{ task: 'build', from: ['dependencies'] }] },
      'site-build': {
        command: 'pnpm cf-typegen && pnpm docs:check && vite build && tsc --noEmit && node scripts/check-rendered.mjs',
        dependsOn: ['site-docs'],
      },
    },
  },
};

export default defineConfig(config);
