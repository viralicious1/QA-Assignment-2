import { test, expect } from './guard';
import { awaitResults, openDeathForm, populateQuery, resultsTable, submitSearch } from './portal';

test('Known bug NZ-01 | Search and results overflow the mobile viewport', { tag: '@known-bug' }, async ({ page }, info) => {
  await openDeathForm(page);
  await populateQuery(page);
  const measure = () => page.evaluate(() => ({
    viewport: document.documentElement.clientWidth, documentWidth: document.documentElement.scrollWidth
  }));
  const form = await measure();
  // Keyboard activation reaches results even when the narrow layout obstructs pointer activation.
  await submitSearch(page).press('Enter');
  await awaitResults(page);
  const results = await measure();
  const tableWidth = await resultsTable(page).evaluate(el => Math.round(el.getBoundingClientRect().width));
  await info.attach('viewport-widths', { contentType: 'application/json', body: JSON.stringify({ form, results, tableWidth }) });
  expect(form.viewport).toBe(390);
  expect(results.viewport).toBe(390);
  expect(Math.max(form.documentWidth - form.viewport, results.documentWidth - results.viewport),
    'The full document should fit the viewport without sideways scrolling').toBeLessThanOrEqual(1);
});
