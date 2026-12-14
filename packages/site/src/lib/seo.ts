const configuredUrl = import.meta.env.VITE_SITE_URL;
const imageAlt = 'typed-natural-query: plain-English queries over arrays with inferred TypeScript result types.';

export function pageHead(title: string, description: string, path: string) {
  const url = configuredUrl ? new URL(path, configuredUrl).href : undefined;
  const image = configuredUrl ? new URL('/og.png', configuredUrl).href : undefined;

  return {
    meta: [
      { title },
      { name: 'description', content: description },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'typed-natural-query' },
      { name: 'twitter:card', content: image ? 'summary_large_image' : 'summary' },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
      ...(url ? [{ property: 'og:url', content: url }] : []),
      ...(image
        ? [
            { property: 'og:image', content: image },
            { property: 'og:image:width', content: '1200' },
            { property: 'og:image:height', content: '630' },
            { property: 'og:image:alt', content: imageAlt },
            { name: 'twitter:image', content: image },
            { name: 'twitter:image:alt', content: imageAlt },
          ]
        : []),
    ],
    links: url ? [{ rel: 'canonical', href: url }] : [],
  };
}
