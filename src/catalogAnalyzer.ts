import type { CatalogMetrics, OutOfStockProductSample, PublicContacts, StoreVertical } from './types.js';

interface ShopifyVariantRaw {
    id?: number | string;
    title?: string;
    price?: string | number;
    available?: boolean;
}

interface ShopifyProductRaw {
    id?: number | string;
    title?: string;
    handle?: string;
    product_type?: string;
    vendor?: string;
    tags?: string[] | string;
    updated_at?: string;
    published_at?: string;
    variants?: ShopifyVariantRaw[];
}

export function emptyCatalogMetrics(): CatalogMetrics {
    return {
        productsEndpointAccessible: false,
        totalProductsSampled: 0,
        totalVariantsSampled: 0,
        availableVariants: 0,
        outOfStockVariants: 0,
        outOfStockRatePercent: null,
        fullyOutOfStockProducts: 0,
        priceMin: null,
        priceAvg: null,
        priceMedian: null,
        priceMax: null,
        lastProductUpdatedAt: null,
        daysSinceLastCatalogUpdate: null,
        topProductTypes: [],
        outOfStockSample: [],
    };
}

function round2(n: number): number {
    return Math.round(n * 100) / 100;
}

export function parseShopifyProductsJson(
    rawJson: string,
    baseUrl: string | null,
    includeProductsSample: boolean,
    nowMs = Date.now(),
): { metrics: CatalogMetrics; catalogCorpus: string } {
    let parsed: unknown;
    try {
        parsed = JSON.parse(rawJson);
    } catch {
        return { metrics: emptyCatalogMetrics(), catalogCorpus: '' };
    }

    const products =
        parsed && typeof parsed === 'object' && Array.isArray((parsed as { products?: unknown }).products)
            ? ((parsed as { products: ShopifyProductRaw[] }).products)
            : null;

    if (!products) {
        return { metrics: emptyCatalogMetrics(), catalogCorpus: '' };
    }

    let totalVariants = 0;
    let availableVariants = 0;
    let outOfStockVariants = 0;
    let fullyOutOfStockProducts = 0;

    const prices: number[] = [];
    const typeCounts = new Map<string, number>();
    const oosProducts: OutOfStockProductSample[] = [];
    const corpusParts: string[] = [];
    let newestUpdateMs: number | null = null;
    let newestUpdateIso: string | null = null;

    for (const product of products) {
        const title = typeof product.title === 'string' ? product.title.trim() : '';
        const handle = typeof product.handle === 'string' ? product.handle.trim() : '';
        const productType = typeof product.product_type === 'string' ? product.product_type.trim() : '';
        const tagsStr = Array.isArray(product.tags)
            ? product.tags.join(' ')
            : (typeof product.tags === 'string' ? product.tags : '');

        if (title) corpusParts.push(title);
        if (productType) {
            corpusParts.push(productType);
            typeCounts.set(productType, (typeCounts.get(productType) ?? 0) + 1);
        }
        if (tagsStr) corpusParts.push(tagsStr);

        const tsCandidate = product.updated_at || product.published_at;
        if (typeof tsCandidate === 'string') {
            const parsedMs = Date.parse(tsCandidate);
            if (!Number.isNaN(parsedMs) && (newestUpdateMs === null || parsedMs > newestUpdateMs)) {
                newestUpdateMs = parsedMs;
                newestUpdateIso = new Date(parsedMs).toISOString();
            }
        }

        const variants = Array.isArray(product.variants) ? product.variants : [];
        let prodOosCount = 0;
        let prodMinPrice: number | null = null;

        for (const variant of variants) {
            totalVariants += 1;
            const rawPrice = typeof variant.price === 'number'
                ? variant.price
                : Number.parseFloat(String(variant.price ?? ''));
            if (Number.isFinite(rawPrice) && rawPrice > 0) {
                prices.push(rawPrice);
                if (prodMinPrice === null || rawPrice < prodMinPrice) {
                    prodMinPrice = rawPrice;
                }
            }

            if (variant.available === false) {
                outOfStockVariants += 1;
                prodOosCount += 1;
            } else {
                availableVariants += 1;
            }
        }

        if (variants.length > 0 && prodOosCount === variants.length) {
            fullyOutOfStockProducts += 1;
        }

        if (prodOosCount > 0) {
            oosProducts.push({
                title: title || handle || 'Untitled Product',
                handle,
                productUrl: baseUrl && handle ? `${baseUrl.replace(/\/$/, '')}/products/${handle}` : null,
                outOfStockVariants: prodOosCount,
                totalVariants: variants.length,
                minPrice: prodMinPrice !== null ? round2(prodMinPrice) : null,
            });
        }
    }

    prices.sort((a, b) => a - b);
    const priceMin = prices.length ? round2(prices[0]) : null;
    const priceMax = prices.length ? round2(prices[prices.length - 1]) : null;
    const priceAvg = prices.length
        ? round2(prices.reduce((sum, p) => sum + p, 0) / prices.length)
        : null;
    const priceMedian = prices.length
        ? round2(
            prices.length % 2 === 1
                ? prices[Math.floor(prices.length / 2)]
                : (prices[prices.length / 2 - 1] + prices[prices.length / 2]) / 2,
        )
        : null;

    const outOfStockRatePercent = totalVariants > 0
        ? round2((outOfStockVariants / totalVariants) * 100)
        : null;

    const daysSinceLastCatalogUpdate = newestUpdateMs !== null
        ? Math.max(0, Math.round((nowMs - newestUpdateMs) / (1000 * 60 * 60 * 24)))
        : null;

    const topProductTypes = [...typeCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([type]) => type);

    oosProducts.sort((a, b) => b.outOfStockVariants - a.outOfStockVariants);

    return {
        metrics: {
            productsEndpointAccessible: true,
            totalProductsSampled: products.length,
            totalVariantsSampled: totalVariants,
            availableVariants,
            outOfStockVariants,
            outOfStockRatePercent,
            fullyOutOfStockProducts,
            priceMin,
            priceAvg,
            priceMedian,
            priceMax,
            lastProductUpdatedAt: newestUpdateIso,
            daysSinceLastCatalogUpdate,
            topProductTypes,
            outOfStockSample: includeProductsSample ? oosProducts.slice(0, 10) : [],
        },
        catalogCorpus: corpusParts.join(' '),
    };
}

