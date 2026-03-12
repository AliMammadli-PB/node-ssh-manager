// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('SSH Manager', () => {
  test('home page loads and shows main UI', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-title')).toBeVisible();
    await expect(page.getByRole('button', { name: /yeni bağlantı|new connection/i })).toBeVisible();
    await expect(page.locator('.terminal-panel')).toHaveCount(2);
  });

  test('shortcuts panel opens from button', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /kısayollar|shortcuts/i }).click();
    await expect(page.locator('.shortcuts-panel.open')).toBeVisible();
    await expect(page.locator('#shortcuts-search')).toBeVisible();
    await expect(page.locator('.shortcut-item')).toHaveCount(7);
  });

  test('shortcut search filters list', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /kısayollar|shortcuts/i }).click();
    await page.locator('#shortcuts-search').fill('ctrl');
    await expect(page.locator('.shortcut-item')).toHaveCount(6);
    await page.locator('#shortcuts-search').fill('escape');
    await expect(page.locator('.shortcut-item')).toHaveCount(1);
  });

  test('clicking shortcut shows description', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /kısayollar|shortcuts/i }).click();
    await page.locator('.shortcut-item').first().click();
    await expect(page.locator('#shortcut-detail')).not.toHaveAttribute('hidden', '');
    await expect(page.locator('#shortcut-detail')).not.toBeEmpty();
  });

  test('language selector changes UI language', async ({ page }) => {
    await page.goto('/');
    await page.locator('#lang-select').selectOption('en');
    await expect(page.getByRole('button', { name: /new connection/i })).toBeVisible();
    await page.locator('#lang-select').selectOption('tr');
    await expect(page.getByRole('button', { name: /yeni bağlantı/i })).toBeVisible();
  });

  test('connection select and connect button exist in both panels', async ({ page }) => {
    await page.goto('/');
    const panels = page.locator('.terminal-panel');
    await expect(panels).toHaveCount(2);
    await expect(panels.locator('.connection-select')).toHaveCount(2);
    await expect(panels.locator('.btn-connect')).toHaveCount(2);
  });
});
