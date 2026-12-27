// The phone a new install brings in (server/js/usage-ask/phone-step.js), played by a second page. It opens
// the address and the code the PC shows, on the local network, so the door, the code and the cookie are the
// real ones: while it runs the copy answers the network, and Windows may ask about it.

export const PHONE_ENDS = ['keep', 'hide', 'later'];
const DEVICE = {
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'en-US',
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
};
const STEP_MS = 20000;

/**
 * Goes through the step on `page` as a person: the key, the code, the phone, and what stays on this PC.
 * With `later` it leaves at the code, and no phone comes.
 * @param {{ page: any, shot: (name: string, on?: any) => Promise<any>, open: (options: any, base: string) => Promise<any>, end: string }} step
 *   `open` makes a guarded page that may only write to `base` (journey.mjs)
 * @returns {Promise<any>} the phone's page, or null when nobody came in
 */
export async function bringPhone({ page, shot, open, end }) {
  await page.waitForSelector('.uaf .ua-go', { timeout: STEP_MS });
  await shot('3-phone-door');
  await page.click('.uaf .ua-go');
  await page.waitForSelector('.uaf-qr .ra-qr-grid', { timeout: STEP_MS });
  await shot('3b-phone-code');
  if (end === 'later') { await page.click('.uaf .uak-later'); return null; }
  const at = await page.$eval('.uaf-typed code', (n) => n.textContent);
  const code = await page.$eval('.uaf-typed b', (n) => n.textContent.replace(/[^0-9A-Z]/g, ''));
  const phone = await open(DEVICE, new URL(at).origin);
  await phone.goto(`${at}#${code}`, { waitUntil: 'domcontentloaded' });
  await phone.waitForSelector('#go', { timeout: STEP_MS });
  await shot('3c-on-the-phone', phone);
  await phone.tap('#go');
  await page.waitForSelector('.uaf-question', { timeout: STEP_MS });
  await shot('3d-phone-connected');
  await page.click(end === 'hide' ? '.uaf .uak-later' : '.uaf .ua-go');
  return phone;
}

/** What is wrong with the door and the devices once the first run is over. */
export function phoneProblems(door, end) {
  if (!door) return ['the paired-device door was not read'];
  const out = [];
  const came = end !== 'later';
  if (door.enabled !== came) out.push(came ? 'the door is shut on the phone that came in' : 'nobody came in, and the door stayed open');
  if (door.devices !== (came ? 1 : 0)) out.push(`${door.devices} paired devices, ${came ? 1 : 0} expected`);
  if (door.pairing) out.push('a pairing code is still good after the first run');
  return out;
}
