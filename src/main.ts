import { Actor, log } from 'apify';

import {
    classifyStoreVertical,
    emptyCatalogMetrics,
    extractPublicContacts,
    parseShopifyProductsJson,
} from './catalogAnalyzer.js';
import {
    discoverCoaHubCandidates,
    evaluateRevenueLeaksAndScore,
    extractComplianceSignals,
} from './complianceAndLeaks.js';
import {
    detectStorefrontBlock,
    normalizeStoreUrl,
    safeFetchText,
} from './http.js';
import { detectTechStack, extractStorefrontMeta } from './stackDetector.js';
import type {
    ActorInput,
    AuditStatus,
    StoreAuditResult,
    StoreJobInput,
    StoreVertical,
} from './types.js';

const DEFAULT_TIMEOUT_SECONDS = 20;
const EVENT_STORE_AUDITED = 'store-audited';
const DEMO_MARKER_DOMAIN = 'demo-peakhemp.example.com';

const STANDARD_COA_PATHS = [
    '/pages/coa',
    '/pages/coas',
    '/pages/lab-results',
    '/pages/certificates-of-analysis',
];

function buildErrorResult(params: {
    job: StoreJobInput;
    normalizedUrl: string | null;
    domain: string;
    auditStatus: AuditStatus;
    errorCode: string;
    errorMessage: string;
    httpStatus: number | null;
    finalUrl: string | null;
    sourceMode: 'live_http' | 'inline_test';
    elapsedMs: number;
}): StoreAuditResult {
    const emptyStack = detectTechStack('', {}, false);
    const emptyCatalog = emptyCatalogMetrics();
    return {
        domain: params.domain,
        normalizedUrl: params.normalizedUrl,
        brandName: params.job.brandName ?? null,
        contactName: params.job.contactName ?? null,
        crmRecordId: params.job.crmRecordId ?? null,
        auditStatus: params.auditStatus,
        isShopify: false,
        inferredVertical: 'general_dtc',
        isConsumableBrand: false,
        agencyPitchScore: 0,
        pitchPriority: 'SKIP',
        topLeakCode: null,
        leakCodesSummary: '',
        detectedStackSummary: '',
        isRunningPaidAds: false,
        hasEmailSms: false,
        hasSubscriptions: false,
        hasReviews: false,
        totalProductsSampled: 0,
        outOfStockRatePercent: null,
        priceAvg: null,
        hasCoaHub: false,
        manualPdfCoaCount: 0,
        usesLabPortalEmbed: false,
        hasAgeGate: false,
        hasFdaDisclaimer: false,
        coaHubUrl: null,
        primaryEmail: null,
        coldEmailHook: null,
        billed: false,
        errorCode: params.errorCode,
        errorMessage: params.errorMessage,
        storefront: {
            pageTitle: null,
            metaDescription: null,
            hasMetaDescription: false,
            finalUrl: params.finalUrl,
            httpStatus: params.httpStatus,
        },
        techStack: emptyStack,
        catalog: emptyCatalog,
        complianceSignals: {
            hasCoaHub: false,
            coaHubUrl: null,
            manualPdfCoaCount: 0,
            sampleCoaPdfUrls: [],
            usesLabPortalEmbed: false,
            detectedLabPortals: [],
            hasAgeGate: false,
            hasFdaDisclaimer: false,
            hasProp65Warning: false,
            mentionsFarmBill: false,
        },
        contacts: {
            emails: [],
            phones: [],
            socials: {
                instagram: null,
                tiktok: null,
                facebook: null,
                youtube: null,
                x: null,
                linkedin: null,
            },
        },
        revenueLeaks: [],
        qa: {
            sourceMode: params.sourceMode,
            elapsedMs: params.elapsedMs,
            processedAt: new Date().toISOString(),
        },
    };
}

