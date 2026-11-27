# Phase 1: Existing ticket audit

## PR-4092

The ticket lacks details including ticket ID, steps to reproduce, expected results, actual results, defect triage, severity, priority. In my manual check of the checkout page, pressing Space in the card-number field left the displayed value unchanged and showed no error. Pasting a card number with spaces also worked normally, the field kept the digits and ignored the spaces. I could not reproduce the reported behavior in either check.

# Phase 2: Tests Automation

## NZ-01 · Death search and results overflow the mobile viewport

| Field | Details |
| :--- | :--- |
| **Defect ID** | NZ-01 |
| **Title / Summary** | Death search and results require horizontal scrolling at 390 px |
| **Description** | Both pages extend beyond the phone-width viewport. Visitors have to pan the whole page to reach off-screen content, including on the search form before a results table exists. |
| **Steps to Reproduce** | 1. Set Chromium’s device viewport to **390 × 844** with touch emulation and page zoom at **100%**. Open the public archive and choose **Deaths**.<br>2. On the search form, compare `document.documentElement.clientWidth` and `document.documentElement.scrollWidth` in DevTools.<br>3. Enter **Smith**, **John**, **01/01/1900** and **31/12/1905**. Focus **Submit Search** and press **Enter**.<br>4. Repeat the width measurements on the results page. Select the matching-records table in Elements and read `$0.getBoundingClientRect().width` in the console. |
| **Expected Result** | The form and page-level controls fit within 390 CSS px. A wide results table can scroll inside its own container while the rest of the page stays within the viewport. |
| **Actual Result** | On both pages, the viewport measured **390 px** and the document measured **984 px**, giving **594 px of horizontal overflow**. The results table measured **900 px**. |
| **Environment Details** | Linux x86_64 test runner, Chrome for Testing 145.0.7632.6 (headless Chromium), Playwright 1.58.0, mobile touch emulation at 390 × 844. |
| **Severity** | Medium |
| **Priority** | High |
| **Module / Feature Affected** | Historical death records → search form and results layout |
| **Reported By** | Wayal Yasin |
| **Reported On** | 27 November 2026 |
| **Attachments** | The `NZ-01` entry contains `viewport-widths` for both pages and the table. [Recorded measurements](evidence/run-summary.json) · [Mobile regression test](live/mobile.spec.ts) |
| **Status** | New |
| **Assigned To** | Unassigned |
| **Comments / Notes** | This affects both the entry form and the results. Keyboard submission completed the search. The 1440 px desktop run fit the viewport. Retest touch navigation on a physical phone after the layout change. |

## NZ-02 · Five death-search text fields have no accessible name

| Field | Details |
| :--- | :--- |
| **Defect ID** | NZ-02 |
| **Title / Summary** | Five textboxes on Death Search have empty accessible names |
| **Description** | The form shows text beside each field, but the browser exposes the fields as unnamed textboxes. A screen-reader user navigating by form controls may have to infer each field’s purpose from surrounding content. |
| **Steps to Reproduce** | 1. Open the public archive and choose **Deaths**.<br>2. Inspect the family-name textbox in DevTools and open **Accessibility**. Read the computed **Name**.<br>3. Repeat for given names, search-from date, search-to date and registration number. Compare each computed name with the label displayed beside the field. |
| **Expected Result** | Each textbox has a distinct accessible name corresponding to its visible label. The two date fields identify the start and end of the range. |
| **Actual Result** | All **five** textboxes had empty accessible names. Their HTML field names were `dsur`, `dfirst`, `ddate_lower`, `ddate_upper` and `natno`. |
| **Environment Details** | Linux x86_64 desktop test runner, Chrome for Testing 145.0.7632.6 (headless Chromium), Playwright 1.58.0, 1440 × 900. Examined using Chromium’s accessibility semantics. |
| **Severity** | Medium |
| **Priority** | High |
| **Module / Feature Affected** | Historical death records → search form accessibility |
| **Reported By** | Wayal Yasin |
| **Reported On** | 27 November 2026 |
| **Attachments** | The `NZ-02` entry lists the affected controls in `field-label-audit`. [Field audit](evidence/run-summary.json) · [Accessible-name regression test](live/records.spec.ts) |
| **Status** | New |
| **Assigned To** | Unassigned |
| **Comments / Notes** | All five visible text inputs were affected, including the registration-number search alternative. Verify the label associations in the accessibility tree and retest navigation with a screen reader. |

