import assert from 'node:assert/strict';
import { chromium, expect as playwrightExpect } from '@playwright/test';
import { fieldColumns } from '../src/gaia-dr4.js';

const base = process.env.TEST_URL || 'http://localhost:5173';
const expect = playwrightExpect.configure({ timeout: 45000 });
const browser = await chromium.launch({ args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce',
  ignoreHTTPSErrors: process.env.TEST_IGNORE_CERT === '1' });
const page = await context.newPage();
const tiles = [], errors = [];
page.on('pageerror', e => errors.push(e.message));
context.on('response', r => { if(r.url().includes('/catalog/gaia-dr4/')) tiles.push([r.url(),r.status()]); });
await context.addInitScript(() => localStorage.setItem('aether.preferences',JSON.stringify({quality:'low',autoRotate:false})));
await context.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:204}));
await context.route('https://fonts.gstatic.com/**',r=>r.fulfill({status:204}));
// Exercise the offline archive path deterministically on CI. Production sky files stay real.
await context.route('https://gea.esac.esa.int/tap-server/tap/sync?**', r=>r.abort());
try {
  await page.goto(base,{waitUntil:'domcontentloaded'});
  const gaia = page.locator('.catalogue-view-switch [data-action="gaia-stream"]');
  await expect(gaia).toHaveText('Gaia DR4');
  await expect(page.locator('.app-shell')).toHaveClass(/combined-view/);
  await gaia.click();
  const status=page.locator('#gaia-stream-status');
  await expect(page.locator('.app-shell')).toHaveClass(/gaia-stream-view/);
  await expect(status).toHaveText(/^[1-9][\d,]* sources currently loaded/);
  await expect(page.locator('.coordinates')).toContainText('J2017.5');
  console.log('DR4 overview:',await status.innerText());
  const bounds=await page.locator('#universe').boundingBox();
  await page.mouse.move(bounds.x+bounds.width*.56,bounds.y+bounds.height*.55);
  for(let i=0;i<20;i++) await page.mouse.wheel(0,-900);
  await expect(status).toContainText('Regional tiles through G = 8');
  await page.locator('[data-action="gaia-field"]').click();
  const download=page.locator('#modal a.focus-button');
  await expect(download).toBeVisible();
  const query=new URL(await download.getAttribute('href')).searchParams.get('QUERY');
  const circle=query.match(/CIRCLE\('ICRS',([\d.]+),([-\d.]+),([\d.]+)\)/);
  assert.ok(circle && Number(circle[3])<=2);
  const id='9007199254740993';
  const csv=fieldColumns.join(',')+'\n'+[id,'Gaia DR4 '+id,2017.5,circle[1],circle[2],13,.9,1,.1,1,0,0,,false,0].join(',');
  await page.locator('#gaia-field-file').setInputFiles({name:'field.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
  await expect(status).toContainText('Archive CSV rows: 1');
  await expect(status).toHaveText(/^[1-9][\d,]* sources currently loaded/);
  assert.ok(tiles.some(([url,code])=>url.endsWith('overview.json')&&code===200));
  assert.ok(tiles.some(([url,code])=>url.includes('/tile-')&&code===200));
  await page.locator('.catalogue-view-switch [data-action="atlas-view"]').click();
  await expect(page.locator('.app-shell')).toHaveClass(/combined-view/);
  assert.deepEqual(errors,[]);
  console.log('DR4 regional tiles, bounded archive link, field import and return to combined map passed.');
} finally { await browser.close(); }
