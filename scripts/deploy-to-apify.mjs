#!/usr/bin/env node
/**
 * Zero-dependency Apify REST API v2 deployer, cloud builder, smoke-tester, and example-task publisher.
 *
 * Requires APIFY_TOKEN in environment (never logged or echoed).
 *
 * Usage:
 *   node scripts/deploy-to-apify.mjs --dry-run
 *   APIFY_TOKEN=... node scripts/deploy-to-apify.mjs
 *   APIFY_TOKEN=... node scripts/deploy-to-apify.mjs --publish
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const shouldPublish = args.has('--publish');
const skipSmokeTests = args.has('--skip-smoke-tests');

const specPath = path.join(root, 'apify-deploy-spec.json');
if (!fs.existsSync(specPath)) {
    console.error('Missing apify-deploy-spec.json at repo root.');
    process.exit(1);
}
const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));

const API_BASE = 'https://api.apify.com/v2';
const token = process.env.APIFY_TOKEN?.trim();

function getNested(obj, dotPath) {
    return dotPath.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
}

async function apifyFetch(endpoint, options = {}) {
    const url = `${API_BASE}${endpoint}`;
    const headers = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers ?? {}),
    };
    const res = await fetch(url, {
        ...options,
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
        json = text ? JSON.parse(text) : null;
    } catch {
        json = { raw: text.slice(0, 500) };
    }
    if (!res.ok) {
        const err = new Error(`Apify API ${res.status} on ${options.method ?? 'GET'} ${endpoint}: ${JSON.stringify(json)}`);
        err.status = res.status;
        err.payload = json;
        throw err;
    }
    return json;
}

async function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}

async function waitForBuild(actorId, buildId) {
    const deadline = Date.now() + 5 * 60 * 1000;
    while (Date.now() < deadline) {
        const res = await apifyFetch(`/actor-builds/${buildId}`);
        const status = res?.data?.status;
        if (status === 'SUCCEEDED') return res.data;
        if (status === 'FAILED' || status === 'ABORTED' || status === 'TIMED-OUT') {
            throw new Error(`Apify build ${buildId} ended with status ${status}`);
        }
        process.stdout.write('.');
        await sleep(4000);
    }
    throw new Error(`Timed out waiting for build ${buildId} on actor ${actorId}`);
}

async function waitForRun(runId) {
    const deadline = Date.now() + 3 * 60 * 1000;
    while (Date.now() < deadline) {
        const res = await apifyFetch(`/actor-runs/${runId}`);
        const status = res?.data?.status;
        if (status === 'SUCCEEDED') return res.data;
        if (status === 'FAILED' || status === 'ABORTED' || status === 'TIMED-OUT') {
            throw new Error(`Smoke test run ${runId} ended with status ${status}`);
        }
        process.stdout.write('.');
        await sleep(3000);
    }
    throw new Error(`Timed out waiting for run ${runId}`);
}

function buildActorPayload(includeVersions = true) {
    const payload = {
        name: spec.name,
        title: spec.title,
        description: spec.description,
        seoTitle: spec.seoTitle,
        seoDescription: spec.seoDescription,
        categories: spec.categories,
        defaultRunOptions: spec.defaultRunOptions,
    };
    if (includeVersions) {
        payload.versions = [
            {
                versionNumber: spec.versionNumber ?? '1.0',
                sourceType: 'GIT_REPO',
                gitRepoUrl: `${spec.gitRepoUrl}#${spec.gitBranchName ?? 'main'}`,
                buildTag: 'latest',
            },
        ];
    }
    return payload;
}

if (dryRun) {
    console.log('[DRY RUN] Validated apify-deploy-spec.json successfully:');
    console.log(JSON.stringify({
        actorPayload: buildActorPayload(true),
        smokeTestsCount: spec.smokeTests?.length ?? 0,
        exampleTasksCount: spec.exampleTasks?.length ?? 0,
        publishRequested: shouldPublish,
    }, null, 2));
    process.exit(0);
}

if (!token) {
    console.error('Missing APIFY_TOKEN environment variable. Run with --dry-run to validate config offline.');
    process.exit(1);
}

async function main() {
    const meRes = await apifyFetch('/users/me');
    const username = meRes?.data?.username;
    if (!username) {
        throw new Error('Could not resolve Apify username from /v2/users/me');
    }
    console.log(`Authenticated as Apify user: ${username}`);

    const actorSlug = `${username}~${spec.name}`;
    let actor = null;
    let buildVersion = spec.versionNumber ?? '1.0';
    try {
        const existing = await apifyFetch(`/actors/${actorSlug}`);
        actor = existing.data;
        const existingVersions = Array.isArray(actor.versions) ? actor.versions : [];
        if (existingVersions.length > 0 && existingVersions[0].versionNumber) {
            buildVersion = existingVersions[0].versionNumber;
        }
        console.log(`Found existing Actor ${actorSlug} (${actor.id}, v${buildVersion}) — updating metadata while preserving versions & webhooks...`);
        const updated = await apifyFetch(`/actors/${actor.id}`, {
            method: 'PUT',
            body: buildActorPayload(existingVersions.length === 0),
        });
        actor = updated.data;
    } catch (err) {
        if (err.status !== 404) throw err;
        console.log(`Creating new private Actor ${actorSlug} linked to ${spec.gitRepoUrl}...`);
        const created = await apifyFetch('/actors', {
            method: 'POST',
            body: {
                ...buildActorPayload(true),
                isPublic: false,
            },
        });
        actor = created.data;
    }

    console.log(`Triggering Apify Cloud build for ${actorSlug} (v${buildVersion})...`);
    const buildStart = await apifyFetch(`/actors/${actor.id}/builds?version=${encodeURIComponent(buildVersion)}&tag=latest`, {
        method: 'POST',
    });
    const build = await waitForBuild(actor.id, buildStart.data.id);
    console.log(`\nBuild SUCCEEDED: ${build.id} (buildNumber ${build.buildNumber})`);

    if (!skipSmokeTests && Array.isArray(spec.smokeTests)) {
        for (const testCase of spec.smokeTests) {
            console.log(`Running cloud smoke test: "${testCase.name}"...`);
            const runStart = await apifyFetch(`/actors/${actor.id}/runs`, {
                method: 'POST',
                body: testCase.input,
            });
            const run = await waitForRun(runStart.data.id);
            const items = await apifyFetch(`/datasets/${run.defaultDatasetId}/items?clean=true`);
            const list = Array.isArray(items) ? items : [];
            if (list.length < (testCase.expect?.minItems ?? 1)) {
                throw new Error(`Smoke test "${testCase.name}" returned ${list.length} items (expected >= ${testCase.expect?.minItems ?? 1}).`);
            }
            const first = list[0];
            for (const [dotKey, expectedVal] of Object.entries(testCase.expect?.firstItemFieldEquals ?? {})) {
                const actualVal = getNested(first, dotKey);
                if (actualVal !== expectedVal) {
                    throw new Error(`Smoke test "${testCase.name}" failed assertion ${dotKey}: expected ${JSON.stringify(expectedVal)}, got ${JSON.stringify(actualVal)}`);
                }
            }
            console.log(`\n  PASS: "${testCase.name}" (${list.length} item(s), run ${run.id})`);
        }
    }

    if (Array.isArray(spec.exampleTasks) && spec.exampleTasks.length > 0) {
        const existingTasksRes = await apifyFetch('/actor-tasks?limit=100');
        const existingByName = new Map((existingTasksRes?.data?.items ?? []).map((t) => [t.name, t]));
        for (const taskSpec of spec.exampleTasks) {
            const existingTask = existingByName.get(taskSpec.name);
            if (existingTask) {
                await apifyFetch(`/actor-tasks/${existingTask.id}`, {
                    method: 'PUT',
                    body: {
                        title: taskSpec.title,
                        description: taskSpec.description,
                        input: taskSpec.input,
                    },
                });
                console.log(`Updated saved task: ${taskSpec.name}`);
            } else {
                await apifyFetch('/actor-tasks', {
                    method: 'POST',
                    body: {
                        actId: actor.id,
                        name: taskSpec.name,
                        title: taskSpec.title,
                        description: taskSpec.description,
                        input: taskSpec.input,
                    },
                });
                console.log(`Created saved task: ${taskSpec.name}`);
            }
        }
    }

    if (shouldPublish) {
        await apifyFetch(`/actors/${actor.id}`, {
            method: 'PUT',
            body: {
                isPublic: true,
                title: spec.title,
                categories: spec.categories,
            },
        });
        console.log(`Published Actor publicly: https://apify.com/${username}/${spec.name}`);
    } else {
        console.log(`Actor staged privately (pass --publish to make public): https://console.apify.com/actors/${actor.id}`);
    }

    console.log('\nReminder: Confirm Pay-Per-Event pricing & payout details in Apify Console -> Publication -> Monetization.');
}

main().catch((err) => {
    console.error('\nDeployment failed:', err.message);
    process.exit(1);
});
