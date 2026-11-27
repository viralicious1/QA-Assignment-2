import { expect, type Page } from '@playwright/test';

export const home = 'https://www.bdmhistoricalrecords.dia.govt.nz/search/';
export const basketHost = 'basket.dia.govt.nz';
export const archiveHost = new URL(home).hostname;

export async function openDeathForm(page: Page) {
  await page.goto(home, { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: 'Deaths', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Death Search' })).toBeVisible();
}

export async function populateQuery(page: Page) {
  // The site renders these fields without accessible names. Use their public form names.
  await page.locator('input[name="dsur"]').fill('Smith');
  await page.locator('input[name="dfirst"]').fill('John');
  await page.locator('input[name="ddate_lower"]').fill('01/01/1900');
  await page.locator('input[name="ddate_upper"]').fill('31/12/1905');
}

export const orderLinks = (page: Page) => page.getByRole('link', { name: 'Order Product', exact: true });
export const submitSearch = (page: Page) => page.getByRole('link', { name: 'Submit Search', exact: true });
export const resultsTable = (page: Page) => orderLinks(page).first().locator('xpath=ancestor::table[1]');

export async function awaitResults(page: Page) {
  await expect(page.getByRole('heading', { name: 'Search Results', exact: true })).toBeVisible({ timeout: 55_000 });
  await expect(orderLinks(page).first()).toBeVisible();
  await expect(page.locator('#inprogress:visible')).toHaveCount(0);
}

export async function openResults(page: Page) {
  await openDeathForm(page);
  await populateQuery(page);
  await submitSearch(page).click();
  await awaitResults(page);
}

export async function catalog(page: Page) {
  const text = await page.getByText(/^[\d,]+\s+Matches?\s+\[\s*\d+\s+Pages?\s*\]$/i).first().innerText();
  const summary = text.match(/([\d,]+)\s+Matches?\s+\[\s*(\d+)\s+Pages?/i)!;
  const count = Number(summary[1].replaceAll(',', ''));
  const pages = Number(summary[2]);
  expect(pages, 'This historical query should exercise pagination').toBeGreaterThan(1);
  // A changed query should fail visibly before traversing a large public directory.
  expect(pages, 'The bounded historical data set should remain small').toBeLessThanOrEqual(5);
  const collected: string[][] = [];
  for (let n = 1; n <= pages; n++) {
    const table = resultsTable(page);
    const values = await table.evaluate((el: HTMLTableElement) =>
      Array.from(el.rows).filter(row => Array.from(row.cells).some(cell =>
        cell.querySelector('a') && cell.textContent?.trim() === 'Order Product'))
        .map(row => Array.from(row.cells, cell => cell.textContent?.trim().replace(/\s+/g, ' ') || '')));
    expect(values.length).toBeGreaterThan(0);
    for (const cells of values) {
      expect(cells.length, 'Five cells including the product link').toBe(5);
      expect(cells[0]).toMatch(/^\d{4}\/\d+$/);
      expect(cells[1].length).toBeGreaterThan(0);
      expect(cells[4]).toBe('Order Product');
    }
    collected.push(...values);
    if (n < pages) {
      await page.getByRole('link', { name: 'Next', exact: true }).first().click();
      await awaitResults(page);
      await expect(resultsTable(page).locator('tr:has(td)').first().locator('td').first()).not.toHaveText(values[0][0]);
    } else {
      await expect(page.getByRole('link', { name: 'Next', exact: true })).toHaveCount(0);
    }
  }
  expect(collected.length).toBe(count);
  expect(new Set(collected.map(row => row[0])).size, 'Distinct registration numbers across pages').toBe(count);
  return { collected, pages };
}
