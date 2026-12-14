import { expectTypeOf } from 'vite-plus/test';

import type { Operand, Operator } from '../src/operators.js';

expectTypeOf<Operand<'ready' | 'done', 'is'>>().toEqualTypeOf<'ready' | 'done'>();
expectTypeOf<Operand<readonly ('ready' | 'done')[], 'contains'>>().toEqualTypeOf<'ready' | 'done'>();
expectTypeOf<Operand<string, 'starts with' | 'is greater than'>>().toEqualTypeOf<string | number>();
expectTypeOf<Operand<string, 'unknown'>>().toEqualTypeOf<never>();
expectTypeOf<Operand<unknown[], 'is empty'>>().toEqualTypeOf<never>();
expectTypeOf<Operator<readonly []>>().toEqualTypeOf<'is empty' | 'is not empty'>();
expectTypeOf<Operator<unknown>>().toEqualTypeOf<never>();
expectTypeOf<Operator<string | number>>().toEqualTypeOf<'is' | 'is not'>();
