import assert from 'node:assert/strict';
import test from 'node:test';

import { extractPublicContacts, parseShopifyProductsJson } from '../catalogAnalyzer.js';
import { assertPublicUrl, detectStorefrontBlock, normalizeStoreUrl } from '../http.js';
import { auditStore, resolveStoreJobs } from '../main.js';
import { detectTechStack } from '../stackDetector.js';

const DEMO_HEMP_HTML = `<!doctype html>
<html lang="en">
<head>
  <title>Peak Leaf Hemp Co. | THCA Flower & Gummies</title>
  <meta name="description" content="Small-batch Farm Bill compliant THCA flower and hemp gummies.">
  <link rel="stylesheet" href="https://cdn.shopify.com/s/files/1/0555/assets/theme.css">
  <script>window.Shopify = { shop: 'peak-leaf-hemp.myshopify.com', currency: { active: 'USD' }, theme: { name: 'Dawn', id: 120001 } };</script>
  <script src="https://connect.facebook.net/en_US/fbevents.js"></script>
  <script src="https://analytics.tiktok.com/i18n/pixel/events.js"></script>
  <script src="https://www.googletagmanager.com/gtag/js?id=G-DEMO1234"></script>
</head>
<body>
  <header><a href="/pages/lab-results">Lab Results & COAs</a></header>
  <main>
    <h1>THCA Hemp Flower</h1>
    <a href="https://cdn.shopify.com/s/files/1/0555/files/sour-diesel-coa-2026.pdf">Sour Diesel COA</a>
    <a href="https://cdn.shopify.com/s/files/1/0555/files/blue-dream-coa-2026.pdf">Blue Dream COA</a>
  </main>
  <footer>
    <p>Questions? Email hello@peakleafhemp.example.com or call (512) 555-0199. Asset icon@2x.png & error@sentry.io ignored.</p>
    <a href="https://instagram.com/peakleafhemp">IG</a>
    <a href="https://tiktok.com/@peakleafhemp">TikTok</a>
    <p>Contains less than 0.3% Delta-9 THC under the 2018 Farm Bill. These statements have not been evaluated by the FDA.</p>
  </footer>
</body>
</html>`;

const DEMO_HEMP_PRODUCTS_JSON = JSON.stringify({
    products: [
        {
            id: 101,
            title: 'Sour Diesel THCA Flower 3.5g',
            handle: 'sour-diesel-thca',
            product_type: 'THCA Flower',
            tags: ['thca', 'hemp', 'flower'],
            updated_at: '2026-12-25T12:00:00Z',
            variants: [
                { id: 1, title: '3.5g', price: '40.00', available: true },
                { id: 2, title: '7g', price: '75.00', available: false },
                { id: 3, title: '14g', price: '140.00', available: false },
            ],
        },
        {
            id: 102,
            title: 'Blue Dream Pre-Rolls',
            handle: 'blue-dream-prerolls',
            product_type: 'Pre-Rolls',
            tags: ['thca', 'hemp'],
            updated_at: '2026-12-20T12:00:00Z',
            variants: [
                { id: 4, title: '5-Pack', price: '35.00', available: true },
                { id: 5, title: '10-Pack', price: '60.00', available: false },
            ],
        },
    ],
});

test('parses Shopify /products.json out-of-stock rate, pricing stats, and OOS samples accurately', () => {
    const { metrics } = parseShopifyProductsJson(
        DEMO_HEMP_PRODUCTS_JSON,
        'https://peakleafhemp.example.com',
        true,
        Date.parse('2026-12-30T12:00:00Z'),
    );

    assert.equal(metrics.productsEndpointAccessible, true);
    assert.equal(metrics.totalProductsSampled, 2);
    assert.equal(metrics.totalVariantsSampled, 5);
    assert.equal(metrics.availableVariants, 2);
    assert.equal(metrics.outOfStockVariants, 3);
    assert.equal(metrics.outOfStockRatePercent, 60);
    assert.equal(metrics.priceMin, 35);
    assert.equal(metrics.priceMax, 140);
    assert.equal(metrics.priceAvg, 70);
    assert.equal(metrics.priceMedian, 60);
    assert.equal(metrics.daysSinceLastCatalogUpdate, 5);
    assert.equal(metrics.outOfStockSample[0]?.title, 'Sour Diesel THCA Flower 3.5g');
    assert.equal(metrics.outOfStockSample[0]?.productUrl, 'https://peakleafhemp.example.com/products/sour-diesel-thca');
});