const VERTICAL_KEYWORDS: Array<{ vertical: StoreVertical; patterns: RegExp[]; weight: number }> = [
    {
        vertical: 'hemp_thca_cbd',
        weight: 3,
        patterns: [
            /\bthca\b/i,
            /\bdelta[-\s]?8\b/i,
            /\bdelta[-\s]?9\b/i,
            /\bcbd\b/i,
            /\bcbg\b/i,
            /\bcbn\b/i,
            /\bhemp\s+(flower|gummies|extract|tincture|vape|pre-?roll|preroll|oil)\b/i,
            /\bcannabinoid/i,
            /\bfarm\s+bill\b/i,
            /\bcertificate\s+of\s+analysis\b/i,
            /\bdispensary\b/i,
        ],
    },
    {
        vertical: 'supplements_wellness',
        weight: 2,
        patterns: [
            /\bsupplement/i,
            /\bnootropic/i,
            /\bcreatine\b/i,
            /\belectrolyte/i,
            /\bcollagen\b/i,
            /\bprobiotic/i,
            /\bprotein\s+powder\b/i,
            /\bashwagandha\b/i,
            /\bmultivitamin/i,
            /\bmagnesium\b/i,
            /\bpre-?workout\b/i,
        ],
    },
    {
        vertical: 'cosmetics_beauty',
        weight: 2,
        patterns: [
            /\bskincare\b/i,
            /\bserum\b/i,
            /\bmoisturizer\b/i,
            /\bcleanser\b/i,
            /\bcosmetic/i,
            /\blip\s+(gloss|balm|stick)\b/i,
            /\bshampoo\b/i,
            /\bsunscreen\b/i,
        ],
    },
    {
        vertical: 'food_beverage',
        weight: 2,
        patterns: [
            /\bcoffee\s+(beans|roast|blend)\b/i,
            /\bmatcha\b/i,
            /\bchocolate\b/i,
            /\bhot\s+sauce\b/i,
            /\bjerky\b/i,
            /\bsnack/i,
            /\bsparkling\s+(water|beverage|drink)\b/i,
            /\bkombucha\b/i,
        ],
    },
    {
        vertical: 'pet_care',
        weight: 2,
        patterns: [
            /\bdog\s+(food|treats|chews|collar|leash)\b/i,
            /\bcat\s+(food|treats|litter|toys)\b/i,
            /\bpet\s+(wellness|chews|supplement|grooming)\b/i,
            /\bpuppy\b/i,
        ],
    },
    {
        vertical: 'apparel',
        weight: 1,
        patterns: [
            /\bhoodie\b/i,
            /\bt-?shirt\b/i,
            /\bjacket\b/i,
            /\bsneaker/i,
            /\bdenim\b/i,
            /\bleggings\b/i,
            /\bswimwear\b/i,
        ],
    },
];

