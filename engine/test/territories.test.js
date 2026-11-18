// The radar's territory list is the brand's (PR2a task 12): Test Brand gets its two, brand 1 gets the list it always had.
import './as-feedme.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withTestBrand } from './fixtures/testbrand-kit.js';

const { territories } = await import('../routes/radar.js');

test('radar territories follow the brand', async () => {
  assert.deepEqual(territories(), ['Indecision: what do we eat?', 'Group chat chaos', '3am hunger', 'Student budget',
    'Same 3 orders', 'Food as mood / identity', 'Life in Amsterdam / NL', 'Exams and deadlines', 'Parties and after', 'Other']);
  await withTestBrand(() => assert.deepEqual(territories(), ['Spring planting', 'Autumn tidy-up']));
});
