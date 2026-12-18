import fs from 'node:fs';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort());
});

async function resetBackendState(request) {
  const res = await request.post('http://127.0.0.1:8001/__e2e__/reset');
  expect(res.ok()).toBeTruthy();
}

async function reloadWithHistorySync(page) {
  await Promise.all([
    page.waitForResponse((res) => res.url().includes('/api/v1/history')),
    page.reload({ waitUntil: 'domcontentloaded' }),
  ]);
}

async function openFreshApp(page, request) {
  await resetBackendState(request);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await reloadWithHistorySync(page);
  await expect(page.locator('h1')).toContainText('Browse less. Extract more');
}

async function fillSelectors(page, { itemSelector, fields = [], nextPageSelector = '', maxPages = 1 }) {
  await page.getByTitle('Configure CSS Selectors & Pagination').click();
  if (itemSelector !== undefined) {
    await page.getByLabel('Item CSS selector').fill(itemSelector);
  }
  if (nextPageSelector) {
    await page.getByLabel('Next page CSS selector').fill(nextPageSelector);
  }
  if (maxPages !== 1) {
    await page.getByLabel('Max pages').fill(String(maxPages));
  }
  for (let i = 0; i < fields.length; i++) {
    if (i > 0) {
      await page.getByRole('button', { name: 'Add field' }).click();
    }
    await page.getByLabel(`Field name ${i + 1}`).fill(fields[i].name);
    await page.getByLabel(`Field CSS selector ${i + 1}`).fill(fields[i].selector);
  }
}

test('1. Successful scraping and rendering of extracted items', async ({ page, request }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await openFreshApp(page, request);
  await fillSelectors(page, {
    itemSelector: 'article.product_pod',
    fields: [
      { name: 'title', selector: 'h3 a' },
      { name: 'price', selector: '.price_color' },
    ],
  });

  await page.getByLabel('Target URL').fill('https://fixture.books.test/');
  await page.getByRole('button', { name: 'Fetch' }).click();

  const feed = page.locator('#session-feed');
  await expect(feed.getByText('HTTP 200')).toBeVisible();
  await expect(feed.getByText('2 extracted items')).toBeVisible();
  await expect(feed).toContainText('A Light in the Attic');
  await expect(feed).toContainText('Tipping the Velvet');
  expect(pageErrors).toEqual([]);
});

test('2. Invalid URL validation shows inline error without hitting backend', async ({ page, request }) => {
  await openFreshApp(page, request);

  let backendCalled = false;
  await page.route('**/api/v1/scraper/extract', (route) => {
    backendCalled = true;
    route.continue();
  });

  await page.getByLabel('Target URL').fill('not a valid url');
  await page.getByRole('button', { name: 'Fetch' }).click();

  await expect(page.getByText('URLs cannot contain spaces.')).toBeVisible();
  expect(backendCalled).toBe(false);

  await page.getByLabel('Target URL').fill('invalidhost');
  await page.getByRole('button', { name: 'Fetch' }).click();
  await expect(page.getByText('Enter a valid domain (e.g. https://example.com).')).toBeVisible();
  expect(backendCalled).toBe(false);
});

test('3. Missing or mismatched CSS selectors display inline validation error', async ({ page, request }) => {
  await openFreshApp(page, request);

  await fillSelectors(page, {
    itemSelector: 'article.product_pod',
    fields: [],
  });
  await page.getByLabel('Target URL').fill('https://fixture.books.test/');
  await page.getByRole('button', { name: 'Fetch' }).click();

  await expect(
    page.getByText('Provide both an Item Selector and at least one Custom Field (or leave both empty).')
  ).toBeVisible();

  // Also test partial field row (name without selector)
  await page.getByLabel('Field name 1').fill('title');
  await page.getByRole('button', { name: 'Fetch' }).click();
  await expect(
    page.getByText('Each custom field row needs both a field name and a CSS selector.')
  ).toBeVisible();
});

