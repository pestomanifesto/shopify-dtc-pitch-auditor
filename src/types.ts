export type StoreVertical =
    | 'hemp_thca_cbd'
    | 'supplements_wellness'
    | 'cosmetics_beauty'
    | 'food_beverage'
    | 'pet_care'
    | 'apparel'
    | 'general_dtc';

export type AuditStatus =
    | 'AUDITED'
    | 'NOT_SHOPIFY_AUDITED'
    | 'PASSWORD_PROTECTED'
    | 'BOT_BLOCKED'
    | 'UNREACHABLE'
    | 'SSRF_BLOCKED'
    | 'ERROR';

export type PitchPriority = 'HOT' | 'WARM' | 'COOL' | 'SKIP';

export type LeakSeverity = 'HIGH' | 'MEDIUM' | 'LOW';

export type RevenueLeakCode =
    | 'RUNNING_ADS_WITHOUT_EMAIL_SMS'
    | 'HIGH_OUT_OF_STOCK_RATE'
    | 'MODERATE_OUT_OF_STOCK_RATE'
    | 'NO_SUBSCRIPTION_ON_CONSUMABLES'
    | 'HEMP_MANUAL_PDF_COAS'
    | 'HEMP_MISSING_COA_HUB'
    | 'HEMP_MISSING_AGE_GATE'
    | 'NO_REVIEWS_WIDGET'
    | 'NO_HELPDESK_OR_CHAT'
    | 'NO_UPSELL_OR_LOYALTY'
    | 'MISSING_SEO_META_DESCRIPTION';

export interface StoreJobInput {
    domain: string;
    brandName?: string | null;
    contactName?: string | null;
    crmRecordId?: string | null;
    /** Optional inline HTML/JSON payloads for 1-click Console demos or unit tests. */
    inlineHtml?: string;
    inlineProductsJson?: string;
    inlineCoaHtml?: string;
}

export interface ActorInput {
    domains?: string[];
    stores?: StoreJobInput[];
    demoInlineStoreAudit?: StoreJobInput;
    targetVertical?: 'all' | StoreVertical;
    checkCoaPages?: boolean;
    includeProductsSample?: boolean;
    requestTimeoutSeconds?: number;
}

export interface TechStackReport {
    isShopify: boolean;
    shopifyShopDomain: string | null;
    shopifyThemeName: string | null;
    currency: string | null;
    adPixels: string[];
    emailSms: string[];
    subscriptions: string[];
    reviews: string[];
    supportChat: string[];
    upsellCro: string[];
    loyalty: string[];
    complianceTools: string[];
    allTools: string[];
    isRunningPaidAds: boolean;
    hasEmailSms: boolean;
    hasSubscriptions: boolean;
    hasReviews: boolean;
    hasSupportChat: boolean;
    hasUpsellCro: boolean;
    hasLoyalty: boolean;
}

export interface OutOfStockProductSample {
    title: string;
    handle: string;
    productUrl: string | null;
    outOfStockVariants: number;
    totalVariants: number;
    minPrice: number | null;
}

export interface CatalogMetrics {
    productsEndpointAccessible: boolean;
    totalProductsSampled: number;
    totalVariantsSampled: number;
    availableVariants: number;
    outOfStockVariants: number;
    outOfStockRatePercent: number | null;
    fullyOutOfStockProducts: number;
    priceMin: number | null;
    priceAvg: number | null;
    priceMedian: number | null;
    priceMax: number | null;
    lastProductUpdatedAt: string | null;
    daysSinceLastCatalogUpdate: number | null;
    topProductTypes: string[];
    outOfStockSample: OutOfStockProductSample[];
}

export interface ComplianceSignals {
    hasCoaHub: boolean;
    coaHubUrl: string | null;
    manualPdfCoaCount: number;
    sampleCoaPdfUrls: string[];
    usesLabPortalEmbed: boolean;
    detectedLabPortals: string[];
    hasAgeGate: boolean;
    hasFdaDisclaimer: boolean;
    hasProp65Warning: boolean;
    mentionsFarmBill: boolean;
}

export interface PublicContacts {
    emails: string[];
    phones: string[];
    socials: {
        instagram: string | null;
        tiktok: string | null;
        facebook: string | null;
        youtube: string | null;
        x: string | null;
        linkedin: string | null;
    };
}

export interface RevenueLeakFinding {
    code: RevenueLeakCode;
    severity: LeakSeverity;
    scoreImpact: number;
    title: string;
    evidence: string;
    recommendedOffer: string;
}

export interface StoreAuditResult {
    // Flat Clay / Google Sheets ready top-level columns
    domain: string;
    normalizedUrl: string | null;
    brandName: string | null;
    contactName: string | null;
    crmRecordId: string | null;
    auditStatus: AuditStatus;
    isShopify: boolean;
    inferredVertical: StoreVertical;
    isConsumableBrand: boolean;
    agencyPitchScore: number;
    pitchPriority: PitchPriority;
    topLeakCode: RevenueLeakCode | null;
    leakCodesSummary: string;
    detectedStackSummary: string;
    isRunningPaidAds: boolean;
    hasEmailSms: boolean;
    hasSubscriptions: boolean;
    hasReviews: boolean;
    totalProductsSampled: number;
    outOfStockRatePercent: number | null;
    priceAvg: number | null;
    hasCoaHub: boolean;
    manualPdfCoaCount: number;
    usesLabPortalEmbed: boolean;
    hasAgeGate: boolean;
    hasFdaDisclaimer: boolean;
    coaHubUrl: string | null;
    primaryEmail: string | null;
    coldEmailHook: string | null;
    billed: boolean;
    errorCode: string | null;
    errorMessage: string | null;

    // Rich structured sections for API / n8n / AI agent consumers
    storefront: {
        pageTitle: string | null;
        metaDescription: string | null;
        hasMetaDescription: boolean;
        finalUrl: string | null;
        httpStatus: number | null;
    };
    techStack: TechStackReport;
    catalog: CatalogMetrics;
    complianceSignals: ComplianceSignals;
    contacts: PublicContacts;
    revenueLeaks: RevenueLeakFinding[];
    qa: {
        sourceMode: 'live_http' | 'inline_test';
        elapsedMs: number;
        processedAt: string;
    };
}
