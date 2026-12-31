import type {
    CatalogMetrics,
    ComplianceSignals,
    PitchPriority,
    RevenueLeakFinding,
    StoreVertical,
    TechStackReport,
} from './types.js';

const LAB_PORTAL_SIGNATURES: Array<{ name: string; pattern: RegExp }> = [
    { name: 'Kaycha Labs / YourCOA', pattern: /yourcoa\.com/i },
    { name: 'ACS Laboratory', pattern: /acslabcannabis\.com/i },
    { name: 'SC Labs', pattern: /sclabs\.com/i },
    { name: 'Confident LIMS', pattern: /confidentcannabis\.com|confidentlims\.com/i },
    { name: 'Encore Labs', pattern: /encore-labs\.com/i },
    { name: 'Botanacor / SC Labs', pattern: /botanacor\.com/i },
    { name: 'Verde / Green Scientific', pattern: /greenscientificlabs\.com/i },
    { name: 'SDPharmLabs', pattern: /sdpharmlabs\.com/i },
    { name: 'Marin Analytics', pattern: /marinanalytics\.com/i },
    { name: 'KCA Labs', pattern: /kcalabs\.com/i },
    { name: 'Infinite Chemical Analysis', pattern: /infinitecal\.com/i },
];

export function discoverCoaHubCandidates(html: string, baseUrl: string): string[] {
    const found = new Set<string>();
    const anchorRe = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;

    while ((m = anchorRe.exec(html)) !== null) {
        const href = m[1].trim();
        const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const combined = `${href} ${text}`;

        if (
            /\b(coa|coas|lab[-\s]?results?|lab[-\s]?reports?|certificates?[-\s]+of[-\s]+analysis|third[-\s]?party[-\s]?lab)\b/i.test(combined)
            && !href.startsWith('mailto:')
            && !href.startsWith('javascript:')
            && !/\.pdf(\?|$)/i.test(href)
        ) {
            try {
                const resolved = new URL(href, baseUrl).toString();
                found.add(resolved);
            } catch {
                // ignore malformed href
            }
        }
    }

    return [...found].slice(0, 3);
}

