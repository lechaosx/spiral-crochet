import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { done, goOn, startCrocheting, startWith, test, toDo } from './helpers.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

/** Serves the built app as one version after another, kept by the browser as GitHub Pages has it. */
async function publish() {
  const state = { version: 'one', isBroken: false };
  const read = async (path: string): Promise<string | Buffer> => {
    const file = await readFile(join('dist', path));
    if (path === 'index.html') {
      return `${file}`.replace('<head>', `<head><meta name="version" content="${state.version}">`);
    }
    if (path === 'service-worker.js') {
      return `${file}`.replace("const VERSION = '", `$&${state.version}`);
    }
    return file;
  };
  const server = createServer(async ({ url = '' }, response) => {
    const path = new URL(url, 'http://localhost').pathname.replace('/app/', '') || 'index.html';
    try {
      if (state.isBroken && path.startsWith('assets/')) throw new Error('not there');
      const body = await read(path);
      const type = TYPES[extname(path)] ?? 'text/plain';
      response.writeHead(200, { 'content-type': type, 'cache-control': 'max-age=600' }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    state,
    address: `http://localhost:${port}/app/`,
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}

const versionOf = (page: Page) => page.locator('meta[name="version"]').getAttribute('content');

/** The versions that are kept, in any order. */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const names = await caches.keys();
    const full = await Promise.all(
      names.map(async (name) => (await (await caches.open(name)).keys()).length > 0 && name),
    );
    return full.flatMap((name) =>
      name ? [name.replace(/^spiral-crochet (\D+?)[\da-f]{12}$/, '$1')] : [],
    );
  });

/** Waits while one version takes over from another, when Chromium can lose what a page asks for. */
const takenOver = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(async () => {
        const { installing, waiting, active } = await navigator.serviceWorker.ready;
        return !installing && !waiting && active?.state === 'activated';
      }),
    )
    .toBe(true);

/** Looks for a new version, as a page does that comes into view again. */
const lookAgain = async (page: Page) => {
  await takenOver(page);
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
};

test.describe('a new version', () => {
  test.use({ serviceWorkers: 'allow' });

  test('arrives, and leaves alone what is crocheted and the pages that are open', async ({
    page,
    context,
  }) => {
    const site = await publish();
    await startWith(page, 'Ball', site.address);
    await startCrocheting(page);
    for (let i = 0; i < 3; i++) await done(page).click();
    const place = await toDo(page);
    await expect.poll(() => kept(page)).toEqual(['one']);

    for (const [version, all] of [
      ['two', ['one', 'two']],
      ['three', ['one', 'three', 'two']],
    ] as const) {
      site.state.version = version;
      await lookAgain(page);
      await expect.poll(async () => (await kept(page)).sort()).toEqual(all);
    }
    expect(await versionOf(page)).toBe('one');
    expect(await toDo(page)).toBe(place);

    await page.getByRole('link', { name: 'All objects' }).click();
    await expect.poll(() => versionOf(page)).toBe('three');
    await goOn(page).click();
    await expect(done(page)).toBeVisible();
    expect(await toDo(page)).toBe(place);

    // Once no page is open that began with another version, only the present one is kept.
    await page.close();
    const next = await context.newPage();
    await next.goto(site.address);
    await expect.poll(() => kept(next)).toEqual(['three']);
    site.close();
  });

  test('that fails to load and is taken back leaves the app working without a network', async ({
    page,
    context,
  }) => {
    const site = await publish();
    await startWith(page, 'Ball', site.address);
    await expect.poll(() => kept(page)).toEqual(['one']);
    site.state.version = 'two';
    await lookAgain(page);
    await expect.poll(async () => (await kept(page)).sort()).toEqual(['one', 'two']);
    Object.assign(site.state, { version: 'three', isBroken: true });
    await lookAgain(page);
    // It began to load, and could not go on.
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBe(3);
    await expect
      .poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).installing))
      .toBeNull();
    Object.assign(site.state, { version: 'one', isBroken: false });
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
    });
    await takenOver(page);
    await expect
      .poll(async () => {
        await page.reload();
        return versionOf(page);
      })
      .toBe('one');
    await page.close();
    const next = await context.newPage();
    await next.goto(site.address);
    await expect(goOn(next)).toBeVisible();
    site.close();
    await next.reload();
    await expect(goOn(next)).toBeVisible();
  });
});
