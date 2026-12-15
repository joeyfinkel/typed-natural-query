import { expect, it } from 'vite-plus/test';

import { renderToStaticMarkup } from 'react-dom/server';

import { createQuery } from 'typed-natural-query';

import { createQueryDevtools } from 'typed-natural-query/devtools';

import { QueryDevtools } from '../src/index.js';

import { Queries } from '../src/queries.js';

import { queryTabs } from '../src/tabs.js';

it('keeps application children intact during server rendering', () => {
  expect(
    renderToStaticMarkup(
      <QueryDevtools>
        <main>Application</main>
      </QueryDevtools>,
    ),
  ).toBe('<main>Application</main>');
});

it('renders query identities and bounded execution previews as escaped text', () => {
  const store = createQueryDevtools();

  store.run(() => createQuery({ collection: [{ label: '<script>bad()</script>' }] })('all'));
  const html = renderToStaticMarkup(<Queries snapshot={store.getSnapshot()} />);

  expect(html).toContain('all');
  expect(html).toContain('success');
  expect(html).toContain('Parameters');
  expect(html).toContain('bad()');
  expect(html).not.toContain('<script>');
  store.dispose();
});

it('filters diagnostics with the library without recording inspector queries', () => {
  const store = createQueryDevtools({ enabled: true });

  store.run(() => {
    const query = createQuery({ collection: [{ id: 1 }] });
    query('all');
    expect(() => Reflect.apply(query, undefined, ['invalid'])).toThrow();
  });

  const snapshot = store.getSnapshot();
  const diagnostics = queryTabs.find((tab) => tab.id === 'diagnostics');
  expect(diagnostics).toBeDefined();

  store.run(() => {
    const html = renderToStaticMarkup(<>{diagnostics!.render(snapshot)}</>);

    expect(html).toContain('invalid');
    expect(html).not.toContain('where status is error');
    diagnostics!.render(snapshot);
  });

  expect(store.getSnapshot()).toBe(snapshot);
  store.dispose();
});
