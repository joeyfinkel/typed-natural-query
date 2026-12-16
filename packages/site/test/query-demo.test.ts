import { test } from 'node:test';

import { deepStrictEqual } from 'node:assert';

import { stages } from '../src/routes/-components/query-demo.ts';

test('the landing story narrows, projects, and sorts real query results', () => {
  deepStrictEqual(
    stages.map((stage) => stage.run().map((product) => product.id)),
    [
      [1, 2, 3, 4],
      [1, 2, 4],
      [1, 2],
      [1, 2],
      [2, 1],
    ],
  );
  deepStrictEqual(stages.at(-1)?.run(), [
    { id: 2, name: 'Wireless speaker', price: 189 },
    { id: 1, name: 'Studio headphones', price: 129 },
  ]);
});
