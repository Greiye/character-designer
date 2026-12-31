/**
 * One screenshot of a page: node scripts/shot.mjs <folder or url> <out.png> [selector to click ...]
 * A folder needs no server. WAIT=3000 (ms before the picture), SIZE=1280x720, CHROME=<browser to use>.
 *
 *   npm i --no-save --ignore-scripts playwright && npx playwright install chromium
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const [from, out, ...clicks] = process.argv.slice(2);
const wait = Number(process.env.WAIT ?? 3000);
const [width, height] = (process.env.SIZE ?? '1280x720').split('x').map(Number);
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'],
});
const page = await browser.newPage({ viewport: { width, height } });
page.on('pageerror', (error) => console.error(`page error: ${error.message}`));
// Drawing stops for the picture, or a busy 3D page never settles on a software GPU.
await page.addInitScript(() => {
  const next = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (draw) => next((time) => window.__still || draw(time));
});
// Cloud sessions can block the CDNs. The npm registry has the same files.
await page.route(/^https:\/\/(cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com)\//, async (route) => {
  const live = await route.fetch({ timeout: 10000 }).catch(() => null);
  if (live?.ok()) return route.fulfill({ response: live });
  const asked = route.request().url().replace(/cdnjs\.cloudflare\.com\/ajax\/libs\/three\.js\/r(\d+)/, 'unpkg.com/three@0.$1.0/build');
  const [, name, file] = asked.match(/(?:\/npm|unpkg\.com)\/((?:@[^/]+\/)?[^/@]+@[^/]+)\/([^?#]+)/) ?? [];
  if (!name) return route.abort();
  const dir = join(tmpdir(), 'shot-npm', name);
  if (!existsSync(join(dir, 'package'))) {
    mkdirSync(dir, { recursive: true });
    const tgz = execFileSync('npm', ['pack', name, '--silent', '--pack-destination', dir], { encoding: 'utf8' }).trim();
    execFileSync('tar', ['xzf', join(dir, tgz), '-C', dir]);
  }
  return route.fulfill({ path: join(dir, 'package', file), headers: { 'access-control-allow-origin': '*' } });
});
let url = from;
if (!/^https?:/.test(from)) {
  const root = resolve(from) + sep;
  url = 'https://page.test/';
  await page.route(`${url}**`, (route) => {
    let path = resolve(root, `.${decodeURIComponent(new URL(route.request().url()).pathname)}`);
    const found = (p) => statSync(p, { throwIfNoEntry: false });
    if (found(path)?.isDirectory()) path = resolve(path, 'index.html');
    return found(path) && path.startsWith(root) ? route.fulfill({ path }) : route.fulfill({ status: 404 });
  });
}
await page.goto(url);
await page.waitForTimeout(wait);
for (const selector of clicks) {
  await page.click(selector);
  await page.waitForTimeout(1000);
}
await page.evaluate(() => { window.__still = true; });
await page.waitForTimeout(300);
await page.screenshot({ path: out });
await browser.close();
