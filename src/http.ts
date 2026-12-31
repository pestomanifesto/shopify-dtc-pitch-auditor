import dns from 'node:dns/promises';
import net from 'node:net';

export interface SafeHttpFetchResult {
    ok: boolean;
    status: number | null;
    finalUrl: string;
    contentType: string;
    headers: Record<string, string>;
    body: string;
    blockedReason?: 'PASSWORD_PROTECTED' | 'BOT_BLOCKED' | null;
    errorCode?: string | null;
    errorMessage?: string | null;
}

const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 8 * 1024 * 1024; // 8 MB cap

export function normalizeStoreUrl(raw: string): { url: string; domain: string } | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;

    let candidate = trimmed;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
        candidate = `https://${candidate.replace(/^\/+/, '')}`;
    }

    let parsed: URL;
    try {
        parsed = new URL(candidate);
    } catch {
        return null;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
    }

    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (!host || (!host.includes('.') && host !== 'localhost')) {
        return null;
    }

    return {
        url: `${parsed.protocol}//${parsed.host}`,
        domain: host.replace(/^www\./, ''),
    };
}

export function isPrivateOrReservedIp(ip: string): boolean {
    const normalized = ip.toLowerCase().trim();
    if (!normalized) return true;

    if (normalized.startsWith('::ffff:')) {
        return isPrivateOrReservedIp(normalized.slice(7));
    }

    const ipType = net.isIP(normalized);
    if (ipType === 4) {
        const parts = normalized.split('.').map((p) => Number.parseInt(p, 10));
        if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
        const [a, b] = parts;
        if (a === 0 || a === 10 || a === 127) return true;
        if (a === 169 && b === 254) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 192 && b === 168) return true;
        if (a === 100 && b >= 64 && b <= 127) return true;
        if (a >= 224) return true;
        return false;
    }

    if (ipType === 6) {
        if (normalized === '::' || normalized === '::1') return true;
        if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
        if (/^fe[89ab]/.test(normalized)) return true;
        if (normalized.startsWith('ff')) return true;
        return false;
    }

    return true;
}

export async function assertPublicUrl(rawUrl: string): Promise<URL> {
    let parsed: URL;
    try {
        parsed = new URL(rawUrl);
    } catch {
        throw new Error('SSRF_INVALID_URL: Malformed URL');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(`SSRF_BLOCKED_PROTOCOL: Unsupported protocol ${parsed.protocol}`);
    }

    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
        hostname === 'localhost'
        || hostname.endsWith('.localhost')
        || hostname.endsWith('.local')
        || hostname.endsWith('.internal')
        || hostname === 'metadata.google.internal'
    ) {
        throw new Error(`SSRF_BLOCKED_HOST: Disallowed internal host ${hostname}`);
    }

    if (net.isIP(hostname) !== 0) {
        if (isPrivateOrReservedIp(hostname)) {
            throw new Error(`SSRF_BLOCKED_IP: Disallowed private/reserved IP ${hostname}`);
        }
        return parsed;
    }

    let records: Array<{ address: string }>;
    try {
        records = await dns.lookup(hostname, { all: true, verbatim: true });
    } catch {
        throw new Error(`DNS_LOOKUP_FAILED: Could not resolve host ${hostname}`);
    }

    if (!records.length) {
        throw new Error(`DNS_LOOKUP_FAILED: No DNS records returned for ${hostname}`);
    }

    for (const rec of records) {
        if (isPrivateOrReservedIp(rec.address)) {
            throw new Error(`SSRF_BLOCKED_DNS_IP: Host ${hostname} resolved to private IP ${rec.address}`);
        }
    }

    return parsed;
}

export function detectStorefrontBlock(
    html: string,
    status: number | null,
    finalUrl: string,
): 'PASSWORD_PROTECTED' | 'BOT_BLOCKED' | null {
    const lowerUrl = finalUrl.toLowerCase();
    const snippet = html.slice(0, 12000).toLowerCase();

    if (
        lowerUrl.endsWith('/password')
        || lowerUrl.includes('/password?')
        || (snippet.includes('enter store using password') && snippet.includes('shopify'))
        || snippet.includes('opening soon') && snippet.includes('form action="/password"')
        || snippet.includes('id="login_form"') && snippet.includes('/password')
    ) {
        return 'PASSWORD_PROTECTED';
    }

    if (
        status === 403
        || status === 429
        || status === 503
        || snippet.includes('just a moment...')
        || snippet.includes('cf-browser-verification')
        || snippet.includes('/cdn-cgi/challenge-platform/')
        || snippet.includes('checking your browser before accessing')
        || snippet.includes('attention required! | cloudflare')
        || snippet.includes('perimeterx')
        || snippet.includes('px-captcha')
        || snippet.includes('datadome')
    ) {
        return 'BOT_BLOCKED';
    }

    return null;
}

