import { expect, type Page } from "@playwright/test";

/** Check the font that drew glyphs, including inside native modal dialogs. */
export async function expectGameFont(page: Page, ...selectors: string[]) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    for (const selector of selectors) {
      await expect(page.locator(selector).first()).toBeVisible();
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(f => f.postScriptName === "ShipporiMincho-SemiBold" && f.isCustomFont && f.glyphCount > 0), selector).toBe(true);
    }
  } finally {
    await session.detach();
  }
}
