import { test, expect } from './guard';
import { checkBillingAddress, checkDeliveryTotals, checkWindcaveFields } from './checkout';
import { awaitResults, catalog, openDeathForm, openResults, orderLinks, populateQuery, submitSearch } from './portal';

test('L1 a pending search shows progress and browser Back restores a usable starting point', async ({ page, guard }) => {
  await openDeathForm(page);
  await populateQuery(page);
  type Box = { width: number; height: number; left: number; right: number; viewport: number; contained: boolean };
  let measurement: Box | undefined;
  await page.exposeFunction('qaProgressMeasurement', (box: Box) => { measurement = box; });
  // The POST replaces the current document. Observe the visible frame before it is discarded.
  await page.evaluate(() => {
    const box = document.querySelector<HTMLElement>('#inprogress')!;
    const image = box.querySelector('img')!;
    const observer = new MutationObserver(() => {
      if (getComputedStyle(box).visibility !== 'visible') return;
      const r = box.getBoundingClientRect();
      const parent = box.parentElement!.getBoundingClientRect();
      const report = (window as unknown as { qaProgressMeasurement: (data: object) => void }).qaProgressMeasurement;
      if (!image.alt || !getComputedStyle(box).backgroundImage.includes('progressIndicator')) return;
      report({ width: r.width, height: r.height, left: r.left, right: r.right,
        viewport: document.documentElement.clientWidth, contained: r.left >= parent.left - 1 && r.right <= parent.right + 1 });
      observer.disconnect();
    });
    observer.observe(box, { attributes: true, attributeFilter: ['style', 'class'] });
  });
  const held = guard.holdSearch();
  const click = submitSearch(page).click({ noWaitAfter: true });
  try {
    await Promise.race([held.seen.promise, click.then(() => held.seen.promise)]);
    await expect.poll(() => measurement, { timeout: 8_000 }).toBeDefined();
    const box = measurement!;
    await test.info().attach('loader-geometry', { contentType: 'application/json', body: JSON.stringify(box) });
    expect(box.width).toBeGreaterThan(0); expect(box.height).toBeGreaterThan(0);
    expect(box.left).toBeGreaterThanOrEqual(0); expect(box.right).toBeLessThanOrEqual(box.viewport + 1);
    expect(box.contained).toBe(true);
    try {
      await page.goBack({ waitUntil: 'commit', timeout: 15_000 });
    } catch (error) {
      // Chromium can report the cancellation of the old POST to the pending navigation listener.
      // Check the resulting URL and live controls below before treating Back as successful.
      if (!(error instanceof Error && error.message.includes('net::ERR_ABORTED'))) throw error;
    }
  } finally { held.decision.resolve('abort'); await click; }
  const searchHome = page.getByRole('heading', { name: 'Search', exact: true });
  const searchForm = page.getByRole('heading', { name: 'Death Search', exact: true });
  await expect(searchHome.or(searchForm)).toBeVisible();
  await expect(page.locator('#inprogress:visible'), 'A cancelled search should clear its indicator').toHaveCount(0, { timeout: 5_000 });
  if (await searchHome.isVisible()) await page.getByRole('link', { name: 'Deaths', exact: true }).click();
  await populateQuery(page);
  await submitSearch(page).click();
  await awaitResults(page);
});

test('L2 every registration and data cell survives pagination and two sort choices', async ({ page }, info) => {
  await openResults(page);
  const baseline = await catalog(page);
  const signature = (rows: string[][]) => [...rows].sort((a, b) => a[0].localeCompare(b[0]));
  const original = signature(baseline.collected);
  for (const heading of ['Given Name(s)', 'Date of Birth/ Age at Death']) {
    // Sorting from page two exercises reset-to-first-page as well as row reordering.
    await page.getByRole('columnheader', { name: heading === 'Given Name(s)' ? heading : /Age at Death/ })
      .getByRole('link').click();
    await awaitResults(page);
    await expect(page.getByRole('link', { name: 'Prev', exact: true })).toHaveCount(0);
    const sorted = await catalog(page);
    expect(signature(sorted.collected), heading + ' must preserve each visible value for each registration').toEqual(original);
    expect(sorted.collected.map(r => r[0])).not.toEqual(baseline.collected.map(r => r[0]));
    if (heading === 'Given Name(s)') {
      const given = sorted.collected.map(row => row[2].toLocaleLowerCase('en-NZ'));
      expect(given).toEqual([...given].sort((a, b) => a.localeCompare(b, 'en-NZ')));
    }
  }
  await info.attach('catalog-size', { contentType: 'application/json', body: JSON.stringify({
    distinctRegistrations: original.length, pages: baseline.pages, fieldsPerRow: original[0].length
  }) });
});

