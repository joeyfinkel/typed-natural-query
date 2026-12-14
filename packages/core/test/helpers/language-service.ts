import { fileURLToPath } from 'node:url';

import ts from 'typescript';

export const fixturePath = fileURLToPath(new URL('../completion-fixture.ts', import.meta.url)).replaceAll('\\', '/');

export function createService(text: string) {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2024,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    exactOptionalPropertyTypes: true,
    noUncheckedIndexedAccess: true,
  };
  const host: ts.LanguageServiceHost = {
    getCompilationSettings: () => options,
    getScriptFileNames: () => [fixturePath],
    getScriptVersion: () => '0',
    getScriptSnapshot: (path) => {
      const content = path === fixturePath ? text : ts.sys.readFile(path);

      return content === undefined ? undefined : ts.ScriptSnapshot.fromString(content);
    },
    getCurrentDirectory: () => ts.sys.getCurrentDirectory(),
    getDefaultLibFileName: (settings) => ts.getDefaultLibFilePath(settings),
    fileExists: (path) => path === fixturePath || ts.sys.fileExists(path),
    readFile: (path) => (path === fixturePath ? text : ts.sys.readFile(path)),
    readDirectory: ts.sys.readDirectory,
  };

  return ts.createLanguageService(host);
}
