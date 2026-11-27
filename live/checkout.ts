import { expect, type Page, type TestInfo } from '@playwright/test';
import { checkoutHost, gatewayHost } from './guard';

function attach(info: TestInfo, name: string, result: object) {
  return info.attach(name, { contentType: 'application/json', body: JSON.stringify(result) });
}

// The checkout also renders browser-autofill mirrors. Target the editable form controls.
function addressField(page: Page, section: 'shipping' | 'billing', token: string) {
  return page.locator(`[autocomplete="${section} ${token}"]:not([id^="autofill_"])`);
}

export async function checkBillingAddress(page: Page, info: TestInfo) {
  await page.waitForURL(url => url.hostname === checkoutHost);
  const custom = page.getByRole('radio', { name: 'Use a different billing address' });
  const same = page.getByRole('radio', { name: 'Same as shipping address' });
  const code = addressField(page, 'billing', 'postal-code');
  await addressField(page, 'shipping', 'country-name').selectOption({ label: 'New Zealand' });
  await custom.check();
  await addressField(page, 'billing', 'country-name').selectOption({ label: 'New Zealand' });
  await expect(code).toHaveAttribute('aria-required', 'true');
  // Exercise an empty edit in a single focus visit. Blurring a prior postcode
  // first would send a separate draft update that can redraw this same input.
  const message = 'Enter a ZIP / postal code';
  const error = page.getByText(message, { exact: true });
  // The merchant can redraw its address form after a checkout update. Read the
  // field and its linked message in the same DOM snapshot when validating blur.
  await expect(async () => {
    await code.fill('6011', { timeout: 3_000 });
    await code.clear({ timeout: 3_000 });
    await code.press('Tab', { timeout: 3_000 });
    const feedback = await code.evaluate((field, expected) => {
      const help = (field.getAttribute('aria-describedby') || '').split(/\s+/)
        .map(id => document.getElementById(id)).find(e => e?.textContent?.trim() === expected);
      if (!help) return null;
      const rect = help.getBoundingClientRect(), input = field.getBoundingClientRect();
      return {
        empty: (field as HTMLInputElement).value === '',
        invalid: field.getAttribute('aria-invalid'),
        visible: help.checkVisibility() && rect.height > 0 && rect.width > 0,
        belowField: rect.top >= input.bottom - 1,
        fits: rect.right <= document.documentElement.clientWidth + 1,
        distinctColor: getComputedStyle(help).color !== getComputedStyle(field).color
      };
    }, message, { timeout: 3_000 });
    expect(feedback, 'Blank NZ postcode shows a linked, styled inline error below the field')
      .toEqual({ empty: true, invalid: 'true', visible: true, belowField: true, fits: true, distinctColor: true });
  }).toPass({ timeout: 15_000 });
  await code.fill('6011');
  await code.press('Tab');
  await expect(error).toBeHidden();
  await expect(code).not.toHaveAttribute('aria-invalid', 'true');
  await attach(info, 'billing-postcode', { country: 'NZ', blankMessage: message, linkedInlineError: true, distinctErrorColor: true, correctedValueClearsError: true });

  await code.fill('60');
  await expect(code).toHaveValue('60');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(same).toBeVisible();
  const revertedToShippingAddress = await same.isChecked();
  await custom.check();
  await expect(code).not.toHaveValue('60');
  const restored = await code.inputValue();
  expect(['', '6011'], 'A reload can restore an empty or previously committed postcode').toContain(restored);
  await same.check();
  await attach(info, 'billing-reload', { partialPostcodeLengthBefore: 2, reopenedPostcodeLength: restored.length, revertedToShippingAddress });
}

export async function checkDeliveryTotals(page: Page, info: TestInfo) {
  await page.locator('#email').fill('qa-bdm@example.com');
  await addressField(page, 'shipping', 'country-name').selectOption({ label: 'New Zealand' });
  await addressField(page, 'shipping', 'given-name').fill('QA');
  await addressField(page, 'shipping', 'family-name').fill('Test');
  await addressField(page, 'shipping', 'address-line1').fill('123 QA Test Address');
  await addressField(page, 'shipping', 'address-level2').fill('Wellington');
  await addressField(page, 'shipping', 'address-level1').selectOption({ label: 'Wellington' });
  const code = addressField(page, 'shipping', 'postal-code');
  await code.fill('6011');
  await code.press('Tab');

  const summary = page.getByRole('table', { name: 'Cost summary', exact: true });
  const shippingLine = summary.getByRole('row', { name: /^Shipping/ });
  const totalLine = summary.getByRole('row', { name: /^Total/ });
  for (const [method, shippingPrice, total] of [
    ['Email', /free/i, '$26.00'], ['Courier', '$7.00', '$33.00'], ['Email', /free/i, '$26.00']
  ] as const) {
    const option = page.getByRole('radio', { name: new RegExp('^' + method) });
    await option.check();
    await expect(option).toBeChecked();
    await expect(shippingLine.getByRole('cell')).toContainText(shippingPrice);
    await expect(totalLine).toContainText(total);
    await expect(page.locator('#checkout-pay-button')).toContainText(total);
    const shippingBox = await shippingLine.boundingBox(), totalBox = await totalLine.boundingBox();
    expect(totalBox!.y, 'Shipping and total lines do not overlap').toBeGreaterThanOrEqual(shippingBox!.y + shippingBox!.height - 1);
  }
  await attach(info, 'delivery-totals', { currency: 'NZD', subtotal: 26, emailTotal: 26, courierTotal: 33, restoredEmailTotal: 26 });
}

