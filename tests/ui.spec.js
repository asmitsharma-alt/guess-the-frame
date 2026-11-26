const { test, expect } = require('@playwright/test');

test('Homepage loads correctly', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Guess The Frame/);
  await expect(page.locator('#homeScreen.active')).toBeVisible();
  await expect(page.locator('.h-hero')).toBeVisible();
  await expect(page.locator('.h-card-mp, .h-card-play').first()).toBeVisible();
});

test('The collage background appears only on the home page', async ({ page }) => {
  await page.goto('/');
  const backdrop = page.locator('.bg-backdrop');
  await expect(backdrop).toHaveCSS('background-image', /neon-miami-collage\.webp/);
  await expect(backdrop).toHaveCSS('filter', 'none');
  await page.evaluate(() => UI.showScreen('playerLobbyScreen'));
  await expect(backdrop).toHaveCSS('background-image', /cinema_bg\.webp/);
  await page.evaluate(() => UI.showScreen('gameScreen'));
  await expect(backdrop).toHaveCSS('background-image', /cinema_bg\.webp/);
  await page.evaluate(() => UI.showScreen('homeScreen'));
  await expect(backdrop).toHaveCSS('background-image', /neon-miami-collage\.webp/);
});

test('Primary screens do not create horizontal page overflow', async ({ page }) => {
  await page.goto('/');
  const overflow = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth - window.innerWidth,
    bodyWidth: document.body.scrollWidth - window.innerWidth,
  }));
  expect(overflow.width).toBeLessThanOrEqual(1);
  expect(overflow.bodyWidth).toBeLessThanOrEqual(1);
});

test('Section intro transition overlay renders and toggles properly', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const ov = document.getElementById('secIntroOv');
    if (ov) ov.classList.add('on');
  });
  await expect(page.locator('#secIntroOv.on')).toBeVisible();
  await page.evaluate(() => {
    const ov = document.getElementById('secIntroOv');
    if (ov) ov.classList.remove('on');
  });
  await expect(page.locator('#secIntroOv')).not.toHaveClass(/on/);
});