test('4. Loading state and duplicate-submit prevention', async ({ page, request }) => {
  await openFreshApp(page, request);

  let extractRequests = 0;
  let releaseResponse;
  const responseGate = new Promise((resolve) => {
    releaseResponse = resolve;
  });

  await page.route('**/api/v1/scraper/extract', async (route) => {
    extractRequests += 1;
    await responseGate;
    await route.continue();
  });

  await page.getByLabel('Target URL').fill('https://fixture.books.test/');
  const submitBtn = page.locator('button[type="submit"]');
  await submitBtn.click();

  // Loading spinner visible and submit button disabled while request is in flight
  await expect(page.getByText('Fetching & extracting data...')).toBeVisible();
  await expect(submitBtn).toBeDisabled();

  // Force an attempt to submit the form again via Enter while loading
  await page.getByLabel('Target URL').press('Enter');
  expect(extractRequests).toBe(1);

  releaseResponse();
  await expect(page.locator('#session-feed').getByText('HTTP 200')).toBeVisible();
  expect(extractRequests).toBe(1);
});

test('5. Backend unavailable / network failure displays clean error', async ({ page, request }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await openFreshApp(page, request);
  await page.route('**/api/v1/scraper/extract', (route) => route.abort('failed'));

  await page.getByLabel('Target URL').fill('https://fixture.books.test/');
  await page.getByRole('button', { name: 'Fetch' }).click();

  await expect(page.locator('#session-feed').locator('.bg-red-950\\/30')).toBeVisible();
  await expect(page.locator('h1')).toContainText('Browse less. Extract more');
  expect(pageErrors).toEqual([]);
});

test('6. HTTP 429 rate-limit error display', async ({ page, request }) => {
  await openFreshApp(page, request);

  // Exhaust the real 10/minute SlowAPI bucket
  for (let i = 0; i < 10; i++) {
    const res = await request.post('/api/v1/scraper/extract', {
      data: { url: 'https://fixture.empty.test/' },
    });
    expect(res.status()).toBe(200);
  }

  await page.getByLabel('Target URL').fill('https://fixture.books.test/');
  await page.getByRole('button', { name: 'Fetch' }).click();

  await expect(page.getByText(/Rate limit exceeded: 10 per 1 minute/i)).toBeVisible();
});

test('7. Scraping warnings display', async ({ page, request }) => {
  await openFreshApp(page, request);

  await fillSelectors(page, {
    itemSelector: 'article.product_pod',
    fields: [{ name: 'missing', selector: '.nonexistent' }],
    nextPageSelector: 'li.next a',
    maxPages: 2,
  });

  await page.getByLabel('Target URL').fill('https://fixture.warnings.test/');
  await page.getByRole('button', { name: 'Fetch' }).click();

  const feed = page.locator('#session-feed');
  await expect(feed.getByText('Warnings', { exact: true })).toBeVisible();
  await expect(feed).toContainText("Fields did not match inside any 'article.product_pod' container.");
  await expect(feed).toContainText("Pagination stopped: no element matched 'li.next a'.");
});

test('8. CSV and JSON export downloads', async ({ page, request }) => {
  await openFreshApp(page, request);

  await fillSelectors(page, {
    itemSelector: 'article.product_pod',
    fields: [
      { name: 'title', selector: 'h3 a' },
      { name: 'price', selector: '.price_color' },
    ],
  });

  await page.getByLabel('Target URL').fill('https://fixture.books.test/');
  await page.getByRole('button', { name: 'Fetch' }).click();
  await expect(page.getByText('2 extracted items')).toBeVisible();

  const [csvDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTitle('Export CSV').first().click(),
  ]);
  expect(csvDownload.suggestedFilename()).toBe('fixture.books.test.csv');
  const csvPath = await csvDownload.path();
  const csvContent = fs.readFileSync(csvPath, 'utf-8').replace(/^\uFEFF/, '');
  expect(csvContent).toContain('title,price');
  expect(csvContent).toContain('A Light in the Attic');

  const [jsonDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTitle('Export JSON').first().click(),
  ]);
  expect(jsonDownload.suggestedFilename()).toBe('fixture.books.test.json');
  const jsonPath = await jsonDownload.path();
  const parsedJson = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
  expect(parsedJson).toHaveLength(2);
  expect(parsedJson[0].title).toBe('A Light in the Attic');
});