test('L3 basket totals, billing errors and Windcave card fields before payment', async ({ page, guard }, info) => {
  await openResults(page);
  await orderLinks(page).first().click();
  const cert = page.getByRole('row').filter({ hasText: 'Death Certificate' });
  const print = page.getByRole('row').filter({ hasText: 'Death printout from 1 Jan 1875' });
  await expect(cert.getByRole('cell', { name: '35.00', exact: true })).toBeVisible();
  await expect(print.getByRole('cell', { name: '26.00', exact: true })).toBeVisible();
  // The record-selection page is a GET. A reload can be tested without repeating a cart mutation.
  await print.getByRole('textbox').fill('2');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(print.getByRole('textbox')).toHaveValue('0');
  await expect(cert.getByRole('textbox')).toHaveValue('0');
  await cert.getByRole('textbox').fill('1');
  await print.getByRole('textbox').fill('1');
  await page.getByRole('link', { name: 'Add to Basket', exact: true }).click();
  await expect(page.getByText('Product(s) have been added to your shopping basket.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Proceed to Checkout', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your Shopping Basket' })).toBeVisible();
  await expect(page.getByText(/^Total:\s*\$61\.00$/)).toBeVisible();
  const cartCertificate = page.getByText('Death Certificate', { exact: true }).locator('xpath=ancestor::tr[1]');
  const cartPrintout = page.getByText('Death printout from 1 Jan 1875', { exact: true }).locator('xpath=ancestor::tr[1]');
  await expect(cartCertificate.getByRole('textbox')).toHaveValue('1');
  await expect(cartPrintout.getByRole('textbox')).toHaveValue('1');
  await cartCertificate.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(page.getByText(/^Total:\s*\$26\.00$/)).toBeVisible();
  await expect(page.getByText('Death Certificate', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue to Checkout', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Order Confirmation', exact: true })).toBeVisible();
  await expect(page.getByText(/^Total:\s*\$26\.00$/)).toBeVisible();
  const terms = page.getByRole('checkbox', { name: 'Accept Terms and Conditions' });
  await expect(terms).not.toBeChecked();
  const payment = page.getByRole('button', { name: 'Proceed to Payment' });
  await expect(payment).toBeVisible();
  await info.attach('basket-totals', { contentType: 'application/json', body: JSON.stringify({
    currency: 'NZD', bothProducts: 61, printoutOnly: 26, unaddedQuantityAfterReload: 0
  }) });
  await terms.check();
  await payment.click();
  await test.step('NZ billing postcode error, correction and partial-form reload', () => checkBillingAddress(page, info));
  await test.step('Email and courier totals update in both directions', () => checkDeliveryTotals(page, info));
  await test.step('Open the Windcave card-entry page', () => guard.openWindcave());
  await test.step('PR-4092 typing, actual clipboard paste, expiry and reload', () => checkWindcaveFields(page, info));
});

test('Known bug NZ-02 | Death-search fields are missing accessible names', { tag: '@known-bug' }, async ({ page }, info) => {
  await openDeathForm(page);
  const fields = page.locator('input[type=text]:visible');
  expect(await fields.count()).toBe(5);
  const unnamed = page.getByRole('textbox', { name: '', exact: true });
  const fieldNames = await unnamed.evaluateAll(els => els.map(el => el.getAttribute('name')));
  await info.attach('field-label-audit', { contentType: 'application/json', body: JSON.stringify({ fieldNames }) });
  expect(fieldNames, 'Visible text inputs should each announce their own label').toEqual([]);
});
