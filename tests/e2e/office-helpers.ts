import { expect, type Page } from "@playwright/test";

export async function option(page: Page, name: string) {
  await page.getByRole("button", {name:"Options",exact:true}).click();
  await page.getByRole("dialog", {name:"Options",exact:true}).getByRole("button", {name,exact:true}).click();
}

export async function editMessage(page: Page) {
  await page.getByRole("button", {name:/^(Edit|Review) message/}).click();
  return page.getByRole("dialog", {name:"Edit message",exact:true});
}

export async function readMessages(page: Page) {
  const picker = page.getByRole("combobox",{name:"Choose message"});
  await expect(picker).toBeVisible({timeout:90_000});
  const total = await picker.locator("option").count(), texts: string[] = [];
  for (let i=0;i<total;i++) {
    await picker.selectOption(String(i));
    texts.push(await page.locator(".office-line").innerText());
  }
  await picker.selectOption("0");
  return texts;
}
