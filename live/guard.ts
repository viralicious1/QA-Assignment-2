import { test as base, expect, type Request } from '@playwright/test';
import { archiveHost, basketHost } from './portal';

export const checkoutHost = 'ecommerce.dia.govt.nz';
export const gatewayHost = 'sec.windcave.com';
const assetTypes = new Set(['image', 'stylesheet', 'script', 'font']);
const merchantQueries = new Set(['PrivacyBannerSettings', 'MerchantTranslations']);
function storefrontRead(request: Request, url: URL) {
  if (request.method() !== 'POST' || !/^\/api\/(unstable|\d{4}-\d{2})\/graphql\.json$/.test(url.pathname)) return false;
  const query = request.postDataJSON()?.query;
  return typeof query === 'string' && /^\s*(query\b|\{)/.test(query) && !/\b(mutation|subscription)\b/.test(query);
}

const draftOperations = new Set(['Proposal', 'ActivatedExtensionMetafields', 'ExtensionMetafields']);

function archiveOperation(url: URL) {
  const pair = [...url.searchParams].find(([key]) => key.toLowerCase() === 'path');
  return (pair?.[1] || '').split('?')[0].replace(/^\//, '').toLowerCase();
}

type CheckoutState = {
  merchantOpened: boolean;
  windcaveRequested: boolean;
  merchantSubmitSent: boolean;
  gatewayPage: string;
};

function archiveRequest(request: Request, url: URL, state: CheckoutState) {
  const path = url.pathname.toLowerCase();
  const operation = archiveOperation(url);
  const method = request.method();
  if (method === 'GET' || method === 'HEAD') {
    if (!request.isNavigationRequest()) return assetTypes.has(request.resourceType());
    if (url.hostname === basketHost) return path === '/maintainbasket.aspx';
    return path === '/search/' || (path === '/search/search' &&
      ['queryentry.m', 'deathselect.m', 'cartrecordsubmit.m', 'returntoresults.m'].includes(operation));
  }
  if (method !== 'POST' || !request.isNavigationRequest()) return false;
  const fields = new URLSearchParams(request.postData() || '');
  if (url.hostname === archiveHost && path === '/search/search') {
    if (operation === 'querysubmit.m') return fields.has('dsur') && fields.has('ddate_lower');
    return operation === 'addtocart.m' && fields.has('ZBDC') && fields.has('ZBDP1875');
  }
  if (url.hostname !== basketHost || path !== '/maintainbasket.aspx') return false;
  const buttons = [...fields.keys()].filter(k => /Button$/i.test(k));
  if (buttons.length !== 1) return false;
  if (/\$(UpdateButton|CheckoutButton)$/.test(buttons[0])) return true;
  const prefix = 'ctl00$BodyContentPlaceholder$';
  if (!state.merchantOpened && buttons[0] === prefix + 'ProcessButton' &&
      fields.get(buttons[0]) === 'Proceed to Payment' &&
      fields.has(prefix + 'TermsAndConditionsControl$cbAcceptTandC')) {
    state.merchantOpened = true;
    return true;
  }
  return false;
}

function merchantRequest(request: Request, url: URL, state: CheckoutState) {
  const path = url.pathname;
  const method = request.method();
  if (path === '/checkouts/internal/graphql/persisted') {
    const name = url.searchParams.get('operationName');
    if (method === 'GET') return merchantQueries.has(name || '');
    if (method !== 'POST') return false;
    const body = request.postDataJSON();
    if (!body || body.query || typeof body.operationName !== 'string' || (name && body.operationName !== name)) return false;
    if (draftOperations.has(body.operationName)) return true;
    if (!state.windcaveRequested) return false;
    if (body.operationName === 'PollForReceipt') return state.merchantSubmitSent;
    // The merchant starts one off-site Windcave session. The gateway has a separate form.
    if (body.operationName === 'SubmitForCompletion' && !state.merchantSubmitSent) {
      state.merchantSubmitSent = true;
      return true;
    }
    return false;
  }
  if (method !== 'GET' && method !== 'HEAD') return false;
  if (request.isNavigationRequest()) {
    if (path.startsWith('/cdn/shopifycloud/checkout-web/assets/') && /\.html$/.test(path)) return true;
    if (/^\/\d+\/invoices\/[\w-]+$/.test(path)) return true;
    if (!path.startsWith('/checkouts/')) return false;
    // Shopify localizes its checkout URL (for example en and en-NZ). A refresh
    // can reuse the exact guest document that the merchant has already opened.
    const current = new URL(request.frame().url());
    return (url.origin === current.origin && path === current.pathname) ||
      /^\/checkouts\/do\/[\w-]+(?:\/[a-z]{2}(?:-[a-z]{2})?)?(?:\/processing)?\/?$/i.test(path);
  }
  return path.startsWith('/cdn/') || path === '/private_access_tokens';
}

function permitted(request: Request, state: CheckoutState) {
  const url = new URL(request.url());
  if (url.protocol !== 'https:') return false;
  const host = url.hostname;
  if (host.endsWith('.shopifysvc.com') || /\/monorail\/|^\/api\/collect\/?$/.test(url.pathname)) return false;
  if (host === archiveHost || host === basketHost) return archiveRequest(request, url, state);
  if (!state.merchantOpened) return false;
  if (host === checkoutHost) return storefrontRead(request, url) || merchantRequest(request, url, state);
  if (host === 'dia-nz-production.myshopify.com') return storefrontRead(request, url);
  // No gateway write method can pass this point, including a scripted form submission.
  if (request.method() !== 'GET' && request.method() !== 'HEAD') return false;
  if (host === gatewayHost && state.merchantSubmitSent) {
    if (request.isNavigationRequest()) {
      if (!/^\/pxmi3\/[a-z0-9]+$/i.test(url.pathname)) return false;
      if (!state.gatewayPage) state.gatewayPage = url.href;
      return url.href === state.gatewayPage;
    }
    return assetTypes.has(request.resourceType()) && /^\/(pxmi3\/|pxmi3rc\/|pxpay\/images\/)/i.test(url.pathname);
  }
  if (host === 'cdn.shopify.com') return /^\/(cdn|s)\//.test(url.pathname);
  if (host === 'checkout.pci.shopifyinc.com') return /^\/build\/[\w./-]+\.(js|css|html|svg|woff2?)$/.test(url.pathname);
  if (host === 'extensions.shopifycdn.com') return /\.(js|css|html|svg|woff2?)$/.test(url.pathname);
  if (host === 'fonts.shopifycdn.com') return /\.woff2?$/.test(url.pathname);
  return host === 'checkout.shopify.com' && /^\/\d+\/sandboxes\/autocomplete$/.test(url.pathname);
}

function signal<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}
type SearchHold = {
  seen: ReturnType<typeof signal<void>>;
  decision: ReturnType<typeof signal<'continue' | 'abort'>>;
};
type LiveGuard = { holdSearch(): SearchHold; openWindcave(): Promise<void> };

export const test = base.extend<{ guard: LiveGuard }>({
  guard: [async ({ context, page }, use, info) => {
    const state: CheckoutState = { merchantOpened: false, windcaveRequested: false, merchantSubmitSent: false, gatewayPage: '' };
    const blocked: string[] = [], finalActions: string[] = [], errors: string[] = [], browserErrors: string[] = [];
    const hostedErrors: Record<string, number> = {};
    let backgroundBlocked = 0, gatewayBackgroundWritesBlocked = 0, gatewayWriteResponses = 0;
    let reads = 0, writes = 0;
    let pending: SearchHold | undefined;
    // Drop telemetry in Chromium itself, before any checkout session or page script exists.
    const network = await context.newCDPSession(page);
    await network.send('Network.enable');
    await network.send('Network.setBlockedURLs', { urls: ['*://*.shopifysvc.com/*', '*/monorail/*', '*/api/collect*'] });
    await context.exposeBinding('__recordFinalAction', () => { finalActions.push('Windcave submit attempt'); });
    await context.addInitScript(host => {
      if (location.hostname !== host) return;
      const stop = (event: Event) => {
        event.preventDefault(); event.stopImmediatePropagation();
        void (window as unknown as { __recordFinalAction(): Promise<void> }).__recordFinalAction();
      };
      document.addEventListener('submit', stop, true);
      document.addEventListener('keydown', e => { if (e.key === 'Enter') stop(e); }, true);
      document.addEventListener('click', e => {
        if (e.target instanceof Element && e.target.closest('button[type=submit],button:not([type]),input[type=submit],input[type=image]')) stop(e);
      }, true);
    }, gatewayHost);
    await context.routeWebSocket('**/*', ws => ws.close());
    context.on('response', response => {
      if (new URL(response.url()).hostname === gatewayHost && !['GET', 'HEAD'].includes(response.request().method())) gatewayWriteResponses++;
    });
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (!permitted(request, state)) {
        if (url.hostname === gatewayHost && !['GET', 'HEAD'].includes(request.method())) {
          if (request.isNavigationRequest()) finalActions.push('Windcave form request');
          else gatewayBackgroundWritesBlocked++;
        } else if (url.hostname === archiveHost || url.hostname === basketHost || request.isNavigationRequest()) {
          // Checkout URLs can contain session identifiers. Keep only the host and resource type.
          blocked.push([request.method(), url.hostname, request.resourceType()].join(' '));
        } else backgroundBlocked++;
        return route.abort('blockedbyclient');
      }
      if (request.method() === 'POST') writes++; else reads++;
      if (pending && request.method() === 'POST' && archiveOperation(url) === 'querysubmit.m') {
        const hold = pending; pending = undefined;
        hold.seen.resolve();
        if (await hold.decision.promise === 'abort') return route.abort('aborted');
      }
      return route.continue();
    });
    page.on('pageerror', err => {
      if (!state.merchantOpened) { errors.push(err.message); return; }
      // Hosted content runs with optional network destinations blocked. Record its
      // exceptions separately so a guard-induced failure is not attributed to the archive.
      const host = new URL(page.url()).hostname;
      const key = host + ' ' + err.name;
      hostedErrors[key] = (hostedErrors[key] || 0) + 1;
    });
    page.on('console', message => {
      if (state.merchantOpened || message.type() !== 'error' || /ERR_BLOCKED_BY_CLIENT|ERR_ABORTED/.test(message.text())) return;
      const from = message.location().url;
      const path = from.startsWith('http') ? new URL(from).pathname : '(page)';
      browserErrors.push(message.text().split('\n')[0].slice(0, 160) + ' at ' + path);
    });
    await use({
      holdSearch() {
        pending = { seen: signal<void>(), decision: signal<'continue' | 'abort'>() };
        return pending;
      },
      async openWindcave() {
        expect(new URL(page.url()).hostname).toBe(checkoutHost);
        await expect(page.getByRole('heading', { name: 'Windcave Payments', exact: true })).toBeVisible();
        await expect(page.getByText("You'll be redirected to Windcave Payments to complete your purchase", { exact: true })).toBeVisible();
        expect(state.windcaveRequested, 'Only one merchant handoff per run').toBe(false);
        state.windcaveRequested = true;
        await page.locator('#checkout-pay-button').click();
        await page.waitForURL(u => u.protocol === 'https:' && u.hostname === gatewayHost, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      }
    });
    await info.attach('live-observations', { contentType: 'application/json', body: JSON.stringify({
      reads, permittedPosts: writes, blocked, backgroundBlocked, finalActions, pageErrors: errors, hostedErrors, consoleErrors: browserErrors,
      merchantHandoffSent: state.merchantSubmitSent, gatewayBackgroundWritesBlocked, gatewayWriteResponses
    }) });
    expect({ blocked, finalActions, errors, gatewayWriteResponses }, 'Only the reviewed browsing and merchant handoff actions may run')
      .toEqual({ blocked: [], finalActions: [], errors: [], gatewayWriteResponses: 0 });
  }, { auto: true }]
});
export { expect };
