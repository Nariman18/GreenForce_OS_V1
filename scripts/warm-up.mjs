#!/usr/bin/env node
/**
 * Warms a freshly started GreenForce stack (CTO feedback P1-05): waits for the API health check, then requests the
 * main pages so the first real visitor does not hit a cold start. Every request times out; the script exits non-zero
 * if the stack does not come up.
 *
 *   node scripts/warm-up.mjs [baseUrl]        (default http://localhost:3000, or WARM_BASE_URL)
 */
const base = (process.argv[2] ?? process.env.WARM_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const TIMEOUT_MS = 15_000;
const ATTEMPTS = 20;
const PAGES = ['/login', '/', '/admin', '/projects/new'];

const request = async (path) => {
  const started = Date.now();
  const response = await fetch(`${base}${path}`, {
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return { status: response.status, ms: Date.now() - started };
};

async function waitForHealth() {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const { status, ms } = await request('/api/v1/health');
      if (status === 200) return console.log(`✓ API healthy (${ms} ms)`);
      console.log(`… API answered ${status}, retrying (${attempt}/${ATTEMPTS})`);
    } catch (error) {
      console.log(`… API not reachable (${error.name}), retrying (${attempt}/${ATTEMPTS})`);
    }
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
  throw new Error(`API at ${base} did not become healthy`);
}

try {
  await waitForHealth();
  for (const path of PAGES) {
    const { status, ms } = await request(path);
    console.log(`✓ ${path} → ${status} (${ms} ms)`);
  }
} catch (error) {
  console.error(`✗ warm-up failed: ${error.message}`);
  process.exit(1);
}
