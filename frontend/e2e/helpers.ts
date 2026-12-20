import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const password = process.env.E2E_PASSWORD;
export const CLIENT_EMAIL = process.env.E2E_EMAIL ?? 'demo@greenforce.dev';
/** Seeded Green Wave accounts (backend/src/db/seed/seed.ts → DEMO_STAFF); same password as the client. */
export const HEAD_EMAIL = process.env.E2E_HEAD_EMAIL ?? 'head.compliance@greenforce.dev';
export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'gw-admin@greenforce.dev';

/** Restores the seeded state (Green Wave admin, demo mode only; 404 outside demo mode is accepted). */
export async function resetDemo(page: Page, request: APIRequestContext) {
  await request.post('/api/v1/auth/login', { data: { email: ADMIN_EMAIL, password } });
  const reset = await request.post('/api/v1/demo/reset');
  expect([204, 404]).toContain(reset.status());
  // The request fixture shares the browser context's cookies; sign out so the UI sign-in is exercised.
  await page.context().clearCookies();
}

export async function signIn(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password!);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}