test('detects 35+ MarTech tools, ad pixels, retention, subscriptions, reviews, and Shopify theme metadata', () => {
    const richHtml = `
      <script>window.Shopify = { shop: 'elite-dtc.myshopify.com', currency: { active: 'USD' }, theme: { name: 'Impulse' } };</script>
      <script src="https://connect.facebook.net/en_US/fbevents.js"></script>
      <script src="https://static.klaviyo.com/onsite/js/klaviyo.js"></script>
      <script src="https://sdk.postscript.io/sdk.bundle.js"></script>
      <script src="https://static.rechargecdn.com/assets/static/js/widget.min.js"></script>
      <script src="https://cdn.judge.me/assets/installed.js"></script>
      <script src="https://config.gorgias.chat/gorgias-chat-bundle-loader.js"></script>
      <script src="https://cdn.rebuyengine.com/onsite/js/rebuy.js"></script>
      <script src="https://js.smile.io/v1/smile-shopify.js"></script>
      <script src="https://cdn.agechecker.net/static/popup/v1/popup.js"></script>
    `;
    const stack = detectTechStack(richHtml, { 'x-shopify-stage': 'production' }, true);

    assert.equal(stack.isShopify, true);
    assert.equal(stack.shopifyShopDomain, 'elite-dtc.myshopify.com');
    assert.equal(stack.shopifyThemeName, 'Impulse');
    assert.equal(stack.currency, 'USD');
    assert.equal(stack.isRunningPaidAds, true);
    assert.equal(stack.hasEmailSms, true);
    assert.equal(stack.hasSubscriptions, true);
    assert.equal(stack.hasReviews, true);
    assert.equal(stack.hasSupportChat, true);
    assert.equal(stack.hasUpsellCro, true);
    assert.equal(stack.hasLoyalty, true);
    assert.ok(stack.emailSms.includes('Klaviyo'));
    assert.ok(stack.emailSms.includes('Postscript SMS'));
    assert.ok(stack.subscriptions.includes('Recharge'));
    assert.ok(stack.reviews.includes('Judge.me'));
    assert.ok(stack.complianceTools.includes('AgeChecker.Net'));
});

test('scores leaky Hemp/THCA Shopify store as HOT with manual PDF COAs, OOS leak, and evidence-grounded coldEmailHook', async () => {
    const result = await auditStore(
        {
            domain: 'peakleafhemp.example.com',
            brandName: 'Peak Leaf Hemp Co.',
            inlineHtml: DEMO_HEMP_HTML,
            inlineProductsJson: DEMO_HEMP_PRODUCTS_JSON,
        },
        {
            targetVertical: 'all',
            checkCoaPages: true,
            includeProductsSample: true,
            timeoutMs: 10000,
        },
    );

    assert.equal(result.auditStatus, 'AUDITED');
    assert.equal(result.isShopify, true);
    assert.equal(result.inferredVertical, 'hemp_thca_cbd');
    assert.equal(result.isConsumableBrand, true);
    assert.equal(result.pitchPriority, 'HOT');
    assert.ok(result.agencyPitchScore >= 80, `Expected HOT score >= 80, got ${result.agencyPitchScore}`);
    assert.equal(result.topLeakCode, 'RUNNING_ADS_WITHOUT_EMAIL_SMS');
    assert.equal(result.manualPdfCoaCount, 2);
    assert.equal(result.usesLabPortalEmbed, false);
    assert.equal(result.hasAgeGate, false);
    assert.equal(result.hasFdaDisclaimer, true);
    assert.equal(result.primaryEmail, 'hello@peakleafhemp.example.com');
    assert.ok(result.revenueLeaks.some((l) => l.code === 'HIGH_OUT_OF_STOCK_RATE'));
    assert.ok(result.revenueLeaks.some((l) => l.code === 'NO_SUBSCRIPTION_ON_CONSUMABLES'));
    assert.ok(result.revenueLeaks.some((l) => l.code === 'HEMP_MANUAL_PDF_COAS'));
    assert.ok(result.coldEmailHook && result.coldEmailHook.includes('Peak Leaf Hemp Co.'));
    assert.ok(result.coldEmailHook && result.coldEmailHook.includes('60%'));
});

