import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: 'src/index.ts',
    format: 'esm',
    platform: 'neutral',
    fixedExtension: true,
    dts: true,
    sourcemap: true,
    tsconfig: 'tsconfig.build.json',
  },
  test: { include: ['test/**/*.test.ts', 'test/**/*.test.tsx'] },
  run: {
    tasks: {
      build: { command: 'vp pack', dependsOn: [{ task: 'build', from: ['dependencies', 'devDependencies'] }] },
      typecheck: { command: 'tsc', dependsOn: [{ task: 'build', from: ['dependencies', 'devDependencies'] }] },
      test: { command: 'vp test run', dependsOn: [{ task: 'build', from: ['dependencies', 'devDependencies'] }] },
    },
  },
});
