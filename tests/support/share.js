// Opening a share link as somebody else.
import { freshPage, seed } from './fixtures.js';

/** Opens `link` as another person, with no places yet, and returns the page with the share panel open. */
export async function receiveLink(browser, link) {
  const page = await freshPage(browser);
  await seed(page, null);
  await page.goto(link);
  await page.locator('#si-add').waitFor();
  return page;
}

/** Makes the app copy share links to the clipboard instead of opening the system share sheet. */
export async function copyLinksInstead(page) {
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));
}