test('9 & 10. History persistence after reload and item hydration on select', async ({ page, request }) => {
  await openFreshApp(page, request);

  await fillSelectors(page, {
    itemSelector: 'article.product_pod',
    fields: [{ name: 'title', selector: 'h3 a' }],
  });

  await page.getByLabel('Target URL').fill('https://fixture.books.test/');
  await page.getByRole('button', { name: 'Fetch' }).click();
  await expect(page.getByText('2 extracted items')).toBeVisible();

  // Clear localStorage so reload must hydrate strictly from FastAPI SQLite history
  await page.evaluate(() => localStorage.clear());
  await reloadWithHistorySync(page);

  const sidebar = page.locator('aside');
  await expect(sidebar).toContainText('Recent (1)');
  await expect(sidebar).toContainText('fixture.books.test');

  // Before clicking, the card only has the summary placeholder
  await expect(page.locator('#session-feed')).toContainText('click in History to load full JSON');

  // Selecting the history item triggers GET /api/v1/history/{id} and hydrates full scrapeData
  await sidebar.getByText('fixture.books.test').first().click();
  await expect(page.locator('#session-feed').getByText('2 extracted items')).toBeVisible();
  await expect(page.locator('#session-feed')).toContainText('A Light in the Attic');
});

test('11. Clear-history confirmation modal and backend cleanup', async ({ page, request }) => {
  await openFreshApp(page, request);

  await page.getByLabel('Target URL').fill('https://fixture.books.test/');
  await page.getByRole('button', { name: 'Fetch' }).click();
  await expect(page.locator('#session-feed').getByText('HTTP 200')).toBeVisible();

  // Cancel preserves history
  await page.getByTitle('Clear history').click();
  await expect(page.getByRole('dialog')).toContainText('Clear history?');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('aside')).toContainText('1 query saved');

  // Confirm clears both UI and SQLite backend
  await page.getByTitle('Clear history').click();
  await page.getByRole('button', { name: 'Clear History' }).click();
  await expect(page.locator('aside')).toContainText('0 queries saved');
  await expect(page.locator('aside')).toContainText('No queries yet');

  await reloadWithHistorySync(page);
  await expect(page.locator('aside')).toContainText('0 queries saved');
});

test('12. SSRF rejection displays error cleanly without uncaught JS errors', async ({ page, request }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await openFreshApp(page, request);
  await page.getByLabel('Target URL').fill('http://127.0.0.1/');
  await page.getByRole('button', { name: 'Fetch' }).click();

  await expect(
    page.getByText('Access to private or reserved network addresses is blocked.')
  ).toBeVisible();
  await expect(page.locator('h1')).toContainText('Browse less. Extract more');
  expect(pageErrors).toEqual([]);
});

test('13. JS-render toggle and pagination options are submitted accurately', async ({ page, request }) => {
  await openFreshApp(page, request);

  let capturedBody = null;
  await page.route('**/api/v1/scraper/extract', async (route) => {
    capturedBody = route.request().postDataJSON();
    await route.continue();
  });

  await page.getByTitle('Toggle Playwright Headless JS Rendering').click();
  await fillSelectors(page, {
    itemSelector: 'article.product_pod',
    fields: [{ name: 'title', selector: 'h3 a' }],
    nextPageSelector: 'li.next a',
    maxPages: 2,
  });

  await page.getByLabel('Target URL').fill('https://fixture.js.test/');
  await page.getByRole('button', { name: 'Fetch' }).click();

  const feed = page.locator('#session-feed');
  await expect(feed.getByText('JS RENDER')).toBeVisible();
  await expect(feed.getByText('2 PAGES')).toBeVisible();
  await expect(feed).toContainText('Dynamic Item 1');
  await expect(feed).toContainText('Dynamic Item 2');

  expect(capturedBody).toEqual({
    url: 'https://fixture.js.test/',
    item_selector: 'article.product_pod',
    fields: { title: 'h3 a' },
    next_page_selector: 'li.next a',
    max_pages: 2,
    render_js: true,
  });
});

test('14. Empty extraction results render cleanly without crashing', async ({ page, request }) => {
  await openFreshApp(page, request);

  await fillSelectors(page, {
    itemSelector: 'article.product_pod',
    fields: [{ name: 'title', selector: 'h3 a' }],
  });

  await page.getByLabel('Target URL').fill('https://fixture.empty.test/');
  await page.getByRole('button', { name: 'Fetch' }).click();

  const feed = page.locator('#session-feed');
  await expect(feed.getByText('HTTP 200')).toBeVisible();
  await expect(feed).toContainText('Empty Fixture');
  await expect(feed).toContainText('"custom_items": []');
  await expect(feed).toContainText("No containers matched item_selector 'article.product_pod'.");
});

