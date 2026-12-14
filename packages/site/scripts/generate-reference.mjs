import { readFileSync, writeFileSync } from 'node:fs';

import { Application, DeclarationReflection } from 'typedoc';

const options = JSON.parse(readFileSync('typedoc.json', 'utf8'));
const app = await Application.bootstrapWithPlugins(options);
const project = await app.convert();

if (!project) {
  throw new Error('Could not generate the public API reference.');
}

for (const reflection of Object.values(project.reflections)) {
  if (reflection.comment?.blockTags.some((tag) => tag.tag === '@example')) {
    reflection.comment = undefined;
  }

  if (reflection instanceof DeclarationReflection && reflection.inheritedFrom) {
    project.removeReflection(reflection);
  }
}

await app.generateOutputs(project);

const path = 'docs/v0/reference.md';
const content = readFileSync(path, 'utf8');

writeFileSync(
  path,
  `---\ntitle: API reference\ndescription: Generated declarations for the public library exports.\n---\n\n${content.replace(/^# .+\n/m, '')}`,
);