export async function checkWindcaveFields(page: Page, info: TestInfo) {
  expect(new URL(page.url()).origin).toBe('https://' + gatewayHost);
  const card = page.locator('input[autocomplete="cc-number"]');
  const name = page.locator('input[autocomplete="cc-name"]');
  const cvc = page.getByLabel(/^CVC/i);
  const month = page.locator('select[autocomplete="cc-exp-month"]');
  const year = page.locator('select[autocomplete="cc-exp-year"]');
  const submit = page.getByRole('button', { name: 'Submit', exact: true });
  await expect(page.getByText(/\$26\.00\s*\(NZD\)/)).toBeVisible();
  await expect(submit).toBeVisible();
  await expect(name).toHaveValue('');
  await expect(cvc).toHaveValue('');

  // This 16-digit synthetic value deliberately fails the card checksum.
  const digits = '4111111111111112';
  const uneven = [digits.slice(0, 2), digits.slice(2, 7), digits.slice(7, 14), digits.slice(14)].join(' ');
  await card.pressSequentially(digits);
  const formatted = await card.inputValue();
  expect(formatted.replace(/\s/g, '')).toBe(digits);
  await card.fill('');
  await card.pressSequentially(digits.slice(0, 2));
  const beforeSpace = await card.inputValue();
  await card.press('Space');
  await expect(card).toHaveValue(beforeSpace);
  await card.pressSequentially(uneven.slice(3));
  await expect(card).toHaveValue(formatted);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://' + gatewayHost });
  for (const input of [digits.match(/.{4}/g)!.join(' '), uneven]) {
    await card.fill('');
    await card.focus();
    await page.evaluate(value => navigator.clipboard.writeText(value), input);
    await card.press('ControlOrMeta+v');
    await expect(card).toHaveValue(formatted);
  }
  await attach(info, 'card-spacing', {
    typedSpaceIgnored: true, digitsPreserved: true, irregularTypingMatchesDigitsOnly: true,
    groupedPasteMatchesDigitsOnly: true, irregularPasteMatchesDigitsOnly: true,
    displayedGroupLengths: formatted.split(/\s+/).map(group => group.length)
  });

  // Assess the expiry choices and any field-level feedback without invoking the payment form.
  const { currentMonth, currentYear, previousYear } = await page.evaluate(() => {
    const today = new Date();
    return { currentMonth: today.getMonth() + 1, currentYear: String(today.getFullYear()).slice(-2), previousYear: String(today.getFullYear() - 1).slice(-2) };
  });
  await expect(year.locator('option', { hasText: new RegExp('^' + previousYear + '$') })).toHaveCount(0);
  await year.selectOption({ label: currentYear });
  let lastMonth = 'Previous calendar year unavailable';
  if (currentMonth > 1) {
    const previous = String(currentMonth - 1).padStart(2, '0');
    const option = month.locator(`option[value="${previous}"]`);
    lastMonth = 'Option unavailable';
    if (await option.count() && await option.isEnabled()) {
      await month.selectOption(previous);
      await month.press('Tab');
      await expect(month).toHaveValue(previous);
      const flagged = await month.getAttribute('aria-invalid') === 'true' ||
        await month.evaluate((el: HTMLSelectElement) => !el.validity.valid) ||
        await page.getByText(/(?:card|date).{0,25}expired|invalid expiry/i).filter({ visible: true }).count() > 0;
      lastMonth = flagged ? 'Selected and flagged before submission' : 'Selected without a visible expiry error on blur';
    }
  }
  const current = String(currentMonth).padStart(2, '0');
  await month.selectOption(current);
  await expect(month).toHaveValue(current);
  await expect(year).toHaveValue(currentYear);
  await attach(info, 'expiry-options', { previousYearOffered: false, lastMonth, currentMonthSelectable: true });

  await card.fill('411');
  await expect(card).toHaveValue('411');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(card).toHaveValue('');
  await expect(month).toHaveValue('');
  await expect(year).toHaveValue('');
  await expect(name).toHaveValue('');
  await expect(cvc).toHaveValue('');
  await expect(submit).toBeVisible();
  await attach(info, 'gateway-reload', { partialCardCleared: true, expiryCleared: true, nameAndCvcBlank: true });
}
