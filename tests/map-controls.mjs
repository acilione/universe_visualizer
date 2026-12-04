export async function chooseScale(page, index) {
  const picker = page.locator('.scale-picker');
  if (!await picker.evaluate(element => element.open)) await picker.locator('summary').click();
  await picker.locator(`[data-scale="${index}"]`).click();
}

export async function openInspector(page) {
  const inspector = page.locator('.selection-inspector');
  if (!await inspector.evaluate(element => element.open)) await inspector.locator('summary').click();
}