test('well-optimized Shopify store with Klaviyo, Recharge, Judge.me, Gorgias, and lab portal embed avoids false leaks', async () => {
    const cleanHtml = `<!doctype html><html><head>
      <title>WellBuilt Hemp</title>
      <meta name="description" content="Third-party ISO-17025 lab verified hemp wellness products with subscriptions.">
      <script>window.Shopify = { shop: 'wellbuilt.myshopify.com', currency: { active: 'USD' }, theme: { name: 'Prestige' } };</script>
      <script src="https://connect.facebook.net/en_US/fbevents.js"></script>
      <script src="https://static.klaviyo.com/onsite/js/klaviyo.js"></script>
      <script src="https://static.rechargecdn.com/assets/static/js/widget.min.js"></script>
      <script src="https://cdn.judge.me/assets/installed.js"></script>
      <script src="https://config.gorgias.chat/gorgias-chat-bundle-loader.js"></script>
      <script src="https://cdn.rebuyengine.com/onsite/js/rebuy.js"></script>
      <script src="https://cdn.agechecker.net/static/popup/v1/popup.js"></script>
    </head><body>
      <a href="https://verify.acslabcannabis.com/coa/12345">Verified ACS Lab Portal</a>
    </body></html>`;

    const cleanProducts = JSON.stringify({
        products: [
            {
                id: 1,
                title: 'CBD Drops',
                handle: 'cbd-drops',
                product_type: 'CBD Tincture',
                tags: ['cbd', 'hemp'],
                variants: [
                    { id: 1, title: '1000mg', price: '55.00', available: true },
                    { id: 2, title: '2000mg', price: '95.00', available: true },
                    { id: 3, title: '3000mg', price: '130.00', available: true },
                ],
            },
        ],
    });

    const result = await auditStore(
        {
            domain: 'wellbuilt.example.com',
            inlineHtml: cleanHtml,
            inlineProductsJson: cleanProducts,
        },
        {
            targetVertical: 'all',
            checkCoaPages: true,
            includeProductsSample: true,
            timeoutMs: 10000,
        },
    );

    assert.equal(result.auditStatus, 'AUDITED');
    assert.equal(result.revenueLeaks.length, 0);
    assert.equal(result.usesLabPortalEmbed, true);
    assert.equal(result.hasAgeGate, true);
    assert.equal(result.pitchPriority, 'SKIP');
});

test('silent-failure detector flags Shopify password gates and Cloudflare challenges without billing', async () => {
    const pwHtml = '<html><body><h1>Opening Soon</h1><form action="/password"><input type="password">Enter store using password Shopify</form></body></html>';
    assert.equal(detectStorefrontBlock(pwHtml, 200, 'https://locked.example.com/password'), 'PASSWORD_PROTECTED');

    const cfHtml = '<html><head><title>Just a moment...</title></head><body><script src="/cdn-cgi/challenge-platform/h/g/orchestrate/chl_page/v1"></script></body></html>';
    assert.equal(detectStorefrontBlock(cfHtml, 200, 'https://protected.example.com'), 'BOT_BLOCKED');

    const res = await auditStore(
        { domain: 'protected.example.com', inlineHtml: cfHtml },
        { targetVertical: 'all', checkCoaPages: true, includeProductsSample: true, timeoutMs: 5000 },
    );
    assert.equal(res.auditStatus, 'BOT_BLOCKED');
    assert.equal(res.billed, false);
});

test('SSRF guard blocks localhost, private IPs, metadata endpoints, and non-HTTP protocols', async () => {
    await assert.rejects(() => assertPublicUrl('http://127.0.0.1/products.json'), /SSRF_BLOCKED/);
    await assert.rejects(() => assertPublicUrl('http://169.254.169.254/latest/meta-data/'), /SSRF_BLOCKED/);
    await assert.rejects(() => assertPublicUrl('http://10.0.0.5/'), /SSRF_BLOCKED/);
    await assert.rejects(() => assertPublicUrl('http://localhost:3000/'), /SSRF_BLOCKED/);
    await assert.rejects(() => assertPublicUrl('file:///etc/passwd'), /SSRF_BLOCKED/);

    const ssrfRes = await auditStore(
        { domain: 'http://127.0.0.1' },
        { targetVertical: 'all', checkCoaPages: false, includeProductsSample: false, timeoutMs: 5000 },
    );
    assert.equal(ssrfRes.auditStatus, 'SSRF_BLOCKED');
    assert.equal(ssrfRes.billed, false);
});

test('filters noise emails and extracts clean public contacts and social handles', () => {
    const contacts = extractPublicContacts(DEMO_HEMP_HTML);
    assert.deepEqual(contacts.emails, ['hello@peakleafhemp.example.com']);
    assert.ok(contacts.phones.includes('(512) 555-0199'));
    assert.equal(contacts.socials.instagram, 'https://instagram.com/peakleafhemp');
    assert.equal(contacts.socials.tiktok, 'https://tiktok.com/@peakleafhemp');
});

test('normalizes bare domains and auto-ignores demoInlineStoreAudit when real domains are supplied', () => {
    assert.deepEqual(normalizeStoreUrl('www.AllBirds.com/'), {
        url: 'https://www.allbirds.com',
        domain: 'allbirds.com',
    });

    const jobsWithReal = resolveStoreJobs({
        domains: ['realbrand.com'],
        demoInlineStoreAudit: { domain: 'demo-peakhemp.example.com', inlineHtml: '<html></html>' },
    });
    assert.equal(jobsWithReal.length, 1);
    assert.equal(jobsWithReal[0]?.domain, 'realbrand.com');

    const jobsDemoOnly = resolveStoreJobs({
        demoInlineStoreAudit: { domain: 'demo-peakhemp.example.com', inlineHtml: '<html></html>' },
    });
    assert.equal(jobsDemoOnly.length, 1);
    assert.equal(jobsDemoOnly[0]?.domain, 'demo-peakhemp.example.com');
});
