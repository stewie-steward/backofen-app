import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-03T12:00:00') });
  await page.goto('/');
});

const slot = (page, n) => page.locator(`.slot[data-i="${n - 1}"]`);

test('startet mit 6 freien Faechern', async ({ page }) => {
  await expect(page.locator('.slot')).toHaveCount(6);
  await expect(page.locator('.slot.empty')).toHaveCount(6);
});

test('Klick startet Timer, Anzeige 00:01:15 (00:05:00)', async ({ page }) => {
  // Sorte mit 5 Minuten anlegen
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await page.locator('#new-name').fill('Testkeks');
  await page.locator('#new-min').fill('5');
  await page.locator('#new-sec').fill('0');
  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await page.locator('#settings-close').click();

  await slot(page, 2).click();
  await page.locator('#pick-grid .btn', { hasText: 'Testkeks' }).click();
  await page.clock.runFor(75_000);
  await expect(slot(page, 2).locator('.time')).toHaveText('00:01:15(00:05:00)');
  await expect(slot(page, 2)).toHaveClass(/running/);
  await expect(slot(page, 1)).toHaveClass(/empty/);
});

test('Timer wird fertig, rausnehmen leert das Fach', async ({ page }) => {
  await slot(page, 1).click();
  await page.locator('#pick-grid .btn', { hasText: 'Butterplätzchen' }).click(); // 10 min
  await page.clock.runFor(10 * 60_000 + 1000);
  await expect(slot(page, 1)).toHaveClass(/done/);
  await slot(page, 1).click();
  await page.getByRole('button', { name: 'Blech rausgenommen' }).click();
  await expect(slot(page, 1)).toHaveClass(/empty/);
});

test('Ohne Sorte: nur Stoppuhr', async ({ page }) => {
  await slot(page, 3).click();
  await page.locator('#pick-grid .btn', { hasText: 'Ohne Sorte' }).click();
  await page.clock.runFor(5000);
  await expect(slot(page, 3).locator('.time')).toHaveText('00:00:05');
});

test('Zustand bleibt nach Reload erhalten (Browserstore)', async ({ page }) => {
  await slot(page, 4).click();
  await page.locator('#pick-grid .btn', { hasText: 'Lebkuchen' }).click();
  await page.clock.runFor(30_000);
  await page.reload();
  await expect(slot(page, 4)).toHaveClass(/running/);
  await expect(slot(page, 4).locator('.time')).toContainText('(00:15:00)');
  await expect(slot(page, 4).locator('.name')).toContainText('Lebkuchen');
});

test('Fachanzahl einstellbar', async ({ page }) => {
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await page.getByRole('button', { name: 'Mehr Fächer' }).click();
  await page.getByRole('button', { name: 'Mehr Fächer' }).click();
  await page.locator('#settings-close').click();
  await expect(page.locator('.slot')).toHaveCount(8);
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Weniger Fächer' }).click();
  await page.locator('#settings-close').click();
  await expect(page.locator('.slot')).toHaveCount(3);
});

test('Keksliste: bearbeiten und loeschen', async ({ page }) => {
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  const first = page.locator('#cookie-list li').first();
  await first.locator('input[type=text]').fill('Spritzgebäck');
  await first.locator('input[type=text]').blur();
  await page.getByRole('button', { name: 'Zimtsterne löschen' }).click();
  await page.locator('#settings-close').click();
  await slot(page, 1).click();
  await expect(page.locator('#pick-grid .btn', { hasText: 'Spritzgebäck' })).toBeVisible();
  await expect(page.locator('#pick-grid .btn', { hasText: 'Zimtsterne' })).toHaveCount(0);
});

test('eigenes Backrohr-Bild hochladen und zuruecksetzen', async ({ page }) => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4EIwESMolGFlVAAAQMAAdQUMkEAAAAASUVORK5CYII=', 'base64');
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await page.locator('#image-file').setInputFiles({ name: 'ofen.png', mimeType: 'image/png', buffer: png });
  await expect.poll(() => page.evaluate(() => localStorage.getItem('backofen-app/v1/image'))).toMatch(/^data:image\/jpeg/);
  await expect.poll(() => page.locator('#oven').evaluate((e) => e.style.backgroundImage)).toContain('data:image/jpeg');
  await page.reload();
  expect(await page.locator('#oven').evaluate((e) => e.style.backgroundImage)).toContain('data:image/jpeg');
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await page.locator('#image-reset').click();
  expect(await page.evaluate(() => localStorage.getItem('backofen-app/v1/image'))).toBeNull();
});

test('Manifest und Icons sind erreichbar', async ({ request }) => {
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m.display).toBe('standalone');
  for (const i of m.icons) expect((await request.get('/' + i.src)).ok()).toBeTruthy();
  expect((await request.get('/icons/apple-touch-icon.png')).ok()).toBeTruthy();
});
