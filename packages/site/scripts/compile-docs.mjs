import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

import MarkdownIt from 'markdown-it';

import matter from 'gray-matter';

import { createHighlighter } from 'shiki';

import { transformerTwoslash } from '@shikijs/twoslash';

const highlighter = await createHighlighter({ themes: ['github-dark'], langs: ['ts', 'tsx', 'bash', 'json'] });
const twoslash = transformerTwoslash({ explicitTrigger: true, twoslashOptions: { compilerOptions: { strict: true } } });
const markdown = new MarkdownIt({ html: false });
const pages = [];
const compiledBlocks = new Map();
const languages = { npm: 'bash', pnpm: 'bash', yarn: 'bash', bun: 'bash', typescript: 'ts' };

markdown.renderer.rules.fence = (tokens, index) => compiledBlocks.get(tokens[index]) ?? '';

markdown.renderer.rules.link_open = (tokens, index, options, environment, renderer) => {
  const token = tokens[index];
  const href = token.attrGet('href');

  if (href && /^\.\/.+\.md(?:#.*)?$/.test(href)) {
    token.attrSet('href', href.replace(/^\.\//, '/docs/v0/').replace(/\.md(?=#|$)/, ''));
  }

  return renderer.renderToken(tokens, index, options);
};

for (const name of readdirSync('docs/v0').filter((name) => name.endsWith('.md'))) {
  const { data, content } = matter(readFileSync(`docs/v0/${name}`, 'utf8'));

  if (typeof data.title !== 'string' || typeof data.description !== 'string') {
    throw new Error(`Missing title or description: ${name}`);
  }

  const tokens = markdown.parse(content.replace(/^:::(?: code-group)?\s*$/gm, ''), {});
  const headings = [];
  const headingCounts = new Map();

  for (const [index, token] of tokens.entries()) {
    if (token.type === 'fence') {
      const language = token.info.trim().split(/\s+/)[0];
      const lang = languages[language] ?? language;
      const supported = highlighter.getLoadedLanguages().includes(lang);
      const html = highlighter
        .codeToHtml(token.content, {
          lang: supported ? lang : 'text',
          theme: 'github-dark',
          transformers: [twoslash],
          meta: { __raw: token.info },
        })
        .replace(/class="twoslash-hover([^"]*)"/g, 'class="twoslash-hover$1" tabindex="0"');
      compiledBlocks.set(
        token,
        `<div class="code-block not-prose not-fumadocs-codeblock"><div class="code-toolbar"><span class="code-language">${markdown.utils.escapeHtml(language === 'ts' ? 'TypeScript' : language)}</span><button type="button" class="code-copy" data-copy-code aria-label="Copy code">Copy</button></div>${html}</div>`,
      );
    }

    if (token.type === 'heading_open') {
      const text = tokens[index + 1]?.content ?? '';
      const base = text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s/g, '-');
      const count = headingCounts.get(base) ?? 0;
      const id = count === 0 ? base : `${base}-${count}`;
      headingCounts.set(base, count + 1);
      token.attrSet('id', id);

      if (token.tag === 'h2') {
        headings.push({ text, id });
      }
    }
  }

  pages.push({
    slug: name.replace(/\.md$/, ''),
    title: data.title,
    description: data.description,
    order: data.order ?? 999,
    headings,
    html: markdown.renderer.render(tokens, markdown.options, {}),
    text: content.replace(/```[\s\S]*?```/g, '').replace(/[#*`\[\]]/g, ''),
  });
}

pages.sort((left, right) => left.order - right.order);
mkdirSync('src/generated', { recursive: true });
writeFileSync('src/generated/docs.json', JSON.stringify(pages));
writeFileSync('src/generated/navigation.json', JSON.stringify(pages.map(({ slug, title }) => ({ slug, title }))));
highlighter.dispose();
console.log(`Compiled ${pages.length} documentation pages with checked Twoslash hover types.`);
