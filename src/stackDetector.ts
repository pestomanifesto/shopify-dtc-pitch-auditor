import type { TechStackReport } from './types.js';

interface ToolSignature {
    name: string;
    category:
        | 'adPixels'
        | 'emailSms'
        | 'subscriptions'
        | 'reviews'
        | 'supportChat'
        | 'upsellCro'
        | 'loyalty'
        | 'complianceTools';
    patterns: RegExp[];
}

const TOOL_SIGNATURES: ToolSignature[] = [
    // Ad & Analytics Pixels
    {
        name: 'Meta Pixel',
        category: 'adPixels',
        patterns: [/connect\.facebook\.net\/[^"'\s]*fbevents\.js/i, /\bfbq\s*\(\s*['"]init['"]/i, /facebook-domain-verification/i],
    },
    {
        name: 'TikTok Pixel',
        category: 'adPixels',
        patterns: [/analytics\.tiktok\.com\/i18n\/pixel/i, /\bttq\.load\s*\(/i],
    },
    {
        name: 'Google Ads / GA4',
        category: 'adPixels',
        patterns: [/googletagmanager\.com\/gtag\/js/i, /\bgtag\s*\(\s*['"]config['"]\s*,\s*['"](AW-|G-)/i, /googleadservices\.com\/pagead/i],
    },
    {
        name: 'Google Tag Manager',
        category: 'adPixels',
        patterns: [/googletagmanager\.com\/gtm\.js/i, /GTM-[A-Z0-9]{5,}/],
    },
    {
        name: 'Pinterest Tag',
        category: 'adPixels',
        patterns: [/s\.pinimg\.com\/ct\/core\.js/i, /\bpintrk\s*\(\s*['"]load['"]/i],
    },
    {
        name: 'Snap Pixel',
        category: 'adPixels',
        patterns: [/sc-static\.net\/scevent\.min\.js/i, /\bsnaptr\s*\(\s*['"]init['"]/i],
    },
    {
        name: 'Reddit Pixel',
        category: 'adPixels',
        patterns: [/redditstatic\.com\/ads\/pixel\.js/i, /\brdt\s*\(\s*['"]init['"]/i],
    },
    {
        name: 'Microsoft Clarity',
        category: 'adPixels',
        patterns: [/clarity\.ms\/tag\//i],
    },
    {
        name: 'Hotjar',
        category: 'adPixels',
        patterns: [/static\.hotjar\.com\/c\/hotjar/i],
    },

    // Email & SMS Retention
    {
        name: 'Klaviyo',
        category: 'emailSms',
        patterns: [/static\.klaviyo\.com/i, /klaviyo\.com\/onsite\/js/i, /_learnq/i],
    },
    {
        name: 'Omnisend',
        category: 'emailSms',
        patterns: [/omnisnippet1\.com/i, /omnisend\.com/i],
    },
    {
        name: 'Mailchimp',
        category: 'emailSms',
        patterns: [/chimpstatic\.com/i, /list-manage\.com/i],
    },
    {
        name: 'Drip',
        category: 'emailSms',
        patterns: [/tag\.getdrip\.com/i],
    },
    {
        name: 'Postscript SMS',
        category: 'emailSms',
        patterns: [/sdk\.postscript\.io/i, /postscript\.io/i],
    },
    {
        name: 'Attentive SMS',
        category: 'emailSms',
        patterns: [/cdn\.attn\.tv/i, /attentivemobile\.com/i],
    },
    {
        name: 'Yotpo SMSBump',
        category: 'emailSms',
        patterns: [/smsbump\.com/i, /cdn-widgetsrepository\.yotpo\.com[^"']*sms/i],
    },
    {
        name: 'Privy',
        category: 'emailSms',
        patterns: [/widget\.privy\.com/i],
    },

    // Subscriptions
    {
        name: 'Recharge',
        category: 'subscriptions',
        patterns: [/rechargecdn\.com/i, /rechargepayments\.com/i, /rechargeapps\.com/i],
    },
    {
        name: 'Skio',
        category: 'subscriptions',
        patterns: [/skio\.com/i, /skio-plan-picker/i],
    },
    {
        name: 'Loop Subscriptions',
        category: 'subscriptions',
        patterns: [/loopwork\.co/i, /loop-subscription/i],
    },
    {
        name: 'Smartrr',
        category: 'subscriptions',
        patterns: [/smartrr\.com/i, /smartrr-widget/i],
    },
    {
        name: 'Bold Subscriptions',
        category: 'subscriptions',
        patterns: [/boldapps\.net/i, /boldcommerce\.com/i],
    },
    {
        name: 'Appstle Subscriptions',
        category: 'subscriptions',
        patterns: [/appstle\.com/i, /appstle_subscription/i],
    },

    // Reviews & UGC
    {
        name: 'Yotpo Reviews',
        category: 'reviews',
        patterns: [/staticw2\.yotpo\.com/i, /cdn-widgetsrepository\.yotpo\.com/i],
    },
    {
        name: 'Judge.me',
        category: 'reviews',
        patterns: [/cdn\.judge\.me/i, /jdgm-widget/i, /judgeme/i],
    },
    {
        name: 'Okendo',
        category: 'reviews',
        patterns: [/cdn-static\.okendo\.io/i, /oke-reviews/i],
    },
    {
        name: 'Stamped.io',
        category: 'reviews',
        patterns: [/cdn1\.stamped\.io/i, /stamped-reviews/i],
    },
    {
        name: 'Loox',
        category: 'reviews',
        patterns: [/loox\.io\/widget/i, /loox-rating/i],
    },
    {
        name: 'Junip',
        category: 'reviews',
        patterns: [/juniphq\.com/i, /junip-product-summary/i],
    },
    {
        name: 'Reviews.io',
        category: 'reviews',
        patterns: [/widget\.reviews\.io/i],
    },

    // Support & Live Chat
    {
        name: 'Gorgias',
        category: 'supportChat',
        patterns: [/config\.gorgias\.chat/i, /gorgias\.io/i],
    },
    {
        name: 'Zendesk',
        category: 'supportChat',
        patterns: [/static\.zdassets\.com/i, /zendesk\.com\/embeddable/i],
    },
    {
        name: 'Intercom',
        category: 'supportChat',
        patterns: [/widget\.intercom\.io/i],
    },
    {
        name: 'Tidio',
        category: 'supportChat',
        patterns: [/code\.tidio\.co/i],
    },
    {
        name: 'Crisp Chat',
        category: 'supportChat',
        patterns: [/client\.crisp\.chat/i],
    },
    {
        name: 'Re:amaze',
        category: 'supportChat',
        patterns: [/cdn\.reamaze\.com/i],
    },

    // Upsell, CRO & Landing Page Builders
    {
        name: 'Rebuy',
        category: 'upsellCro',
        patterns: [/cdn\.rebuyengine\.com/i, /rebuy-widget/i],
    },
    {
        name: 'AfterSell',
        category: 'upsellCro',
        patterns: [/aftersell\.app/i],
    },
    {
        name: 'Zipify',
        category: 'upsellCro',
        patterns: [/zipify\.com/i, /zipifypages/i],
    },
    {
        name: 'PageFly',
        category: 'upsellCro',
        patterns: [/cdn\.pagefly\.io/i, /__pf_builder/i],
    },
    {
        name: 'Shogun',
        category: 'upsellCro',
        patterns: [/getshogun\.com/i, /shg-box/i],
    },
    {
        name: 'GemPages',
        category: 'upsellCro',
        patterns: [/gempages\.net/i],
    },

    // Loyalty & Referrals
    {
        name: 'Smile.io',
        category: 'loyalty',
        patterns: [/js\.smile\.io/i, /smile-ui-container/i],
    },
    {
        name: 'LoyaltyLion',
        category: 'loyalty',
        patterns: [/sdk\.loyaltylion\.net/i],
    },
    {
        name: 'Rivo Loyalty',
        category: 'loyalty',
        patterns: [/rivo\.io/i, /rivo-loyalty/i],
    },

    // Compliance & Age Verification
    {
        name: 'AgeChecker.Net',
        category: 'complianceTools',
        patterns: [/agechecker\.net/i, /agechecker_net/i],
    },
    {
        name: 'accessiBe',
        category: 'complianceTools',
        patterns: [/acsbapp\.com/i, /accessibe\.com/i],
    },
    {
        name: 'UserWay',
        category: 'complianceTools',
        patterns: [/cdn\.userway\.org/i],
    },
    {
        name: 'OneTrust',
        category: 'complianceTools',
        patterns: [/cdn\.cookielaw\.org/i, /onetrust\.com/i],
    },
];

const PAID_AD_PIXELS = new Set([
    'Meta Pixel',
    'TikTok Pixel',
    'Google Ads / GA4',
    'Pinterest Tag',
    'Snap Pixel',
    'Reddit Pixel',
]);

export function extractStorefrontMeta(html: string): {
    pageTitle: string | null;
    metaDescription: string | null;
    hasMetaDescription: boolean;
} {
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const pageTitle = titleMatch
        ? decodeBasicEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) || null
        : null;

    const metaMatch =
        html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)
        ?? html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
    const metaDescription = metaMatch
        ? decodeBasicEntities(metaMatch[1].replace(/\s+/g, ' ').trim()) || null
        : null;

    return {
        pageTitle,
        metaDescription,
        hasMetaDescription: Boolean(metaDescription && metaDescription.length >= 20),
    };
}

function decodeBasicEntities(input: string): string {
    return input
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&mdash;/gi, '—')
        .replace(/&ndash;/gi, '–');
}

export function detectTechStack(
    html: string,
    headers: Record<string, string>,
    productsEndpointAccessible: boolean,
): TechStackReport {
    const hasShopifyHeaders = Boolean(
        headers['x-shopify-stage']
        || headers['x-shopid']
        || headers['x-sorting-hat-shopid']
        || (headers['powered-by'] ?? '').toLowerCase().includes('shopify'),
    );

    const hasShopifyHtml =
        /cdn\.shopify\.com/i.test(html)
        || /Shopify\.theme/i.test(html)
        || /window\.Shopify\s*=/i.test(html)
        || /shopify-digital-wallet/i.test(html)
        || /myshopify\.com/i.test(html);

    const isShopify = hasShopifyHeaders || hasShopifyHtml || productsEndpointAccessible;

    const shopMatch = html.match(/([a-z0-9-]+\.myshopify\.com)/i);
    const shopifyShopDomain = shopMatch ? shopMatch[1].toLowerCase() : null;

    const themeMatch =
        html.match(/Shopify\.theme\s*=\s*\{[^}]*["']?name["']?\s*:\s*["']([^"']{1,60})["']/i)
        ?? html.match(/theme\s*:\s*\{\s*["']?name["']?\s*:\s*["']([^"']{1,60})["']/i);
    const shopifyThemeName = themeMatch ? themeMatch[1].trim() : null;

    const currencyMatch =
        html.match(/currency\s*:\s*\{\s*["']?active["']?\s*:\s*["']([A-Z]{3})["']/i)
        ?? html.match(/["']currency["']\s*:\s*["']([A-Z]{3})["']/i);
    const currency = currencyMatch ? currencyMatch[1].toUpperCase() : null;

    const buckets: Record<ToolSignature['category'], string[]> = {
        adPixels: [],
        emailSms: [],
        subscriptions: [],
        reviews: [],
        supportChat: [],
        upsellCro: [],
        loyalty: [],
        complianceTools: [],
    };

    for (const sig of TOOL_SIGNATURES) {
        if (sig.patterns.some((re) => re.test(html))) {
            if (!buckets[sig.category].includes(sig.name)) {
                buckets[sig.category].push(sig.name);
            }
        }
    }

    const allTools = [
        ...buckets.adPixels,
        ...buckets.emailSms,
        ...buckets.subscriptions,
        ...buckets.reviews,
        ...buckets.supportChat,
        ...buckets.upsellCro,
        ...buckets.loyalty,
        ...buckets.complianceTools,
    ];

    const isRunningPaidAds = buckets.adPixels.some((p) => PAID_AD_PIXELS.has(p));

    return {
        isShopify,
        shopifyShopDomain,
        shopifyThemeName,
        currency,
        adPixels: buckets.adPixels,
        emailSms: buckets.emailSms,
        subscriptions: buckets.subscriptions,
        reviews: buckets.reviews,
        supportChat: buckets.supportChat,
        upsellCro: buckets.upsellCro,
        loyalty: buckets.loyalty,
        complianceTools: buckets.complianceTools,
        allTools,
        isRunningPaidAds,
        hasEmailSms: buckets.emailSms.length > 0,
        hasSubscriptions: buckets.subscriptions.length > 0,
        hasReviews: buckets.reviews.length > 0,
        hasSupportChat: buckets.supportChat.length > 0,
        hasUpsellCro: buckets.upsellCro.length > 0,
        hasLoyalty: buckets.loyalty.length > 0,
    };
}