async function readTextWithLimit(response: Response, maxBytes: number): Promise<string> {
    if (!response.body) {
        return '';
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
            total += value.byteLength;
            if (total > maxBytes) {
                try {
                    await reader.cancel();
                } catch {
                    // ignore cancel failure
                }
                throw new Error(`BODY_TOO_LARGE: Exceeded ${maxBytes} bytes`);
            }
            chunks.push(value);
        }
    }

    return Buffer.concat(chunks).toString('utf8');
}

export async function safeFetchText(
    targetUrl: string,
    timeoutMs: number,
    acceptHeader = 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
): Promise<SafeHttpFetchResult> {
    let currentUrl = targetUrl;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        try {
            await assertPublicUrl(currentUrl);
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            const code = msg.split(':')[0] || 'SSRF_BLOCKED';
            return {
                ok: false,
                status: null,
                finalUrl: currentUrl,
                contentType: '',
                headers: {},
                body: '',
                errorCode: code,
                errorMessage: msg,
            };
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        try {
            const response = await fetch(currentUrl, {
                method: 'GET',
                redirect: 'manual',
                signal: controller.signal,
                headers: {
                    'User-Agent': 'Mozilla/5.0 (compatible; ShopifyPitchAuditor/1.0; +https://apify.com)',
                    Accept: acceptHeader,
                    'Accept-Language': 'en-US,en;q=0.9',
                    // Avoid Brotli ('br') corruption through intermediate proxies
                    'Accept-Encoding': 'gzip, deflate',
                },
            });

            if (response.status >= 300 && response.status < 400) {
                const location = response.headers.get('location');
                if (!location) {
                    return {
                        ok: false,
                        status: response.status,
                        finalUrl: currentUrl,
                        contentType: '',
                        headers: {},
                        body: '',
                        errorCode: 'REDIRECT_WITHOUT_LOCATION',
                        errorMessage: `HTTP ${response.status} redirect without Location header`,
                    };
                }
                currentUrl = new URL(location, currentUrl).toString();
                continue;
            }

            const headers: Record<string, string> = {};
            response.headers.forEach((value, key) => {
                headers[key.toLowerCase()] = value;
            });
            const contentType = headers['content-type'] ?? '';
            const body = await readTextWithLimit(response, MAX_BODY_BYTES);
            const blockedReason = detectStorefrontBlock(body, response.status, currentUrl);

            return {
                ok: response.ok && !blockedReason,
                status: response.status,
                finalUrl: currentUrl,
                contentType,
                headers,
                body,
                blockedReason,
                errorCode: blockedReason ?? (response.ok ? null : `HTTP_${response.status}`),
                errorMessage: blockedReason
                    ? `Storefront blocked (${blockedReason}) at ${currentUrl}`
                    : response.ok
                        ? null
                        : `HTTP ${response.status} from ${currentUrl}`,
            };
        } catch (err) {
            const isAbort = err instanceof Error && err.name === 'AbortError';
            return {
                ok: false,
                status: null,
                finalUrl: currentUrl,
                contentType: '',
                headers: {},
                body: '',
                errorCode: isAbort ? 'HTTP_TIMEOUT' : 'HTTP_NETWORK_ERROR',
                errorMessage: isAbort
                    ? `Request timed out after ${timeoutMs}ms`
                    : (err instanceof Error ? err.message : String(err)),
            };
        } finally {
            clearTimeout(timer);
        }
    }

    return {
        ok: false,
        status: null,
        finalUrl: currentUrl,
        contentType: '',
        headers: {},
        body: '',
        errorCode: 'TOO_MANY_REDIRECTS',
        errorMessage: `Exceeded maximum ${MAX_REDIRECTS} redirects`,
    };
}