export async function auditStore(
    job: StoreJobInput,
    options: {
        targetVertical: 'all' | StoreVertical;
        checkCoaPages: boolean;
        includeProductsSample: boolean;
        timeoutMs: number;
    },
): Promise<StoreAuditResult> {
    const startMs = Date.now();
    const normalized = normalizeStoreUrl(job.domain);

    if (!normalized) {
        return buildErrorResult({
            job,
            normalizedUrl: null,
            domain: job.domain,
            auditStatus: 'ERROR',
            errorCode: 'INVALID_DOMAIN',
            errorMessage: `Invalid or unsupported domain/URL: "${job.domain}"`,
            httpStatus: null,
            finalUrl: null,
            sourceMode: job.inlineHtml ? 'inline_test' : 'live_http',
            elapsedMs: Date.now() - startMs,
        });
    }

    const { url: baseUrl, domain } = normalized;
    const isInlineMode = typeof job.inlineHtml === 'string' && job.inlineHtml.length > 0;
    const sourceMode: 'live_http' | 'inline_test' = isInlineMode ? 'inline_test' : 'live_http';

    let html = '';
    let headers: Record<string, string> = {};
    let httpStatus: number | null = 200;
    let finalUrl = baseUrl;

    if (isInlineMode) {
        html = job.inlineHtml ?? '';
        const inlineBlock = detectStorefrontBlock(html, 200, baseUrl);
        if (inlineBlock) {
            return buildErrorResult({
                job,
                normalizedUrl: baseUrl,
                domain,
                auditStatus: inlineBlock,
                errorCode: inlineBlock,
                errorMessage: `Inline storefront payload detected as ${inlineBlock}`,
                httpStatus: 200,
                finalUrl: baseUrl,
                sourceMode,
                elapsedMs: Date.now() - startMs,
            });
        }
    } else {
        const homeRes = await safeFetchText(baseUrl, options.timeoutMs);
        httpStatus = homeRes.status;
        finalUrl = homeRes.finalUrl;
        headers = homeRes.headers;

        if (!homeRes.ok) {
            let status: AuditStatus = 'UNREACHABLE';
            if (homeRes.blockedReason === 'PASSWORD_PROTECTED') {
                status = 'PASSWORD_PROTECTED';
            } else if (homeRes.blockedReason === 'BOT_BLOCKED') {
                status = 'BOT_BLOCKED';
            } else if (homeRes.errorCode?.startsWith('SSRF_')) {
                status = 'SSRF_BLOCKED';
            }
            return buildErrorResult({
                job,
                normalizedUrl: baseUrl,
                domain,
                auditStatus: status,
                errorCode: homeRes.errorCode ?? status,
                errorMessage: homeRes.errorMessage ?? `Failed to fetch ${baseUrl}`,
                httpStatus,
                finalUrl,
                sourceMode,
                elapsedMs: Date.now() - startMs,
            });
        }
        html = homeRes.body;
    }

    const finalOrigin = (() => {
        try {
            return new URL(finalUrl).origin;
        } catch {
            return baseUrl;
        }
    })();

    // Fetch /products.json?limit=250 (or use inlineProductsJson)
    let productsJsonText = job.inlineProductsJson ?? '';
    if (!isInlineMode && !productsJsonText) {
        const prodRes = await safeFetchText(
            `${finalOrigin}/products.json?limit=250`,
            Math.min(options.timeoutMs, 15000),
            'application/json,text/plain;q=0.8,*/*;q=0.5',
        );
        if (prodRes.ok && prodRes.body.trim().startsWith('{')) {
            productsJsonText = prodRes.body;
        }
    }

    const { metrics: catalog, catalogCorpus } = productsJsonText
        ? parseShopifyProductsJson(productsJsonText, finalOrigin, options.includeProductsSample)
        : { metrics: emptyCatalogMetrics(), catalogCorpus: '' };

    const meta = extractStorefrontMeta(html);
    const techStack = detectTechStack(html, headers, catalog.productsEndpointAccessible);
    const { vertical, isConsumable } = classifyStoreVertical(html, catalogCorpus);

    // Optional COA hub probe for hemp/supplement brands or when a COA link is discovered
    let coaPageHtml: string | null = job.inlineCoaHtml ?? null;
    let coaHubUrl: string | null = null;
    const discoveredCoaLinks = discoverCoaHubCandidates(html, finalOrigin);
    if (discoveredCoaLinks.length > 0) {
        coaHubUrl = discoveredCoaLinks[0];
    }

    if (!isInlineMode && options.checkCoaPages && !coaPageHtml) {
        const shouldProbe =
            discoveredCoaLinks.length > 0
            || vertical === 'hemp_thca_cbd'
            || vertical === 'supplements_wellness'
            || options.targetVertical === 'hemp_thca_cbd';

        if (shouldProbe) {
            const candidates = discoveredCoaLinks.length > 0
                ? discoveredCoaLinks
                : STANDARD_COA_PATHS.map((p) => `${finalOrigin}${p}`);

            for (const candidateUrl of candidates.slice(0, 2)) {
                const coaRes = await safeFetchText(candidateUrl, Math.min(options.timeoutMs, 10000));
                if (coaRes.ok && coaRes.body.length > 300) {
                    coaPageHtml = coaRes.body;
                    coaHubUrl = coaRes.finalUrl;
                    break;
                }
            }
        }
    }

    const complianceSignals = extractComplianceSignals(
        html,
        coaPageHtml,
        coaHubUrl,
        finalOrigin,
        techStack,
    );

    const contacts = extractPublicContacts(`${html}\n${coaPageHtml ?? ''}`);

    const inferredBrandName =
        job.brandName?.trim()
        || (meta.pageTitle ? meta.pageTitle.split(/[|–—:-]/)[0]?.trim() : null)
        || domain;

    const { revenueLeaks, agencyPitchScore, pitchPriority, coldEmailHook } =
        evaluateRevenueLeaksAndScore({
            brandName: inferredBrandName,
            domain,
            vertical,
            isConsumable,
            targetVertical: options.targetVertical,
            hasMetaDescription: meta.hasMetaDescription,
            techStack,
            catalog,
            compliance: complianceSignals,
        });

    const auditStatus: AuditStatus = techStack.isShopify ? 'AUDITED' : 'NOT_SHOPIFY_AUDITED';

    return {
        domain,
        normalizedUrl: baseUrl,
        brandName: inferredBrandName,
        contactName: job.contactName ?? null,
        crmRecordId: job.crmRecordId ?? null,
        auditStatus,
        isShopify: techStack.isShopify,
        inferredVertical: vertical,
        isConsumableBrand: isConsumable,
        agencyPitchScore,
        pitchPriority,
        topLeakCode: revenueLeaks[0]?.code ?? null,
        leakCodesSummary: revenueLeaks.map((l) => l.code).join(', '),
        detectedStackSummary: techStack.allTools.join(', '),
        isRunningPaidAds: techStack.isRunningPaidAds,
        hasEmailSms: techStack.hasEmailSms,
        hasSubscriptions: techStack.hasSubscriptions,
        hasReviews: techStack.hasReviews,
        totalProductsSampled: catalog.totalProductsSampled,
        outOfStockRatePercent: catalog.outOfStockRatePercent,
        priceAvg: catalog.priceAvg,
        hasCoaHub: complianceSignals.hasCoaHub,
        manualPdfCoaCount: complianceSignals.manualPdfCoaCount,
        usesLabPortalEmbed: complianceSignals.usesLabPortalEmbed,
        hasAgeGate: complianceSignals.hasAgeGate,
        hasFdaDisclaimer: complianceSignals.hasFdaDisclaimer,
        coaHubUrl: complianceSignals.coaHubUrl,
        primaryEmail: contacts.emails[0] ?? null,
        coldEmailHook,
        billed: false,
        errorCode: null,
        errorMessage: null,
        storefront: {
            pageTitle: meta.pageTitle,
            metaDescription: meta.metaDescription,
            hasMetaDescription: meta.hasMetaDescription,
            finalUrl,
            httpStatus,
        },
        techStack,
        catalog,
        complianceSignals,
        contacts,
        revenueLeaks,
        qa: {
            sourceMode,
            elapsedMs: Date.now() - startMs,
            processedAt: new Date().toISOString(),
        },
    };
}