test('15. Export failure handling displays error banner cleanly', async ({ page, request }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await openFreshApp(page, request);
  await fillSelectors(page, {
    itemSelector: 'article.product_pod',
    fields: [
      { name: 'title', selector: 'h3 a' },
      { name: 'price', selector: '.price_color' },
    ],
  });

  await page.getByLabel('Target URL').fill('https://fixture.books.test/');
  await page.getByRole('button', { name: 'Fetch' }).click();
  const feed = page.locator('#session-feed');
  await expect(feed.getByText('2 extracted items')).toBeVisible();

  await page.route('**/api/v1/export/csv', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ detail: 'Simulated export server error' }),
    })
  );

  await page.getByTitle('Export CSV').first().click();

  const errorBanner = feed.locator('.bg-red-950\\/30');
  await expect(errorBanner).toBeVisible();
  await expect(errorBanner).toContainText('Simulated export server error');

  // Page remains functional: scraped output stays intact and JSON export still succeeds
  await expect(feed).toContainText('A Light in the Attic');
  const [jsonDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTitle('Export JSON').first().click(),
  ]);
  expect(jsonDownload.suggestedFilename()).toBe('fixture.books.test.json');
  await expect(errorBanner).toBeHidden();
  expect(pageErrors).toEqual([]);
});

test('16. Mobile collapsed-sidebar toggle opens and closes History sidebar', async ({ page, request }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await openFreshApp(page, request);

  const sidebar = page.getByRole('complementary', { name: 'Prompt history sidebar' });
  const openToggle = page.getByRole('button', { name: 'Open History Sidebar' });
  const closeToggle = page.getByRole('button', { name: 'Collapse History Sidebar' });

  // Starts collapsed on mobile viewport
  await expect(openToggle).toBeVisible();
  await expect(openToggle).toBeEnabled();
  await expect(sidebar).toHaveClass(/-translate-x-full/);

  // Open sidebar via floating toggle
  await openToggle.click();
  await expect(openToggle).toBeHidden();
  await expect(sidebar).toHaveClass(/translate-x-0/);
  await expect(sidebar).toBeInViewport();
  await expect(closeToggle).toBeVisible();
  await expect(closeToggle).toBeEnabled();

  // Close sidebar via header collapse toggle
  await closeToggle.click();
  await expect(sidebar).toHaveClass(/-translate-x-full/);
  await expect(openToggle).toBeVisible();
  await expect(openToggle).toBeEnabled();
  expect(pageErrors).toEqual([]);
});

test('17. Public demo mode disables shared server history gracefully without breaking UI', async ({ page, request }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await resetBackendState(request);
  await page.route('**/api/v1/history**', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({
        detail: 'Shared scrape history is disabled in public demo mode.',
      }),
    })
  );

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await reloadWithHistorySync(page);

  const sidebar = page.getByRole('complementary', { name: 'Prompt history sidebar' });
  await expect(sidebar).toContainText('PUBLIC DEMO • BROWSER ONLY');
  await expect(sidebar).toContainText('Shared server history is disabled in public demo mode.');

  await page.getByLabel('Target URL').fill('https://fixture.books.test/');
  await page.getByRole('button', { name: 'Fetch' }).click();
  await expect(page.locator('#session-feed').getByText('HTTP 200')).toBeVisible();
  await expect(sidebar).toContainText('1 query saved');

  // Local browser history clear still works cleanly
  await page.getByTitle('Clear history').click();
  await page.getByRole('button', { name: 'Clear History' }).click();
  await expect(sidebar).toContainText('0 queries saved');
  expect(pageErrors).toEqual([]);
});

