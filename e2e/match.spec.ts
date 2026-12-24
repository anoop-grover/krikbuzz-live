import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { ballLabel, ballSymbol } from '../apps/web/utils/ball.js';
import { describeBall, type BallEvent, type MatchDetailResponse } from '@krikbuzz/shared';
import { connectTestDatabase, resetDatabase } from '../apps/api/tests/helpers/test-database.js';
import { seedDemoMatch } from '../prisma/demo-match.js';

const API = 'http://localhost:4100/api';
const PASSWORD = 'correct horse battery';
const prisma = connectTestDatabase();
let adminToken: string;

test.beforeEach(async ({ request }) => {
  await resetDatabase(prisma);
  await seedDemoMatch(prisma);
  const response = await request.post(`${API}/auth/signup`, {
    data: { email: 'admin@example.com', password: PASSWORD, name: 'Admin' },
  });
  adminToken = ((await response.json()) as { token: string }).token;
  await prisma.user.updateMany({ data: { roleName: 'ADMIN' } });
});
test.afterAll(() => prisma.$disconnect());

async function bowl(page: Page, balls = 1): Promise<BallEvent[]> {
  const response = await page.request.post(`${API}/matches/demo/simulate`, {
    data: { balls },
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { balls: BallEvent[] }).balls;
}

const live = (page: Page) => page.getByRole('status').getByText('Live', { exact: true });

/** The page must agree with what the API says at this moment. */
async function expectScoreToMatchApi(page: Page) {
  const response = await page.request.get(`${API}/matches/demo`);
  const { score } = (await response.json()) as MatchDetailResponse;
  await expect(page.getByTestId('score')).toHaveText(
    `${score.innings.runs}/${score.innings.wickets}`,
  );
  await expect(page.getByTestId('overs')).toHaveText(score.innings.overs);
  await expect(page.getByTestId('run-rate')).toHaveText(score.innings.runRate.toFixed(2));
}

const shownSeqs = (page: Page) =>
  page
    .getByTestId('commentary')
    .locator('[data-seq]')
    .evaluateAll((items) => items.map((item) => Number(item.getAttribute('data-seq'))));

const descending = (from: number, to: number) =>
  Array.from({ length: from - to + 1 }, (_, i) => from - i);

test('a new ball updates the score, over and commentary without a reload', async ({ page }) => {
  await page.goto('/match/demo');
  await expect(live(page)).toBeVisible();
  await expect(page.getByText('No balls yet')).toBeVisible();

  for (let i = 0; i < 8; i += 1) {
    const [ball] = await bowl(page);
    const newest = page.getByTestId('commentary').locator('[data-seq]').first();
    await expect(newest).toContainText(describeBall(ball!));
    await expect(newest).toContainText(ballLabel(ball!));
    await expect(newest).toContainText(ballSymbol(ball!));
    await expectScoreToMatchApi(page);
  }
  expect(await shownSeqs(page)).toEqual(descending(8, 1));
});

test('balls missed while disconnected appear in order after reconnecting', async ({ page }) => {
  let connection: WebSocketRoute | undefined;
  let blocked = false;
  await page.routeWebSocket(/\/ws\?/, (ws) => {
    if (blocked) return void ws.close();
    ws.connectToServer();
    connection = ws;
  });

  await page.goto('/match/demo');
  await expect(live(page)).toBeVisible();
  await bowl(page, 3);
  await expect.poll(() => shownSeqs(page)).toEqual([3, 2, 1]);

  blocked = true;
  await connection!.close();
  await expect(page.getByRole('status')).toContainText('Reconnecting');
  await bowl(page, 7);
  expect(await shownSeqs(page)).toEqual([3, 2, 1]);

  blocked = false;
  await expect(live(page)).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => shownSeqs(page)).toEqual(descending(10, 1));
  await expectScoreToMatchApi(page);
});

test('earlier balls load on request, with no gap', async ({ page }) => {
  await bowl(page, 30);
  await bowl(page, 30);
  await page.goto('/match/demo');
  await expect(live(page)).toBeVisible();
  expect(await shownSeqs(page)).toEqual(descending(60, 25));
  await page.getByRole('button', { name: 'Show earlier balls' }).click();
  await expect.poll(() => shownSeqs(page)).toEqual(descending(60, 1));
  await expect(page.getByRole('button', { name: 'Show earlier balls' })).toBeHidden();
});

test('the home page leads to the live match', async ({ page }) => {
  await bowl(page, 2);
  await page.goto('/');
  await page.getByRole('link', { name: 'Watch live' }).click();
  await expect(page).toHaveURL('/match/demo');
  await expectScoreToMatchApi(page);
});

test('sections that open later say so', async ({ page }) => {
  await page.goto('/match/demo');
  await page.getByRole('button', { name: 'Leaders' }).filter({ visible: true }).click();
  await expect(page.getByText('No points scored yet')).toBeVisible();
  for (const [tab, title] of [
    ['Predict', 'Predictions are not open yet'],
    ['Chat', 'Fan chat is not open yet'],
    ['Ask', 'Ask the Match is not open yet'],
  ] as const) {
    await page.getByRole('button', { name: tab, exact: true }).filter({ visible: true }).click();
    await expect(page.getByText(title)).toBeVisible();
  }
});

test('a fan can sign up, see their profile, log out and log back in', async ({ page }) => {
  await page.goto('/signup');
  await page.getByLabel('Name').fill('Asha');
  await page.getByLabel('Email').fill('admin@example.com');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await expect(page.getByText('An account with this email already exists.')).toBeVisible();

  await page.getByLabel('Email').fill('asha@example.com');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByRole('link', { name: 'Asha' }).click();
  await expect(page.getByText('asha@example.com')).toBeVisible();
  await expect(page.getByText('Fan', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Asha' })).toBeVisible();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByText('You are not logged in')).toBeVisible();

  await page.goto('/login');
  await page.getByLabel('Email').fill('asha@example.com');
  await page.getByLabel('Password').fill('wrong password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Email or password is incorrect.')).toBeVisible();
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('link', { name: 'Asha' })).toBeVisible();
});

test('an unknown match offers a way back', async ({ page }) => {
  await page.goto('/match/nope');
  await expect(page.getByText('This match does not exist')).toBeVisible();
  await page.getByRole('link', { name: 'See all matches' }).click();
  await expect(page).toHaveURL('/');
});

test('no page scrolls sideways on a narrow phone', async ({ page }) => {
  await bowl(page, 30);
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/', '/match/demo', '/login', '/signup', '/profile']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(320);
  }
});
