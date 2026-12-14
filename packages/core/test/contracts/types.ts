import { expectTypeOf } from 'vite-plus/test';

import { createQuery } from '../../src/index.js';

interface Part {
  id: number;
  value: 1e-7;
  mixedValue: 1e-7 | 2;
  tags: readonly [];
}

export function verifyRemainingReviewContracts(parts: Part[], enabled: boolean) {
  // @ts-expect-error configured-source dispatch reserves a top-level collection array
  createQuery({ collection: parts, extras: parts });
  const ambiguous = createQuery({ person: enabled ? parts : { collection: parts, plural: 'people' as const } });
  // @ts-expect-error conditional names must be narrowed before selecting an accessor
  ambiguous.people('all');
  // @ts-expect-error the default name is not guaranteed either
  ambiguous.persons('all');

  const options: { extras?: { open: (part: Part) => boolean } } = {};
  const optional = createQuery(parts, options);

  optional('all');
  // @ts-expect-error optional options do not guarantee any predicate names
  optional('where open');

  const query = createQuery(parts);

  query('where value is 0.0000001');
  query('where value is 0.00000010');
  query('where mixedValue is 0.0000001');
  const large = createQuery([{ value: 1e21 as const, negative: -1e-7 as const }]);

  large('where value is 1000000000000000000000');
  large('where negative is -0.0000001');
  // @ts-expect-error exponent syntax is not part of the public grammar
  query('where value is 1e-7');
  // @ts-expect-error empty tuple membership has no possible operand
  query('where tags contains $tag', { tag: 'anything' });

  const definite = createQuery({ person: enabled ? parts : { collection: parts, plural: 'persons' as const } });

  definite.persons('all');
  const guaranteed = createQuery(parts, {
    extras: {
      open: (part) => {
        expectTypeOf(part).toEqualTypeOf<Part>();

        return part.id > 0;
      },
    },
  });

  guaranteed('where open');
  const conditionalInput = { collection: enabled ? parts : { collection: parts }, part: parts };
  const conditionalRegistry = createQuery(conditionalInput);
  // @ts-expect-error configured dispatch is possible, so no registry accessors are guaranteed
  conditionalRegistry.parts('all');
  const optionalInput: { collection?: Part[]; part: Part[] } = { part: parts };
  const optionalRegistry = createQuery(optionalInput);
  // @ts-expect-error optional collection metadata can change the runtime return shape
  optionalRegistry.parts('all');

  const extras = { open: (part: Part) => part.id > 0 };
  const conditionalOptions = createQuery(parts, enabled ? { extras } : undefined);
  // @ts-expect-error an undefined options branch registers no extras
  conditionalOptions('where open');
  conditionalOptions('all');
  const explicitlyTyped = createQuery<Part[], typeof extras>(parts, { extras });

  explicitlyTyped('where open');
  const conditionalInferred = createQuery(
    parts,
    enabled
      ? {
          extras: {
            open: (part) => {
              expectTypeOf(part).toEqualTypeOf<Part>();

              return part.id > 0;
            },
          },
        }
      : undefined,
  );
  // @ts-expect-error even contextually typed options may be absent
  conditionalInferred('where open');
}