const CONSUMABLE_VERTICALS = new Set<StoreVertical>([
    'hemp_thca_cbd',
    'supplements_wellness',
    'cosmetics_beauty',
    'food_beverage',
    'pet_care',
]);

export function classifyStoreVertical(
    html: string,
    catalogCorpus: string,
): { vertical: StoreVertical; isConsumable: boolean } {
    // Strip script/style noise from HTML so code keywords don't pollute vertical scoring
    const visibleText = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .slice(0, 40000);

    const combined = `${catalogCorpus} ${visibleText}`;
    let bestVertical: StoreVertical = 'general_dtc';
    let bestScore = 0;

    for (const rule of VERTICAL_KEYWORDS) {
        let hits = 0;
        for (const pat of rule.patterns) {
            if (pat.test(combined)) {
                hits += rule.weight;
            }
        }
        if (hits > bestScore) {
            bestScore = hits;
            bestVertical = rule.vertical;
        }
    }

    return {
        vertical: bestScore >= 2 ? bestVertical : 'general_dtc',
        isConsumable: CONSUMABLE_VERTICALS.has(bestScore >= 2 ? bestVertical : 'general_dtc'),
    };
}

const NOISE_EMAIL_DOMAINS = [
    'shopify.com',
    'sentry.io',
    'example.org',
    'wixpress.com',
    'klaviyo.com',
    'googleapis.com',
    'w3.org',
    'schema.org',
    'cloudflare.com',
];

export function extractPublicContacts(html: string): PublicContacts {
    const emailMatches = new Set<string>();
    const emailRe = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,12}\b/g;

    const mailtoRe = /mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,12})/gi;
    let m: RegExpExecArray | null;
    while ((m = mailtoRe.exec(html)) !== null) {
        const candidate = m[1].toLowerCase();
        if (isCleanContactEmail(candidate)) emailMatches.add(candidate);
    }

    const textOnly = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ');

    while ((m = emailRe.exec(textOnly)) !== null) {
        const candidate = m[0].toLowerCase();
        if (isCleanContactEmail(candidate)) emailMatches.add(candidate);
    }

    const phoneMatches = new Set<string>();
    const phoneRe = /(?:\+1[\s.-]?)?\(?\b[2-9]\d{2}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g;
    while ((m = phoneRe.exec(textOnly)) !== null) {
        phoneMatches.add(m[0].trim());
        if (phoneMatches.size >= 5) break;
    }

    const findSocial = (pattern: RegExp): string | null => {
        const match = html.match(pattern);
        return match ? match[0].replace(/["'<>)]+$/, '') : null;
    };

    return {
        emails: [...emailMatches].slice(0, 6),
        phones: [...phoneMatches].slice(0, 4),
        socials: {
            instagram: findSocial(/https?:\/\/(?:www\.)?instagram\.com\/[a-zA-Z0-9._-]{2,40}/i),
            tiktok: findSocial(/https?:\/\/(?:www\.)?tiktok\.com\/@[a-zA-Z0-9._-]{2,40}/i),
            facebook: findSocial(/https?:\/\/(?:www\.)?facebook\.com\/[a-zA-Z0-9._-]{2,60}/i),
            youtube: findSocial(/https?:\/\/(?:www\.)?youtube\.com\/(?:@|channel\/|c\/)[a-zA-Z0-9._-]{2,60}/i),
            x: findSocial(/https?:\/\/(?:www\.)?(?:twitter\.com|x\.com)\/[a-zA-Z0-9_]{2,40}/i),
            linkedin: findSocial(/https?:\/\/(?:www\.)?linkedin\.com\/company\/[a-zA-Z0-9._-]{2,60}/i),
        },
    };
}

function isCleanContactEmail(email: string): boolean {
    if (email.length > 80) return false;
    if (/\.(png|jpg|jpeg|gif|svg|webp|css|js)$/i.test(email)) return false;
    const domain = email.split('@')[1] ?? '';
    if (NOISE_EMAIL_DOMAINS.some((noise) => domain === noise || domain.endsWith(`.${noise}`))) {
        return false;
    }
    return true;
}
