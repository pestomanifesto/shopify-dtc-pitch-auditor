# Shopify DTC & Hemp Brand Pitch Auditor (Revenue Leaks, Tech Stack & COA Signals)

Audit any **Shopify DTC, Hemp/THCA, or Supplement storefront** in ~1–2 seconds using pure HTTP (no headless browser overhead). Designed specifically for **Clay.com enrichment tables, n8n workflows, outbound agencies, and AI sales agents** via MCP.

Instead of generic scraped bios, this Actor inspects live storefront signals that buyers actually reply to:
- **Live Inventory & Out-of-Stock Leaks** via `/products.json?limit=250`: exact `outOfStockRatePercent`, sold-out SKU samples, min/avg/median/max pricing, and catalog freshness (`daysSinceLastCatalogUpdate`).
- **35+ MarTech & Ad Pixel Stack Detection:** Meta Pixel, TikTok Pixel, Google Ads/GA4/GTM, Pinterest, Snap, Reddit, Clarity, Hotjar, Klaviyo, Omnisend, Mailchimp, Postscript, Attentive, Yotpo SMSBump, Recharge, Skio, Loop, Smartrr, Bold, Appstle, Judge.me, Okendo, Yotpo Reviews, Stamped, Loox, Junip, Gorgias, Zendesk, Intercom, Tidio, Rebuy, AfterSell, Zipify, Smile.io, LoyaltyLion, AgeChecker.Net, accessiBe, and more.
- **Hemp / THCA / Supplement COA Compliance Signals:** Discovers COA / Lab Results hubs, counts raw manually hosted `.pdf` COAs vs official ISO-17025 lab portal embeds (Kaycha/YourCOA, ACS, SC Labs, Confident LIMS, Encore, Botanacor), and checks 21+ age-gates, FDA DSHEA disclaimers, Prop 65, and 2018 Farm Bill claims.
- **Deterministic `agencyPitchScore` (0–100) + Zero-LLM Evidence-Grounded `coldEmailHook`:** Ready to pipe straight into Clay, Instantly, Smartlead, or HubSpot with zero hallucinated stats.
- **Strict Zero-Billing on Failures:** Password-protected storefronts, Cloudflare challenges, unreachable domains, and SSRF-blocked URLs are **never billed**.

---

## Pay-Per-Event (PPE) Pricing

| Event | Price (USD) | Charged When |
|---|---|---|
| `apify-actor-start` | `$0.00005` | Once per Actor run |
| `store-audited` | `$0.025` | Once per successfully fetched & audited store (`AUDITED` or `NOT_SHOPIFY_AUDITED`). **Never charged** for `PASSWORD_PROTECTED`, `BOT_BLOCKED`, `UNREACHABLE`, `SSRF_BLOCKED`, or `ERROR`. |

---

## Quick Start (Apify REST API v2 / Clay / n8n)

```bash
curl -X POST \
  "https://api.apify.com/v2/actors/pestomanifesto~shopify-dtc-pitch-auditor/run-sync-get-dataset-items?timeout=90" \
  -H "Authorization: Bearer YOUR_APIFY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "domains": ["examplebrand.com", "examplehempstore.com"],
    "checkCoaPages": true,
    "includeProductsSample": true
  }'
```

### Included Automation Templates
- **Clay.com Recipe:** `clay-recipe.json` (maps 17 flat enrichment columns directly into Clay tables).
- **n8n 3.0 Workflows (`n8n-workflows/`):**
  1. `01-free-shopify-pitch-leak-sheet.json` — Webhook/List -> Apify Pitch Audit -> Google Sheets + Slack/Gmail alert on `HOT` leads (score >= 65).
  2. `02-hemp-brand-coa-prospect-finder.json` — Scans Hemp/THCA Shopify brands for manual PDF COAs or missing COA hubs and logs warm outreach leads with custom hooks.

---

## Revenue Leak Rules Detected

| Leak Code | Severity | Points | Trigger Condition |
|---|---|---|---|
| `RUNNING_ADS_WITHOUT_EMAIL_SMS` | HIGH | +26 | Active paid ad pixel (Meta/TikTok/Google/Pinterest/Snap/Reddit) with zero Email/SMS retention tools detected |
| `HIGH_OUT_OF_STOCK_RATE` | HIGH | +22 | >= 25% of sampled `/products.json` variants currently unavailable |
| `HEMP_MISSING_COA_HUB` | HIGH | +22 | Classified `hemp_thca_cbd` with no discoverable COA hub, PDFs, or lab portal embeds |
| `NO_SUBSCRIPTION_ON_CONSUMABLES` | HIGH | +20 | Consumable vertical (`hemp_thca_cbd`, `supplements_wellness`, `cosmetics_beauty`, `food_beverage`, `pet_care`) without Recharge/Skio/Loop/Smartrr/Appstle |
| `HEMP_MANUAL_PDF_COAS` | HIGH | +20 | Classified `hemp_thca_cbd` hosting raw `.pdf` COAs without official lab portal integration |
| `MODERATE_OUT_OF_STOCK_RATE` | MEDIUM | +12 | 12%–24.9% of sampled variants currently unavailable |
| `NO_REVIEWS_WIDGET` | MEDIUM | +12 | Active Shopify store with no Judge.me/Okendo/Yotpo/Loox/Stamped/Junip detected |
| `HEMP_MISSING_AGE_GATE` | MEDIUM | +10 | Classified `hemp_thca_cbd` without AgeChecker.Net or 21+ age-gate markup |
| `NO_HELPDESK_OR_CHAT` | LOW | +8 | Shopify store without Gorgias/Zendesk/Intercom/Tidio/Crisp |
| `NO_UPSELL_OR_LOYALTY` | LOW | +8 | >= 8 products without Rebuy/AfterSell/Smile.io/LoyaltyLion |
| `MISSING_SEO_META_DESCRIPTION` | LOW | +6 | Missing or too-short homepage meta description |

---

## Pairs Directly With Our Cannabis & Hemp Compliance Suite
Use `shopify-dtc-pitch-auditor` to find Hemp/THCA Shopify brands hosting manual PDF COAs, then automate their compliance pipeline with:
1. **`pestomanifesto/cannabis-hemp-coa-extractor`** — Extracts structured cannabinoids, terpenes, heavy metals, pesticides, and Farm Bill 0.3% compliance from COA PDFs.
2. **`pestomanifesto/cannabis-coa-qr-verifier`** — Verifies COA QR links against 18+ official ISO-17025 lab portals to catch spoofed domains and tampered PDFs.

---

## Local Development & Verification

```bash
npm install
npm run typecheck
npm test
node scripts/deploy-to-apify.mjs --dry-run
```

> **Compliance Note:** This Actor inspects publicly accessible storefront HTML and public Shopify `/products.json` endpoints only. It respects password-protected stores and bot-protection walls without attempting bypasses, and enforces strict SSRF protection against private or internal network targets.
