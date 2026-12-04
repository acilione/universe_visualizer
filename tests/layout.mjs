import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

await mkdir('test-results', { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const sizes = [
  [320, 568], [667, 375], [390, 844], [390, 650], [768, 720], [1024, 650], [1280, 720],
  [1440, 900], [1920, 650], [1920, 1080], [2560, 720], [960, 540]
];
const base = process.env.TEST_URL || 'http://localhost:5173';
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 0.6, reducedMotion: 'reduce' });
  page.setDefaultTimeout(30000);
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('aether.preferences', JSON.stringify({ quality: 'low', autoRotate: false })));
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status:204 }));
  await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
  await expect(page.locator('.loading')).toBeHidden({timeout:60000});
  if (process.env.LAYOUT_STYLE_FILE) await page.addStyleTag({ path: process.env.LAYOUT_STYLE_FILE });

  async function assertPanelLayout(label) {
    const geometry = await page.evaluate(() => {
      const boxes = selectors => selectors.map(selector => {
        const rect = document.querySelector(selector).getBoundingClientRect();
        return { selector, x:rect.x, y:rect.y, right:rect.right, bottom:rect.bottom, width:rect.width, height:rect.height };
      }).filter(rect => rect.width && rect.height);
      return {
        outside: document.documentElement.scrollWidth > innerWidth, width:innerWidth, height:innerHeight,
        header: boxes(['.brand','.search-button','.planet-browser-button','.constellation-browser-button','.vr-button','.settings-button']),
        panels: boxes(['.topbar','.intro','.left-panel','.right-panel','.bottom-panel','.view-controls']),
      };
    });
    assert.equal(geometry.outside, false, label);
    for (const group of [geometry.header, geometry.panels]) {
      for (const [index, a] of group.entries()) {
        assert.ok(a.x >= -1 && a.right <= geometry.width + 1 && a.y >= -1 && a.bottom <= geometry.height + 1,
          label + ': fits viewport ' + a.selector);
        for (const b of group.slice(index + 1)) {
          assert.ok(a.right <= b.x + 1 || b.right <= a.x + 1 || a.bottom <= b.y + 1 || b.bottom <= a.y + 1,
            label + ': overlapping ' + a.selector + ' and ' + b.selector);
        }
      }
    }
  }

  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await assertPanelLayout(`combined ${width}x${height}`); console.log(`Combined ${width}x${height}`);
    await page.locator('.top-actions [data-action="constellations"]').click();
    await expect(page.locator('#constellation-results [data-constellation]')).toHaveCount(88);
    await expect(page.locator('#constellation-search')).toBeInViewport();
    await expect(page.locator('[data-action="view-constellations"]')).toBeEnabled();
    if (width === 1920 && height === 650) await page.screenshot({ path: 'test-results/layout-constellation-modal-short.png' });
    await page.keyboard.press('Escape');
    if (width === 1920 && height === 650) await page.screenshot({ path: 'test-results/layout-solar-short.png' });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.top-actions [data-action="constellations"]').click();
  await page.locator('#constellation-results [data-constellation="Ori"]').click();
  await page.locator('[data-action="view-constellations"]').click();
  await expect(page.locator('#modal')).not.toBeVisible({ timeout: 60000 });
  await expect(page.locator('.app-shell')).toHaveClass(/constellation-view/);
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await assertPanelLayout(`constellation ${width}x${height}`); console.log(`Constellation ${width}x${height}`);
    if (width === 390 && height === 650) await page.screenshot({ path: 'test-results/layout-constellation-mobile-short.png' });
  }
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.locator('[data-action="settings"]').click();
    await page.locator('#language-setting').focus();
    const spacing = await page.evaluate(() => {
      const label = document.querySelector('label[for="language-setting"]').getBoundingClientRect();
      const input = document.querySelector('#language-setting').getBoundingClientRect();
      return { labelBottom: label.bottom, inputTop: input.top, inputRight: input.right, viewportWidth: innerWidth };
    });
    assert.ok(spacing.labelBottom + 8 <= spacing.inputTop, `settings ${width}: language label remains clear of the focused control`);
    assert.ok(spacing.inputRight < spacing.viewportWidth, `settings ${width}: language setting stays within the viewport`);
    if (width === 390) await page.screenshot({ path: 'test-results/layout-settings-mobile.png' });
    await page.keyboard.press('Escape');
  }
  assert.deepEqual(errors, []);
  console.log(`Responsive geometry passed at ${sizes.length} viewport sizes for the combined map, constellations and settings.`);
} finally {
  await browser.close();
}



