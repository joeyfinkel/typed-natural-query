import { z } from 'zod';

import { createQuery, defineQuery } from '../../src/index.js';

const input = z.object({ id: z.number(), kind: z.enum(['web', 'backend']), archived: z.boolean() });
const definition = defineQuery({ input, extras: { open: (part) => !part.archived } });
const items: z.output<typeof input>[] = [];
const web = definition.build('first where open and kind is web');
const refined = definition.build('first')('where open')('and id is $id');

refined('and kind is web')(items, { id: 1 });
// @ts-expect-error Later calls retain the parameter types introduced by earlier calls.
refined('and kind is web')(items, { id: 'wrong' });
// @ts-expect-error Later calls retain field-specific literal values.
refined('and kind is mobile');
// @ts-expect-error Later calls retain field-specific operators.
refined('and kind is greater than 1');
// @ts-expect-error Once a where clause exists, later calls must continue with and.
refined('where archived');

// @ts-expect-error Prepared queries require a compatible collection.
web([{ id: 'wrong' }]);
// @ts-expect-error Unknown conditions remain rejected.
definition.build('first where opne');
// @ts-expect-error Field-dependent operators remain checked.
definition.build('first where kind is greater than 1');
// @ts-expect-error Finite schema values remain checked.
web('and kind is mobile');
// @ts-expect-error Required parameter objects cannot be omitted.
web('and id is $id')(items);
// @ts-expect-error Prepared parameters retain the shape's field type.
web('and id is $id')(items, { id: 'wrong' });
// @ts-expect-error Unreferenced execution keys are rejected.
web('and id is $id?')(items, { other: 1 });
// @ts-expect-error Parameter-free prepared queries do not accept parameter objects.
web(items, {});
// @ts-expect-error A parameter cannot satisfy incompatible types across separate refinements.
web('and id is $value')('and kind is $value');
// @ts-expect-error The result operation cannot change in a refinement.
web('all');
// @ts-expect-error A refinement must add conditions.
web('');
// @ts-expect-error Whitespace alone does not add a condition to an unfiltered query.
definition.build('first')(' \t\r\n');
// @ts-expect-error Whitespace alone does not add a condition to a filtered query.
web(' ');
// @ts-expect-error Existing conditions continue with and, not a second where.
web('where id is 1');

const bound = createQuery(items).build('first where kind is web');

web(items);
web(() => items);
bound();
bound('and id is $id')({ id: 1 });
bound('and id is $id?')();
bound('and id is $id?')({ id: 1 });
definition.on(items).build('first')();

// @ts-expect-error Unbound prepared queries always need collection data.
web();
// @ts-expect-error A parameter object cannot replace the collection.
web('and id is $id')({ id: 1 });
// @ts-expect-error Collection getters must return compatible items.
web(() => [{ id: 'wrong' }]);
// @ts-expect-error Refinement calls cannot simultaneously execute against data.
web('and open', items);
// @ts-expect-error Bound parameter-free queries accept no execution arguments.
bound({});
// @ts-expect-error Bound queries still require referenced parameters.
bound('and id is $id')();
// @ts-expect-error Bound parameters retain their field types.
bound('and id is $id')({ id: 'wrong' });
// @ts-expect-error Bound optional parameters reject unreferenced keys.
bound('and id is $id?')({ other: 1 });
// @ts-expect-error Binding through a definition also removes the collection argument.
definition.on(items).build('first')(items);

// @ts-expect-error Bound prepared queries already have their collection.
bound(items);

/** Compile-only contracts for dynamic and union expressions. */
function checkExpressions(text: string, union: 'and kind is web' | 'and id is 1') {
  // @ts-expect-error Dynamic strings cannot hide additional unchecked conditions.
  web(text);
  // @ts-expect-error Narrow expression unions before refining.
  web(union);
}