test('18. History sidebar displays readable website titles, clean domains, and safe fallbacks', async ({ page, request }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await resetBackendState(request);
  // Simulate public-demo/offline cache so localStorage entries are rendered as-is
  await page.route('**/api/v1/history**', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({
        detail: 'Shared scrape history is disabled in public demo mode.',
      }),
    })
  );

  const longTitle =
    'An Extremely Long Website Page Title That Must Truncate Cleanly Without Overflowing The Sidebar';
  const seedMessages = [
    {
      id: 'entry-saved-title',
      prompt: 'https://www.books.toscrape.com/catalogue/index.html',
      url: 'https://www.books.toscrape.com/catalogue/index.html',
      title: 'Books to Scrape',
      renderJs: false,
      timestamp: '10:00:00 AM',
      isStreaming: false,
      isError: false,
      scrapeData: {
        url: 'https://www.books.toscrape.com/catalogue/index.html',
        title: 'Books to Scrape',
        status_code: 200,
        headings: { h1: [], h2: [], h3: [] },
        links: [],
        total_links: 0,
        images: [],
        items: [],
        custom_items: [],
        custom_fields: {},
        warnings: [],
      },
      response: '',
    },
    {
      id: 'entry-no-title',
      prompt: 'https://www.example.org/some/nested/path/',
      url: 'https://www.example.org/some/nested/path/',
      title: null,
      renderJs: false,
      timestamp: '10:01:00 AM',
      isStreaming: false,
      isError: false,
      scrapeData: null,
      response: 'Saved scrape without title',
    },
    {
      id: 'entry-legacy-scrapedata',
      prompt: 'https://docs.python.org/3/library/',
      url: 'https://docs.python.org/3/library/',
      renderJs: false,
      timestamp: '10:02:00 AM',
      isStreaming: false,
      isError: false,
      scrapeData: {
        url: 'https://docs.python.org/3/library/',
        title: 'Python 3 Documentation',
        status_code: 200,
        headings: { h1: [], h2: [], h3: [] },
        links: [],
        total_links: 0,
        images: [],
        items: [],
        custom_items: [],
        custom_fields: {},
        warnings: [],
      },
      response: '',
    },
    {
      id: 'entry-long-title',
      prompt: 'https://sub.example.com/long-page',
      url: 'https://sub.example.com/long-page',
      title: longTitle,
      renderJs: false,
      timestamp: '10:03:00 AM',
      isStreaming: false,
      isError: false,
      scrapeData: null,
      response: 'Saved scrape with long title',
    },
  ];

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(
    (entries) => localStorage.setItem('prompt-terminal-history-v1', JSON.stringify(entries)),
    seedMessages
  );
  await reloadWithHistorySync(page);

  const sidebar = page.getByRole('complementary', { name: 'Prompt history sidebar' });
  await expect(sidebar).toContainText('Recent (4)');

  // 1. Saved page title + cleaned www.-stripped domain; full URL preserved in tooltip
  const booksBtn = sidebar.locator('.branched-menu__item', { hasText: 'Books to Scrape' });
  await expect(booksBtn).toContainText('Books to Scrape');
  await expect(booksBtn).toContainText('books.toscrape.com');
  await expect(booksBtn).not.toContainText('www.books.toscrape.com');
  await expect(booksBtn).toHaveAttribute(
    'title',
    'Books to Scrape — https://www.books.toscrape.com/catalogue/index.html'
  );

  // 2. Entry without saved title falls back to clean domain without duplicate subtitle
  const noTitleBtn = sidebar.locator('.branched-menu__item', { hasText: 'example.org' });
  await expect(noTitleBtn.locator('.branched-menu__label')).toHaveText('example.org');
  await expect(noTitleBtn.locator('.branched-menu__subtitle')).toHaveCount(0);

  // 3. Legacy entry without msg.title reads scrapeData.title and preserves subdomain
  const legacyBtn = sidebar.locator('.branched-menu__item', { hasText: 'Python 3 Documentation' });
  await expect(legacyBtn).toContainText('Python 3 Documentation');
  await expect(legacyBtn).toContainText('docs.python.org');

  // 4. Long title truncates without horizontal overflow on the sidebar
  const longBtn = sidebar.locator('.branched-menu__item', { hasText: 'sub.example.com' });
  await expect(longBtn).toContainText('sub.example.com');
  const overflow = await sidebar.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
  expect(overflow).toBe(false);

  // 5. Clicking entry selects it and preserves original full URL in the feed card
  await booksBtn.click();
  await expect(booksBtn).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#msg-entry-saved-title')).toContainText(
    'https://www.books.toscrape.com/catalogue/index.html'
  );

  // 6. Clearing history still works cleanly
  await page.getByTitle('Clear history').click();
  await page.getByRole('button', { name: 'Clear History' }).click();
  await expect(sidebar).toContainText('0 queries saved');
  await expect(sidebar).toContainText('No queries yet');
  expect(pageErrors).toEqual([]);
});