## NZ-03 · The shopping basket reports rejected scripts and styles

| Field | Details |
| :--- | :--- |
| **Defect ID** | NZ-03 |
| **Title / Summary** | The browser reports asset-integrity and content-policy errors during basket review |
| **Description** | Chromium reports rejected scripts, event handlers and styles as the visitor reviews the basket. The basket still recalculates and displays guest confirmation. The effect on later payment steps is unknown. |
| **Steps to Reproduce** | 1. Open DevTools → **Console**, enable **Preserve log** and clear the console.<br>2. In the public archive, choose **Deaths**. Search for **John Smith** from **01/01/1900** to **31/12/1905** and open **Order Product** on the first result.<br>3. Add one death certificate and one printout. Choose **Proceed to Checkout** to open the basket.<br>4. Mark the certificate for deletion, select **Update**, then select **Continue to Checkout**. Inspect the preserved console entries for `basket.dia.govt.nz/maintainBasket.aspx` and stop at **Order Confirmation**. |
| **Expected Result** | The basket loads its intended assets, applies the styles and handlers its controls depend on, and reaches confirmation without integrity or content-policy errors. |
| **Actual Result** | Across the recorded flow, Chromium logged **6** asset-integrity digest mismatches, **3** inline-script policy messages, **16** inline-style policy messages and **2** inline-event-handler policy messages. The total changed from **NZ$61** to **NZ$26**, confirmation rendered, and the run recorded **0** uncaught page errors. |
| **Environment Details** | Linux x86_64 desktop test runner, Chrome for Testing 145.0.7632.6 (headless Chromium), Playwright 1.58.0, 1440 × 900. Guest basket on `basket.dia.govt.nz`. |
| **Severity** | Low |
| **Priority** | Medium |
| **Module / Feature Affected** | Guest checkout → basket updates and order confirmation |
| **Reported By** | Wayal Yasin |
| **Reported On** | 27 November 2026 |
| **Attachments** | The L3 entry records `consoleMessagesByCategory`, `uncaughtPageErrors` and the observed totals. [Console counts and checkout evidence](evidence/run-summary.json) · [Basket test](live/records.spec.ts) |
| **Status** | New |
| **Assigned To** | Unassigned |
| **Comments / Notes** | The browser identified the basket’s jQuery bundle and terms-control script among the affected assets. Medium priority reflects their use in checkout. Repeat on another network and compare asset versions before attributing a cause. |

## Phase 2 checkout observations

- On the New Zealand billing form, leaving a previously edited postcode blank showed “Enter a ZIP / postal code”. Entering **6011** cleared the message. Refreshing with a partial alternate billing postcode restored **Same as shipping address** and cleared the partial value.
- For the NZ$26 death printout, **Email** delivery was free and **Courier** added NZ$7. Returning to **Email** restored the total to NZ$26.
- On Windcave, typing an extra Space left the card field unchanged. Pasting a synthetic number with regular or irregular spaces produced the same display as typing the digits alone. Windcave displayed four groups of four digits with its own separators.
- The expiry selector omitted the previous year. It allowed the previous month in the current year and showed no visible expiry error when focus left the selector. Refreshing cleared both the partial card number and the selected expiry. The test stopped before Windcave **Submit**. [Checkout test](live/checkout.ts) · [Recorded run](evidence/run-summary.json)
- During the 27 November merchant checkout run, the browser recorded eight `StorefrontMissingToken` exceptions and two generic `Error` exceptions on `ecommerce.dia.govt.nz`. All checkout assertions passed. Optional network requests were restricted during this run, so the cause and impact on an ordinary checkout are unverified. Windcave recorded zero submit attempts. [Recorded run](evidence/run-summary.json)
