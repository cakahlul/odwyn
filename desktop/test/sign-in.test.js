import {expect, test} from 'bun:test';
import {chromium} from 'playwright';

test('password can be clicked and a rejected sign-in can be retried', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      window.__TAURI__ = {core: {invoke: async (_, input) => {
        if (input.username !== 'owner' || input.password !== 'fixture-password') {
          throw new Error('Username or password was rejected.');
        }
        return 'https://odwyn.example/';
      }}};
    });
    await page.route('https://launcher.example/*', route => {
      const filename = new URL(route.request().url()).pathname.slice(1) || 'index.html';
      return route.fulfill({path: new URL('../ui/' + filename, import.meta.url).pathname});
    });
    await page.goto('https://launcher.example/');
    await page.getByLabel('Server URL').fill('https://odwyn.example');
    await page.getByLabel('Username').fill('owner');
    const password = page.getByLabel('Password', {exact: true});
    await password.click();
    await page.keyboard.type('wrong');
    await page.getByRole('button', {name: 'Sign in', exact: true}).click();
    await page.getByRole('alert').getByText('Username or password was rejected.').waitFor();
    expect(await password.inputValue()).toBe('');
    await password.fill('fixture-password');
    await password.press('Enter');
    await page.getByRole('status').getByText('Connected to Odwyn.').waitFor();
    const stored = await page.evaluate(() => ({...localStorage}));
    expect(stored).toEqual({'odwyn-server': 'https://odwyn.example/'});
  } finally {
    await browser.close();
  }
}, 15000);
