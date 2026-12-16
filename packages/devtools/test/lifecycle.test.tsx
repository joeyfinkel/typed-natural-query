// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vite-plus/test';

import { StrictMode } from 'react';

import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';

import { createQuery } from 'typed-natural-query';

import { createQueryDevtools, enableQueryDevtools } from 'typed-natural-query/devtools';

import { QueryDevtools } from '../src/index.js';

afterEach(() => {
  cleanup();
  enableQueryDevtools().dispose();
  vi.restoreAllMocks();
});

function inspectorRoot() {
  const root = [...document.body.children].find((element) => element.shadowRoot)?.shadowRoot;

  if (!root) {
    throw new Error('Inspector shadow root is not mounted.');
  }

  return root;
}

it('shows observations captured before mounting and supports clearing the shared view', async () => {
  const store = createQueryDevtools();
  store.run(() => createQuery({ collection: [{ id: 1 }] })('first'));
  render(
    <QueryDevtools store={store} defaultOpen>
      <main>Application</main>
    </QueryDevtools>,
  );

  await waitFor(() => {
    expect(inspectorRoot().textContent).toContain('first');
  });
  const clear = [...inspectorRoot().querySelectorAll('button')].find((button) => button.textContent === 'Clear history');

  if (!clear) {
    throw new Error('Clear control is not rendered.');
  }

  await act(async () => {
    fireEvent.click(clear);
  });
  expect(inspectorRoot().textContent).toContain('No queries observed yet');
  expect(document.body.textContent).toContain('Application');
  store.dispose();
});

it('removes its host and subscriptions on unmount without disposing a borrowed store', async () => {
  const store = createQueryDevtools();
  const subscribe = store.client.subscribe;
  let active = 0;
  vi.spyOn(store.client, 'subscribe').mockImplementation((listener) => {
    active++;
    const unsubscribe = subscribe(listener);

    return () => {
      active--;
      unsubscribe();
    };
  });
  const first = render(
    <StrictMode>
      <QueryDevtools store={store} defaultOpen />
    </StrictMode>,
  );

  await waitFor(() => {
    expect(active).toBeGreaterThan(0);
  });
  const mountedSubscriptions = active;
  first.rerender(
    <StrictMode>
      <QueryDevtools store={store} defaultOpen />
    </StrictMode>,
  );
  expect(active).toBe(mountedSubscriptions);
  first.unmount();
  expect(active).toBe(0);
  expect([...document.body.children].some((element) => element.shadowRoot)).toBe(false);
  expect(store.isEnabled).toBe(true);
  const second = render(<QueryDevtools store={store} defaultOpen />);

  await waitFor(() => {
    expect(active).toBe(mountedSubscriptions);
  });
  second.unmount();
  expect(active).toBe(0);
  store.dispose();
});
