import { test, expect } from '@playwright/test';

// Runs ONLY against the Next.js dev server (see the web-dev-smoke CI job).
// Guards the PR #10 regression: if the dev CSP blocks React's dev-mode
// eval again, hydration silently dies and this login degrades to a
// native GET with the password in the URL instead of a POST + /app.
test('dev server: login posts to the API and reaches /app', async ({ page }) => {
  const loginPosts: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/auth/login') && r.method() === 'POST') {
      loginPosts.push(r.url());
    }
  });

  await page.goto('/login');
  // Dev-mode hydration can land after first paint; give the client
  // bundle a moment to attach before interacting.
  await page.waitForLoadState('networkidle').catch(() => undefined);

  await page.getByLabel(/Email/i).fill('member@volt.test');
  await page.getByLabel(/Password/i).fill('Volt12345!');
  await page.getByRole('button', { name: /^Log in$/i }).click();

  await expect(page).toHaveURL(/\/app/, { timeout: 20_000 });
  expect(loginPosts.length).toBeGreaterThan(0);
  expect(page.url()).not.toContain('password');
});
