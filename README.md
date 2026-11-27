# New Zealand historical records QA

This Playwright suite follows a guest from the New Zealand Birth, Death and Marriage Historical Records death index through the government shopping basket and hosted checkout to Windcave’s card-entry page. The checkout test ends after inspecting and refreshing the payment fields. [Historical records search](https://www.bdmhistoricalrecords.dia.govt.nz/search/)

On 27 November 2026, search, sorting and the complete desktop checkout passed. The two regression checks reproduced the mobile overflow and missing accessible names. Windcave recorded zero submit attempts and the browser guard blocked one background gateway write. The merchant page also raised ten JavaScript exceptions during the guarded run. The checkout observations in BUGS.md give their counts and scope.

## Run the tests

Open a terminal in the folder containing `package.json`. Install Node.js 20 or later, then run `npm ci` to install the versions in the lockfile.

**Windows with Microsoft Edge already installed.** In PowerShell, select Edge for this terminal session. This uses the browser on your computer and avoids the Chromium download.

```powershell
$env:BROWSER_CHANNEL = "msedge"
npm run test:checkout
```

| Command | What runs |
| --- | --- |
| `npm test` | All five live tests, one browser at a time |
| `npm run test:checkout` | The desktop guest checkout, including the Windcave fields |
| `npm run test:headed -- --grep L3` | The same checkout with a visible browser |
| `npm run report` | The HTML report from the latest run. Expand L3 to see the checkout steps and their attachments. |

Each run uses a fresh guest browser context. Live access to the archive, government checkout and its Windcave payment provider is required. A new checkout run can create an unpaid merchant checkout reference. The tests use synthetic guest details, the reserved `example.com` email domain and one printout with email delivery.

## Coverage against the assignment

| Scenario | What the suite does | What it checks |
| --- | --- | --- |
| **L1 · Search and processing** | Searches the death index for John Smith between 1 January 1900 and 31 December 1905. Holds one search request while the page displays its progress indicator, uses Back, then searches again. | The indicator has visible dimensions, fits its container and clears. The next search reaches usable results. This archive presents its terms checkbox at guest order confirmation. |
| **L2 · Sorting and pagination** | Visits every results page before and after sorting by given names and by the combined date-of-birth/age-at-death column. | Each registration retains its data cells and order link. The record count and unique IDs match the summary. Sorting resets pagination and changes the order. Given names also sort alphabetically across page boundaries. |
| **L3 · Checkout** | Compares certificate and printout prices, edits the basket, checks a New Zealand billing postcode, switches delivery methods and enters synthetic data on Windcave. | Totals, error text and placement, partial-form reloads, typed and pasted card formatting, and the expiry choices on the actual checkout. |
| **NZ-01 · Mobile layout** | Measures the death search form and results at 390 × 844. | The page should fit the viewport. This single mobile regression tracks a documented overflow. |
| **NZ-02 · Search accessibility** | Reads the accessible names of the five visible search text fields. | Each field should announce its purpose to a screen reader. |

NZ-01 and NZ-02 appear by defect ID under **Failed** when their assertions reproduce the bugs. Search the HTML report for `@known-bug` to see both regression checks. If a check passes, review the ticket for a possible fix. If a different step fails, inspect its error before attributing it to the known bug. Runs with failing checks exit with a nonzero status. [Bug reports](BUGS.md) · [Run evidence](evidence/run-summary.json)

## Checkout walkthrough

1. From a death-search result, open **Order Product**. Set the printout quantity to two and refresh before adding it. The unsaved quantity resets. Add one NZ$35 certificate and one NZ$26 printout, open the basket and verify NZ$61. Remove the certificate and confirm NZ$26 on both the basket and order confirmation.
2. Select **Accept Terms and Conditions** and **Proceed to Payment**. This opens DIA’s hosted checkout. Under **Use a different billing address**, explicitly select **New Zealand**. Clear a previously edited postcode and leave the field. The suite checks the linked inline message, its error styling and its position below the input. Entering **6011** clears the error.
3. Enter a partial billing postcode and refresh. The test records which billing-address option returns and checks that the unsaved prefix is discarded. The alternate address can reopen empty or with its previously committed postcode. Set the delivery country to New Zealand and enter the synthetic guest details. Switch between **Email** (free), **Courier** (NZ$7) and **Email** again. Inspect the Shipping and Total rows at NZ$26, NZ$33 and NZ$26.
4. Confirm the selected payment method says **Windcave Payments** and explains the redirect. The merchant’s **Pay now** button opens a separate Windcave page. On that page verify the NZ$26 amount and the blank cardholder-name and CVC fields.
5. Type the synthetic, checksum-invalid card number without spaces to establish how Windcave displays the digits. Compare it with typing an extra Space and with two genuine clipboard pastes, one grouped normally and one grouped irregularly. The displayed digits and formatting must match the baseline. The gateway itself groups the digits for display.
6. Inspect the expiry selectors. Check that the previous calendar year is unavailable and the current month is selectable. Where the previous month is in the current year, record whether it can be selected and whether leaving the selector shows an error. Enter a partial card number and refresh. Verify that the card number and expiry fields clear. The test ends on the card-entry screen with **Submit** untouched.

The postcode expectation is country-specific. It checks the missing-value message and recovery using one four-digit sample. We can test country-specific validation by selecting New Zealand as the billing country, entering a Pakistani postcode such as 54000, and checking whether the form rejects it with a postcode error.

## Implementation and evidence

`live/portal.ts` holds the historical search, pagination and registration selectors. `live/records.spec.ts` defines the three desktop scenarios and the search accessibility regression. `live/checkout.ts` exercises the merchant and gateway fields. `live/mobile.spec.ts` contains the narrow-viewport regression.

The tests wait for visible headings, changed registration numbers, recalculated totals and expected field values. L1 observes the progress element before the browser replaces the search document. The test releases or cancels its one held request explicitly. The other tests use normal response timing.

`live/guard.ts` distinguishes the archive, merchant and gateway by host, request method and action. After the page names Windcave, the guard permits one merchant operation to start the provider handoff and permits its status lookup. On Windcave the guard permits the initial card page, its static resources and a reload of that same page. It blocks **all gateway write requests**, form submission, submit-button clicks and Enter. Background requests blocked at the gateway are counted separately from attempted form submissions. Assertions cover browser-side behavior while that guard is active.

The evidence contains counts, displayed amounts and observed field states. The new executions are under `latestLiveRun`. The earlier `live` entries support the original defect reports. Hosted page exceptions are counted separately because the browser blocks optional network destinations during checkout. Session links, checkout tokens, entered personal details and raw network payloads are excluded. Trace, screenshot and video capture are off. Submit the source, lockfile, README, BUGS and the evidence directory to the private repository requested in the brief.