export function extractComplianceSignals(
    homepageHtml: string,
    coaPageHtml: string | null,
    coaHubUrl: string | null,
    baseUrl: string,
    techStack: TechStackReport,
): ComplianceSignals {
    const combinedHtml = `${homepageHtml}\n${coaPageHtml ?? ''}`;

    // Extract PDF links that look like COAs / lab reports (or any PDF on a COA page)
    const pdfUrls = new Set<string>();
    const pdfRe = /https?:\/\/[^\s"'<>]+\.pdf(?:\?[^\s"'<>]*)?|(?:href|src)=["']([^"']+\.pdf(?:\?[^"']*)?)["']/gi;
    let m: RegExpExecArray | null;

    const scanForPdfs = (htmlSource: string, isDedicatedCoaPage: boolean) => {
        pdfRe.lastIndex = 0;
        while ((m = pdfRe.exec(htmlSource)) !== null) {
            const raw = m[1] ?? m[0];
            if (!raw) continue;
            const looksLikeCoa =
                isDedicatedCoaPage
                || /coa|lab|test|report|batch|lot|thca|cbd|hemp|delta|analysis|potency|certificate/i.test(raw);
            if (!looksLikeCoa) continue;
            try {
                pdfUrls.add(new URL(raw, baseUrl).toString());
            } catch {
                // ignore malformed
            }
        }
    };

    scanForPdfs(homepageHtml, false);
    if (coaPageHtml) {
        scanForPdfs(coaPageHtml, true);
    }

    const detectedLabPortals: string[] = [];
    for (const sig of LAB_PORTAL_SIGNATURES) {
        if (sig.pattern.test(combinedHtml)) {
            detectedLabPortals.push(sig.name);
        }
    }

    const hasAgeGate =
        techStack.complianceTools.includes('AgeChecker.Net')
        || /age[-_\s]?(gate|verif|check|modal|popup|confirm)/i.test(homepageHtml)
        || /\bare\s+you\s+(21|18)\+?/i.test(homepageHtml)
        || /\bmust\s+be\s+(21|18)\s+(years|or\s+older)/i.test(homepageHtml);

    const hasFdaDisclaimer =
        /not\s+been\s+evaluated\s+by\s+the\s+(food\s+and\s+drug\s+administration|fda)/i.test(combinedHtml)
        || /not\s+intended\s+to\s+diagnose,\s*treat,\s*cure/i.test(combinedHtml);

    const hasProp65Warning =
        /\bprop(?:osition)?\s*65\b/i.test(combinedHtml)
        || /p65warnings\.ca\.gov/i.test(combinedHtml);

    const mentionsFarmBill =
        /\b2018\s+farm\s+bill\b/i.test(combinedHtml)
        || /0\.3%\s*(delta[-\s]?9|Δ9|d9|thc)/i.test(combinedHtml);

    const discoveredHubLinks = discoverCoaHubCandidates(homepageHtml, baseUrl);
    const resolvedCoaHub = coaHubUrl ?? discoveredHubLinks[0] ?? null;

    return {
        hasCoaHub: Boolean(resolvedCoaHub || pdfUrls.size > 0 || detectedLabPortals.length > 0),
        coaHubUrl: resolvedCoaHub,
        manualPdfCoaCount: pdfUrls.size,
        sampleCoaPdfUrls: [...pdfUrls].slice(0, 10),
        usesLabPortalEmbed: detectedLabPortals.length > 0,
        detectedLabPortals,
        hasAgeGate,
        hasFdaDisclaimer,
        hasProp65Warning,
        mentionsFarmBill,
    };
}

export function evaluateRevenueLeaksAndScore(params: {
    brandName: string;
    domain: string;
    vertical: StoreVertical;
    isConsumable: boolean;
    targetVertical: 'all' | StoreVertical;
    hasMetaDescription: boolean;
    techStack: TechStackReport;
    catalog: CatalogMetrics;
    compliance: ComplianceSignals;
}): {
    revenueLeaks: RevenueLeakFinding[];
    agencyPitchScore: number;
    pitchPriority: PitchPriority;
    coldEmailHook: string;
} {
    const {
        brandName,
        domain,
        vertical,
        isConsumable,
        targetVertical,
        hasMetaDescription,
        techStack,
        catalog,
        compliance,
    } = params;

    const leaks: RevenueLeakFinding[] = [];
    const displayBrand = brandName || domain;

    // 1. Paid ads running with zero detected Email/SMS retention stack
    if (techStack.isRunningPaidAds && !techStack.hasEmailSms) {
        const pixels = techStack.adPixels.slice(0, 3).join(' + ');
        leaks.push({
            code: 'RUNNING_ADS_WITHOUT_EMAIL_SMS',
            severity: 'HIGH',
            scoreImpact: 26,
            title: 'Paid Ad Pixels Active Without Email/SMS Capture Stack',
            evidence: `Detected active ad pixels (${pixels}) with no Klaviyo, Omnisend, Postscript, or Attentive retention scripts on the storefront.`,
            recommendedOffer: 'Klaviyo + SMS welcome/abandoned-cart flow setup to recapture 20–35% of paid traffic.',
        });
    }

    // 2. Out-of-stock rate bleeding paid traffic & AOV
    if (catalog.outOfStockRatePercent !== null && catalog.totalVariantsSampled >= 3) {
        if (catalog.outOfStockRatePercent >= 25) {
            const sampleName = catalog.outOfStockSample[0]?.title;
            leaks.push({
                code: 'HIGH_OUT_OF_STOCK_RATE',
                severity: 'HIGH',
                scoreImpact: 22,
                title: `Severe Out-of-Stock Rate (${catalog.outOfStockRatePercent}% of Variants Sold Out)`,
                evidence: `${catalog.outOfStockVariants} of ${catalog.totalVariantsSampled} sampled Shopify variants (${catalog.outOfStockRatePercent}%) are currently unavailable${sampleName ? `, including "${sampleName}"` : ''}.`,
                recommendedOffer: 'Back-in-stock SMS/email waitlist automation + ad-spend pausing on sold-out SKUs.',
            });
        } else if (catalog.outOfStockRatePercent >= 12) {
            leaks.push({
                code: 'MODERATE_OUT_OF_STOCK_RATE',
                severity: 'MEDIUM',
                scoreImpact: 12,
                title: `Elevated Out-of-Stock Rate (${catalog.outOfStockRatePercent}% of Variants Sold Out)`,
                evidence: `${catalog.outOfStockVariants} of ${catalog.totalVariantsSampled} sampled variants (${catalog.outOfStockRatePercent}%) are sold out.`,
                recommendedOffer: 'Automated back-in-stock capture flows and inventory merchandising.',
            });
        }
    }

    // 3. Consumable DTC brand without subscription app
    if (isConsumable && !techStack.hasSubscriptions) {
        leaks.push({
            code: 'NO_SUBSCRIPTION_ON_CONSUMABLES',
            severity: 'HIGH',
            scoreImpact: 20,
            title: 'Consumable Brand Missing Subscribe-and-Save Engine',
            evidence: `Classified as a repeat-purchase ${vertical.replace(/_/g, '/')} brand with no detected Recharge, Skio, Loop, Smartrr, or Appstle subscription script.`,
            recommendedOffer: 'Subscribe & Save program rollout to lift 90-day customer LTV.',
        });
    }

    // 4. Hemp / Supplement COA & Compliance Opportunities (Dual-use lead gen!)
    if (vertical === 'hemp_thca_cbd') {
        if (compliance.manualPdfCoaCount > 0 && !compliance.usesLabPortalEmbed) {
            leaks.push({
                code: 'HEMP_MANUAL_PDF_COAS',
                severity: 'HIGH',
                scoreImpact: 20,
                title: `Hosting ${compliance.manualPdfCoaCount} Manual COA PDF Link(s) Without Automated Lab Verification`,
                evidence: `Found ${compliance.manualPdfCoaCount} raw PDF COA link(s) on the storefront/COA page with no verified ISO-17025 lab portal integration.`,
                recommendedOffer: 'Automated COA PDF extraction, Farm Bill 0.3% compliance logging & anti-fraud QR verification.',
            });
        } else if (!compliance.hasCoaHub) {
            leaks.push({
                code: 'HEMP_MISSING_COA_HUB',
                severity: 'HIGH',
                scoreImpact: 22,
                title: 'Hemp/THCA Store Missing Discoverable COA / Lab Results Hub',
                evidence: 'Classified as a hemp/cannabinoid storefront, yet no COA / Lab Results hub, PDF reports, or lab portal embeds were detected.',
                recommendedOffer: 'Turnkey Shopify COA hub + automated batch compliance sync to reduce payment processor & chargeback risk.',
            });
        }

        if (!compliance.hasAgeGate) {
            leaks.push({
                code: 'HEMP_MISSING_AGE_GATE',
                severity: 'MEDIUM',
                scoreImpact: 10,
                title: 'No 21+ Age-Gate Detected on Hemp/THCA Storefront',
                evidence: 'No AgeChecker.Net script or 21+ age verification prompt was detected in homepage markup.',
                recommendedOffer: 'Compliant 21+ age verification gate for merchant-processor underwriting.',
            });
        }
    }

    // 5. Missing Reviews / Social Proof Widget
    if (!techStack.hasReviews && (techStack.isShopify || catalog.totalProductsSampled > 0)) {
        leaks.push({
            code: 'NO_REVIEWS_WIDGET',
            severity: 'MEDIUM',
            scoreImpact: 12,
            title: 'No Product Reviews / UGC Widget Detected',
            evidence: 'No Judge.me, Okendo, Yotpo, Loox, Stamped, or Junip review widget detected on the storefront.',
            recommendedOffer: 'Verified review collection & star-rating rich snippets to raise PDP conversion rate.',
        });
    }

    // 6. Missing Helpdesk / Live Chat
    if (!techStack.hasSupportChat && techStack.isShopify) {
        leaks.push({
            code: 'NO_HELPDESK_OR_CHAT',
            severity: 'LOW',
            scoreImpact: 8,
            title: 'No Customer Support / Live Chat Widget Detected',
            evidence: 'No Gorgias, Zendesk, Intercom, Tidio, or Crisp live support widget detected.',
            recommendedOffer: 'AI-assisted pre-purchase chat & order-tracking helpdesk setup.',
        });
    }

    // 7. Missing Upsell/Loyalty on larger catalog
    if (!techStack.hasUpsellCro && !techStack.hasLoyalty && catalog.totalProductsSampled >= 8) {
        leaks.push({
            code: 'NO_UPSELL_OR_LOYALTY',
            severity: 'LOW',
            scoreImpact: 8,
            title: 'Multi-SKU Catalog Missing Cart Upsell or Loyalty Program',
            evidence: `${catalog.totalProductsSampled} sampled products with no Rebuy, AfterSell, Smile.io, or LoyaltyLion app detected.`,
            recommendedOffer: 'In-cart cross-sell and points loyalty rollout to raise AOV and repeat rate.',
        });
    }

    // 8. Missing SEO Meta Description
    if (!hasMetaDescription) {
        leaks.push({
            code: 'MISSING_SEO_META_DESCRIPTION',
            severity: 'LOW',
            scoreImpact: 6,
            title: 'Missing or Too-Short Homepage SEO Meta Description',
            evidence: 'Homepage lacks a substantive <meta name="description"> tag (>= 20 chars).',
            recommendedOffer: 'Technical Shopify SEO & organic CTR optimization.',
        });
    }

    // Sort highest impact first
    leaks.sort((a, b) => b.scoreImpact - a.scoreImpact);

    let rawScore = leaks.reduce((sum, l) => sum + l.scoreImpact, 0);

    // Bonus signal when store is actively updated & matches targetVertical
    if (catalog.daysSinceLastCatalogUpdate !== null && catalog.daysSinceLastCatalogUpdate <= 45) {
        rawScore += 6;
    }
    if (targetVertical !== 'all' && vertical === targetVertical) {
        rawScore += 8;
    }

    const agencyPitchScore = Math.max(0, Math.min(100, Math.round(rawScore)));
    const pitchPriority: PitchPriority =
        agencyPitchScore >= 65
            ? 'HOT'
            : agencyPitchScore >= 40
                ? 'WARM'
                : agencyPitchScore >= 20
                    ? 'COOL'
                    : 'SKIP';

    const coldEmailHook = buildEvidenceGroundedHook({
        displayBrand,
        leaks,
        techStack,
        catalog,
        compliance,
    });

    return {
        revenueLeaks: leaks,
        agencyPitchScore,
        pitchPriority,
        coldEmailHook,
    };
}

function buildEvidenceGroundedHook(params: {
    displayBrand: string;
    leaks: RevenueLeakFinding[];
    techStack: TechStackReport;
    catalog: CatalogMetrics;
    compliance: ComplianceSignals;
}): string {
    const { displayBrand, leaks, techStack, catalog, compliance } = params;

    if (leaks.length === 0) {
        return `Checked out ${displayBrand}'s Shopify storefront (${catalog.totalProductsSampled} products sampled) — your core retention and merchandising stack looks solid, so I had a quick question about how you're handling conversion testing this quarter.`;
    }

    const top = leaks[0];
    const second = leaks[1];
    const pieces: string[] = [];

    switch (top.code) {
        case 'RUNNING_ADS_WITHOUT_EMAIL_SMS': {
            const pixels = techStack.adPixels.slice(0, 2).join(' and ');
            pieces.push(
                `Noticed ${displayBrand} is running ${pixels} tracking, but there's no Klaviyo, Omnisend, or SMS capture script firing on the storefront`,
            );
            break;
        }
        case 'HIGH_OUT_OF_STOCK_RATE':
        case 'MODERATE_OUT_OF_STOCK_RATE': {
            const sample = catalog.outOfStockSample[0]?.title;
            pieces.push(
                `Saw that ${catalog.outOfStockRatePercent}% of ${displayBrand}'s Shopify variants (${catalog.outOfStockVariants}/${catalog.totalVariantsSampled}) are currently sold out${sample ? ` (including ${sample})` : ''}`,
            );
            break;
        }
        case 'HEMP_MANUAL_PDF_COAS': {
            pieces.push(
                `Noticed ${displayBrand} is manually hosting ${compliance.manualPdfCoaCount} raw COA PDF links instead of syncing verified lab potency and Farm Bill compliance automatically`,
            );
            break;
        }
        case 'HEMP_MISSING_COA_HUB': {
            pieces.push(
                `Took a look at ${displayBrand}'s hemp catalog and couldn't find a public COA / Lab Results hub linked from the storefront`,
            );
            break;
        }
        case 'NO_SUBSCRIPTION_ON_CONSUMABLES': {
            pieces.push(
                `Noticed ${displayBrand} is selling repeat-purchase consumables on Shopify without a Recharge/Skio subscribe-and-save option live on the store`,
            );
            break;
        }
        default: {
            pieces.push(`Audited ${displayBrand}'s storefront and spotted a quick win: ${top.title.toLowerCase()}`);
            break;
        }
    }

    if (second) {
        if (second.code === 'HIGH_OUT_OF_STOCK_RATE' || second.code === 'MODERATE_OUT_OF_STOCK_RATE') {
            pieces.push(`and ${catalog.outOfStockRatePercent}% of sampled variants are currently out of stock`);
        } else if (second.code === 'NO_SUBSCRIPTION_ON_CONSUMABLES') {
            pieces.push('plus there is no subscription option live for repeat buyers');
        } else if (second.code === 'HEMP_MANUAL_PDF_COAS') {
            pieces.push(`plus ${compliance.manualPdfCoaCount} manual COA PDF links that could be automated for Shopify & Farm Bill compliance`);
        } else if (second.code === 'NO_REVIEWS_WIDGET') {
            pieces.push('plus there is no product reviews widget visible on the storefront');
        }
    }

    return `${pieces.join(' ')} — open to a 2-minute breakdown of how to plug that revenue leak?`;
}