test('19. Rename, pin, unpin, and delete individual conversations via contextual menu', async ({ page, request }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await resetBackendState(request);
  await page.route('**/api/v1/history**', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({
        detail: 'Shared scrape history is disabled in public demo mode.',
      }),
    })
  );

  const seedMessages = [
    {
      id: 'chat-alpha',
      prompt: 'https://www.alpha.example/books',
      url: 'https://www.alpha.example/books',
      title: 'Alpha Books',
      renderJs: false,
      timestamp: '10:00:00 AM',
      isStreaming: false,
      isError: false,
      scrapeData: null,
      response: 'Alpha summary',
    },
    {
      id: 'chat-beta',
      prompt: 'https://beta.example/docs',
      url: 'https://beta.example/docs',
      title: 'Beta Docs',
      renderJs: false,
      timestamp: '09:55:00 AM',
      isStreaming: false,
      isError: false,
      scrapeData: null,
      response: 'Beta summary',
    },
  ];

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(
    (entries) => localStorage.setItem('prompt-terminal-history-v1', JSON.stringify(entries)),
    seedMessages
  );
  await reloadWithHistorySync(page);

  const sidebar = page.getByRole('complementary', { name: 'Prompt history sidebar' });
  await expect(sidebar).toContainText('Recent (2)');
  await expect(sidebar).not.toContainText('Pinned (');

  // Opening menu for Beta does NOT select Beta (Alpha stays active)
  const alphaBtn = sidebar.locator('.branched-menu__item', { hasText: 'Alpha Books' });
  const betaBtn = sidebar.locator('.branched-menu__item', { hasText: 'Beta Docs' });
  await expect(alphaBtn).toHaveAttribute('aria-current', 'true');

  const betaRow = sidebar.locator('.branched-menu__row', { hasText: 'Beta Docs' });
  await betaRow.hover();
  await betaRow.getByRole('button', { name: 'Actions for Beta Docs' }).click();
  const menu = page.getByRole('menu', { name: 'Conversation actions' });
  await expect(menu).toBeVisible();
  await expect(alphaBtn).toHaveAttribute('aria-current', 'true');

  // Escape closes contextual menu cleanly
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();

  // --- RENAME ---
  await betaRow.hover();
  await betaRow.getByRole('button', { name: 'Actions for Beta Docs' }).click();
  await menu.getByRole('menuitem', { name: 'Rename' }).click();

  const renameDialog = page.getByRole('dialog');
  await expect(renameDialog).toContainText('Rename conversation');
  const renameInput = page.getByLabel('Conversation title');
  await expect(renameInput).toHaveValue('Beta Docs');

  // Reject whitespace-only title
  await renameInput.fill('   ');
  await renameDialog.getByRole('button', { name: 'Save' }).click();
  await expect(renameDialog).toContainText('Title cannot be empty.');

  // Trim whitespace and save with Enter
  await renameInput.fill('   API Reference Guide   ');
  await renameInput.press('Enter');
  await expect(renameDialog).toBeHidden();

  const renamedBtn = sidebar.locator('.branched-menu__item', { hasText: 'API Reference Guide' });
  await expect(renamedBtn).toBeVisible();
  await expect(renamedBtn).toContainText('beta.example');
  await expect(renamedBtn).toHaveAttribute(
    'title',
    'API Reference Guide — https://beta.example/docs'
  );

  // Original URL remains unchanged in session output
  await expect(page.locator('#msg-chat-beta')).toContainText('https://beta.example/docs');

  // --- PIN ---
  const renamedRow = sidebar.locator('.branched-menu__row', { hasText: 'API Reference Guide' });
  await renamedRow.hover();
  await renamedRow.getByRole('button', { name: 'Actions for API Reference Guide' }).click();
  await menu.getByRole('menuitem', { name: 'Pin' }).click();

  await expect(sidebar).toContainText('Pinned (1)');
  await expect(sidebar).toContainText('Recent (1)');
  // Ensure entry is not duplicated across Pinned and Recent
  await expect(sidebar.locator('.branched-menu__item', { hasText: 'API Reference Guide' })).toHaveCount(1);

  // Verify rename & pin persist across reload
  await reloadWithHistorySync(page);
  await expect(sidebar).toContainText('Pinned (1)');
  await expect(sidebar).toContainText('Recent (1)');
  await expect(sidebar.locator('.branched-menu__item', { hasText: 'API Reference Guide' })).toHaveCount(1);

  // --- UNPIN ---
  const pinnedBtn = sidebar.locator('.branched-menu__item', { hasText: 'API Reference Guide' });
  const pinnedRow = sidebar.locator('.branched-menu__row', { hasText: 'API Reference Guide' });
  await pinnedRow.hover();
  await pinnedRow.getByRole('button', { name: 'Actions for API Reference Guide' }).click();
  await menu.getByRole('menuitem', { name: 'Unpin' }).click();

  await expect(sidebar).not.toContainText('Pinned (');
  await expect(sidebar).toContainText('Recent (2)');

  // --- DELETE: Cancel keeps conversation ---
  const alphaRow = sidebar.locator('.branched-menu__row', { hasText: 'Alpha Books' });
  await alphaRow.hover();
  await alphaRow.getByRole('button', { name: 'Actions for Alpha Books' }).click();
  await menu.getByRole('menuitem', { name: 'Delete' }).click();

  const deleteDialog = page.getByRole('dialog');
  await expect(deleteDialog).toContainText('Delete conversation?');
  await expect(deleteDialog).toContainText(
    'This will permanently delete this conversation and its saved history. This action cannot be undone.'
  );
  await expect(deleteDialog).toContainText('Alpha Books');
  await deleteDialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(sidebar).toContainText('Recent (2)');

  // --- DELETE: Confirm removes only active conversation (Alpha) ---
  await alphaRow.hover();
  await alphaRow.getByRole('button', { name: 'Actions for Alpha Books' }).click();
  await menu.getByRole('menuitem', { name: 'Delete' }).click();
  await deleteDialog.getByRole('button', { name: 'Delete' }).click();

  await expect(sidebar).toContainText('Recent (1)');
  await expect(sidebar).toContainText('1 query saved');
  await expect(page.locator('#msg-chat-alpha')).toHaveCount(0);
  await expect(page.locator('#msg-chat-beta')).toBeVisible();

  const storedAfterDelete = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('prompt-terminal-history-v1') || '[]')
  );
  expect(storedAfterDelete.map((m) => m.id)).toEqual(['chat-beta']);

  // --- DELETE: Last remaining conversation resets state cleanly ---
  const lastBtn = sidebar.locator('.branched-menu__item', { hasText: 'API Reference Guide' });
  const lastRow = sidebar.locator('.branched-menu__row', { hasText: 'API Reference Guide' });
  await lastRow.hover();
  await lastRow.getByRole('button', { name: 'Actions for API Reference Guide' }).click();
  await menu.getByRole('menuitem', { name: 'Delete' }).click();
  await deleteDialog.getByRole('button', { name: 'Delete' }).click();

  await expect(sidebar).toContainText('0 queries saved');
  await expect(sidebar).toContainText('No queries yet');
  await expect(page.locator('#session-feed')).toBeEmpty();

  const storedAfterLast = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('prompt-terminal-history-v1') || '[]')
  );
  expect(storedAfterLast).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('20. Malformed legacy localStorage entries are handled safely without crashing', async ({ page, request }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await resetBackendState(request);
  await page.route('**/api/v1/history**', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({
        detail: 'Shared scrape history is disabled in public demo mode.',
      }),
    })
  );

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem(
      'prompt-terminal-history-v1',
      JSON.stringify([
        null,
        { broken: true },
        { id: 'legacy-valid', url: 'https://legacy.example/path', prompt: 'https://legacy.example/path', response: 'Old record' },
      ])
    );
  });
  await reloadWithHistorySync(page);

  const sidebar = page.getByRole('complementary', { name: 'Prompt history sidebar' });
  await expect(sidebar).toContainText('1 query saved');
  await expect(sidebar).toContainText('legacy.example');
  expect(pageErrors).toEqual([]);
});
