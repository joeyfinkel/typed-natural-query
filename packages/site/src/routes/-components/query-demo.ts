import { createQuery } from 'typed-natural-query';

export interface Product {
  id: number;
  name: string;
  category: 'audio' | 'desk';
  price: number;
  stock: number;
  symbol: string;
}

export const products: Product[] = [
  { id: 1, name: 'Studio headphones', category: 'audio', price: 129, stock: 12, symbol: '◉' },
  { id: 2, name: 'Wireless speaker', category: 'audio', price: 189, stock: 8, symbol: '▥' },
  { id: 3, name: 'Pocket earbuds', category: 'audio', price: 79, stock: 0, symbol: '◌' },
  { id: 4, name: 'Desk lamp', category: 'desk', price: 49, stock: 5, symbol: '⌁' },
];
const query = createQuery({ collection: products, extras: { inStock: (product) => product.stock > 0 } });

export const stages = [
  {
    title: 'Start with what you have.',
    description: 'An array of objects becomes a queryable collection. Your item type supplies the fields and their vocabulary.',
    label: '01 · BIND YOUR COLLECTION',
    code: "query('all');",
    type: 'Product[] · inferred from your collection',
    run: () => query('all'),
    result: '[Headphones, Speaker, Earbuds, Lamp]',
  },
  {
    title: 'Give your domain a word.',
    description: 'An extra is a named predicate. Define inStock once, then use that word directly in a query.',
    label: '02 · ADD YOUR VOCABULARY',
    code: "query('where inStock');",
    type: 'Product[] · only matching items',
    run: () => query('where inStock'),
    result: '[Headphones, Speaker, Lamp]',
  },
  {
    title: 'Say what you’re looking for.',
    description: 'Add a field comparison with and. The collection type checks category and its literal values.',
    label: '03 · COMPOSE A CONDITION',
    code: 'query("where inStock and category = \'audio\'");',
    type: 'Product[] · checked fields and values',
    run: () => query("where inStock and category = 'audio'"),
    result: '[Headphones, Speaker]',
  },
  {
    title: 'Make room for a variable.',
    description: 'A $minimum parameter keeps the expression fixed and the value dynamic. TypeScript requires a numeric minimum.',
    label: '04 · PASS A TYPED PARAMETER',
    code: "query('where inStock and price > $minimum', { where: { minimum: 100 } });",
    type: '{ where: { minimum: number } } → Product[]',
    run: () => query('where inStock and price > $minimum', { where: { minimum: 100 } }),
    result: '[Headphones, Speaker]',
  },
  {
    title: 'Shape what comes back.',
    description: 'Later stages work on the rows before them. Select the fields you need, then sort them; the result type follows.',
    label: '05 · PROJECT AND SORT',
    code: "query('where inStock and price > $minimum select id, name, price order by price desc', { where: { minimum: 100 } });",
    type: '{ id: number; name: string; price: number }[]',
    run: () => query('where inStock and price > $minimum select id, name, price order by price desc', { where: { minimum: 100 } }),
    result: '[{ Speaker, 189 }, { Headphones, 129 }]',
  },
];
