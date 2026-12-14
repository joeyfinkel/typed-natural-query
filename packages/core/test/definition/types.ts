import { createQuery, defineQuery } from '../../src/index.js';

interface Item {
  state: 'ready';
  kind: 'web';
  active: boolean;
}

declare const items: Item[];
declare const enabled: boolean;

const factory = defineQuery<Item>();
const optional = factory(enabled ? { extras: { open: (item) => item.active } } : undefined);

optional.on(items)('where active is true');
// @ts-expect-error The predicate is not guaranteed to be registered.
optional.on(items)('where open');
// @ts-expect-error An explicit predicate type requires its options argument.
factory<{ open: (item: Item) => boolean }>();

const configured = factory<{ open: (item: Item) => boolean }>({ extras: { open: (item) => item.active } });

configured.on(items)('where open');

const optionalExtras: { open?: (item: Item) => boolean } = {};
const uncertain = factory({ extras: optionalExtras });

// @ts-expect-error Optional predicate keys are not guaranteed to be registered.
uncertain.on(items)('where open');

declare const mixedExtras: { open: (item: Item) => boolean } | { open?: (item: Item) => boolean };

// @ts-expect-error A predicate must be present in every branch of the extras type.
factory({ extras: mixedExtras }).on(items)('where open');

const query = factory().on(items);
const bound = createQuery(items);
const registry = createQuery({ item: items });

// @ts-expect-error No value can satisfy both required and optional literal constraints.
query('where state is $value? and kind is $value');
// @ts-expect-error Reversing the clauses must still reject the conflict.
query('where kind is $value and state is $value?');
// @ts-expect-error A conflicting parameter cannot be supplied either.
query('where state is $value? and kind is $value', { value: 'web' });
// @ts-expect-error Direct bindings use the same conflict validation.
bound('where state is $value? and kind is $value');
// @ts-expect-error Registry expressions use the same conflict validation.
registry('items where state is $value? and kind is $value');

query('where state is $value? and kind is $value?');
query('where state is $value? and kind is $value?', { value: undefined });
