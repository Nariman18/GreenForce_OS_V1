import { expect, test } from '@playwright/test';
import { CLIENT_EMAIL, HEAD_EMAIL, password, resetDemo, signIn } from './helpers';

test.skip(!password, 'Set E2E_PASSWORD to the demo account password');

test('Green Wave review: locked submission → item review → approval → sealed passport → share link', async ({
  page,
  request,
}) => {
  await resetDemo(page, request);

  // Client: the seeded Tingbjerg project is awaiting review and locked.
  await signIn(page, CLIENT_EMAIL);
  await page.getByRole('button', { name: /Awaiting Green Wave review/ }).click();
  await page.getByRole('link', { name: /Tingbjerg Block C/ }).click();
  await expect(page.getByText(/Read-only while Green Wave reviews submission #1/).first()).toBeVisible();
  await page.getByRole('link', { name: 'Setup' }).click();
  await expect(page.getByRole('button', { name: 'Save setup' })).toHaveCount(0);

  // Reviewer: console → queue → workspace.
  await signIn(page, HEAD_EMAIL);
  await expect(page.getByRole('heading', { name: 'Review console' })).toBeVisible();
  await page.getByRole('link', { name: 'Tingbjerg Block C — social housing renovation' }).click();
  await expect(page.getByText(/locked snapshot [a-f0-9]{64}/)).toBeVisible();
  await page.getByRole('button', { name: 'Accept all passing rules' }).click();

  // Verify every document, then accept any remaining rule.
  const verify = page.getByRole('button', { name: 'Verify', exact: true });
  await expect(verify.first()).toBeVisible();
  while ((await page.locator('button[aria-pressed="false"]', { hasText: /^Verify$/ }).count()) > 0) {
    await page
      .locator('button[aria-pressed="false"]', { hasText: /^Verify$/ })
      .first()
      .click();
    await page.waitForLoadState('networkidle');
  }
  while ((await page.locator('button[aria-pressed="false"]', { hasText: /^Accept$/ }).count()) > 0) {
    await page
      .locator('button[aria-pressed="false"]', { hasText: /^Accept$/ })
      .first()
      .click();
    await page.waitForLoadState('networkidle');
  }

  await page.getByRole('button', { name: 'Approve & issue passport' }).click();
  await expect(page.getByText('Verified passport v1 issued.')).toBeVisible();

  // Client: verified passport with seal, then a read-only share link opened without a session.
  await signIn(page, CLIENT_EMAIL);
  await page.getByRole('button', { name: /^Verified/ }).click();
  await page.getByRole('link', { name: /Tingbjerg Block C/ }).click();
  await page.getByRole('link', { name: /Verified passport/ }).click();
  await expect(page.getByRole('heading', { name: 'Verified Compliance Passport' })).toBeVisible();
  await expect(page.getByText('Electronic seal')).toBeVisible();

  await page.getByLabel('Shared with').fill('Nordic Mortgage Bank (demo)');
  await page.getByRole('button', { name: 'Create link' }).click();
  const url = await page.getByLabel('Share link').inputValue();
  const path = new URL(url).pathname;

  await page.context().clearCookies();
  await page.goto(path);
  await expect(page.getByText('Verified passport — authentic')).toBeVisible();
  await expect(page.getByText('Electronic seal valid')).toBeVisible();
});
