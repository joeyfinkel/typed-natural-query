import { test } from 'node:test';

import { deepStrictEqual } from 'node:assert';

import { stages } from '../src/routes/-components/query-demo.ts';

test('the landing story progressively narrows real query results', () => {
  deepStrictEqual(
    stages.map((stage) => stage.run().map((product) => product.id)),
    [[1, 2, 3, 4], [1, 2, 4], [1, 2], [1]],
  );
});