export function resolveStoreJobs(input: ActorInput): StoreJobInput[] {
    const jobs: StoreJobInput[] = [];

    if (Array.isArray(input.domains)) {
        for (const d of input.domains) {
            if (typeof d === 'string' && d.trim()) {
                jobs.push({ domain: d.trim() });
            }
        }
    }

    if (Array.isArray(input.stores)) {
        for (const s of input.stores) {
            if (s && typeof s.domain === 'string' && s.domain.trim()) {
                jobs.push(s);
            }
        }
    }

    // Only run demoInlineStoreAudit if no real domains or stores were provided
    if (
        jobs.length === 0
        && input.demoInlineStoreAudit
        && typeof input.demoInlineStoreAudit.domain === 'string'
        && input.demoInlineStoreAudit.domain.trim()
    ) {
        jobs.push(input.demoInlineStoreAudit);
    }

    // Deduplicate by normalized domain while preserving order (skip demo marker if real domains present)
    const seen = new Set<string>();
    const deduped: StoreJobInput[] = [];
    for (const job of jobs) {
        const key = job.domain.trim().toLowerCase();
        if (jobs.length > 1 && key === DEMO_MARKER_DOMAIN) continue;
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push(job);
    }

    return deduped;
}

async function main(): Promise<void> {
    await Actor.init();

    const input = (await Actor.getInput<ActorInput>()) ?? {};
    const jobs = resolveStoreJobs(input);

    if (jobs.length === 0) {
        log.warning('No store domains or audit jobs supplied in input.');
        await Actor.setValue('AUDIT_SUMMARY', {
            totalJobs: 0,
            audited: 0,
            billed: 0,
            hotLeads: 0,
            warmLeads: 0,
            errorsByCategory: {},
        });
        await Actor.exit();
        return;
    }

    const timeoutMs = Math.max(5, Math.min(60, input.requestTimeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS)) * 1000;
    const targetVertical = input.targetVertical ?? 'all';
    const checkCoaPages = input.checkCoaPages !== false;
    const includeProductsSample = input.includeProductsSample !== false;

    const summary = {
        totalJobs: jobs.length,
        audited: 0,
        shopifyStores: 0,
        billed: 0,
        hotLeads: 0,
        warmLeads: 0,
        hempBrandsDetected: 0,
        errorsByCategory: {} as Record<string, number>,
        stoppedEarlyOnChargeLimit: false,
    };

    for (const job of jobs) {
        const result = await auditStore(job, {
            targetVertical,
            checkCoaPages,
            includeProductsSample,
            timeoutMs,
        });

        const isBillable =
            result.auditStatus === 'AUDITED' || result.auditStatus === 'NOT_SHOPIFY_AUDITED';

        if (isBillable) {
            summary.audited += 1;
            if (result.isShopify) summary.shopifyStores += 1;
            if (result.pitchPriority === 'HOT') summary.hotLeads += 1;
            if (result.pitchPriority === 'WARM') summary.warmLeads += 1;
            if (result.inferredVertical === 'hemp_thca_cbd') summary.hempBrandsDetected += 1;

            try {
                const charge = await Actor.charge({ eventName: EVENT_STORE_AUDITED, count: 1 });
                result.billed = true;
                summary.billed += 1;
                await Actor.pushData(result);

                if (charge?.eventChargeLimitReached) {
                    log.warning('User maxTotalChargeUsd limit reached; stopping run cleanly.');
                    summary.stoppedEarlyOnChargeLimit = true;
                    break;
                }
            } catch (err) {
                log.warning(`PPE charge skipped/local mode: ${err instanceof Error ? err.message : String(err)}`);
                await Actor.pushData(result);
            }
        } else {
            const cat = result.errorCode ?? result.auditStatus;
            summary.errorsByCategory[cat] = (summary.errorsByCategory[cat] ?? 0) + 1;
            await Actor.pushData(result);
        }
    }

    await Actor.setValue('AUDIT_SUMMARY', summary);
    log.info('Shopify DTC Pitch Audit complete', summary);
    await Actor.exit();
}

const isDirectEntry =
    typeof process !== 'undefined'
    && process.argv[1]
    && (process.argv[1].endsWith('/main.js') || process.argv[1].endsWith('/main.ts'));

if (isDirectEntry) {
    main().catch(async (err) => {
        log.exception(err instanceof Error ? err : new Error(String(err)), 'Fatal Actor error');
        await Actor.exit({ exitCode: 1 });
    });
}
