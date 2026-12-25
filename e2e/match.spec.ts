import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { ballLabel, ballSymbol } from '../apps/web/utils/ball.js';
import { describeBall, type BallEvent, type MatchDetailResponse } from '@krikbuzz/shared';
import { connectTestDatabase, resetDatabase } from '../apps/api/tests/helpers/test-database.js';
import { seedDemoMatch } from '../apps/api/src/modules/matches/demo-match.js';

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

/** Signs up through the form, starting from a panel that asks for it. */
async function joinFromMatch(page: Page, name: string) {
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(`${name.toLowerCase()}@example.com`);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create an account' }).click();
  // Back where they started.
  await expect(page).toHaveURL('/match/demo');
  await expect(live(page)).toBeVisible();
}

const openSection = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).filter({ visible: true }).click();

test('a fan predicts the next over, and the points arrive live', async ({ page }) => {
  await page.goto('/match/demo');
  await openSection(page, 'Predict');
  await joinFromMatch(page, 'Asha');
  await openSection(page, 'Predict');
  await expect(page.getByText('Closes with the next ball')).toBeVisible();
  await page.getByRole('button', { name: '6 to 10' }).click();
  await expect(page.getByText('Your prediction is in')).toBeVisible();
  await expect(page.getByRole('button', { name: '0 to 5' })).toBeDisabled();

  let last = (await bowl(page))[0]!;
  await expect(page.getByRole('heading', { name: 'How many runs in over 2?' })).toBeVisible();
  let runs = last.totalRuns;
  while (!(last.isLegal && last.ball === 6)) {
    last = (await bowl(page))[0]!;
    runs += last.totalRuns;
  }
  const points = runs >= 6 && runs <= 10 ? 10 : 3;
  await expect(page.getByText(`You said 6 to 10, it was ${runs}`)).toBeVisible();
  await expect(page.getByText(`${points} points`, { exact: true })).toBeVisible();
  await openSection(page, 'Leaders');
  await expect(page.getByRole('row', { name: /Asha \(you\)/ })).toContainText(String(points));
});

test('two fans chat live, and abuse is not posted', async ({ page, browser }) => {
  const other = await (await browser.newContext()).newPage();
  await other.goto('/match/demo');
  await expect(live(other)).toBeVisible();
  await openSection(other, 'Chat');
  await expect(other.getByText('Log in to join the chat.')).toBeVisible();

  await page.goto('/match/demo');
  await openSection(page, 'Chat');
  await joinFromMatch(page, 'Bela');
  await openSection(page, 'Chat');
  const box = page.getByLabel('Your message');
  await box.fill('What a start <script>alert(1)</script>');
  await box.press('Enter');
  for (const viewer of [page, other]) {
    await expect(viewer.getByRole('log')).toContainText('What a start <script>alert(1)</script>');
  }
  await expect(page.getByRole('log').getByRole('listitem')).toHaveCount(1);
  await expect(box).toHaveValue('');

  await box.fill('kill yourself');
  await box.press('Enter');
  await expect(page.getByText('it may be abusive')).toBeVisible();
  // Kept, so that it can be edited.
  await expect(box).toHaveValue('kill yourself');
  await expect(other.getByRole('log').getByRole('listitem')).toHaveCount(1);
  await other.context().close();
});

test('Ask the Match answers by text and by voice, and admits what it cannot know', async ({
  page,
}) => {
  // Stands in for the browser's speech recognition, which needs a microphone.
  await page.addInitScript(() => {
    class FakeRecognition {
      onresult?: (event: unknown) => void;
      onend?: () => void;
      start() {
        setTimeout(() => {
          this.onresult?.({ results: [[{ transcript: 'How many wickets have fallen?' }]] });
          this.onend?.();
        }, 50);
      }
      abort() {}
    }
    const spoken: string[] = [];
    Object.assign(window, { SpeechRecognition: FakeRecognition, spoken });
    window.speechSynthesis.speak = (speech) => void spoken.push(speech.text);
  });
  await bowl(page, 30);
  const { score } = (await (
    await page.request.get(`${API}/matches/demo`)
  ).json()) as MatchDetailResponse;

  await page.goto('/match/demo');
  await openSection(page, 'Ask');
  await page.getByRole('button', { name: 'What is the run rate?' }).click();
  await expect(page.getByText(`The run rate is ${score.innings.runRate.toFixed(2)}`)).toBeVisible();

  await page.getByRole('button', { name: 'Ask by voice' }).click();
  const answer = page.getByText(/have lost \d+ wickets? in this innings\./);
  await expect(answer).toContainText(`lost ${score.innings.wickets} wicket`);
  const spoken = await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);
  expect(spoken).toEqual([await answer.textContent()]);

  await page.getByLabel('Your question').fill('Who will win tomorrow?');
  await page.getByLabel('Your question').press('Enter');
  await expect(page.getByText("I don't have enough match data")).toBeVisible();
});

test('highlights appear when an innings ends', async ({ page }) => {
  await page.goto('/match/demo');
  await expect(live(page)).toBeVisible();
  let last: BallEvent[] = [];
  while (last.at(-1)?.innings !== 2) last = await bowl(page, 30);
  const highlights = page.getByRole('region', { name: 'Highlights of innings 1' });
  await expect(highlights.getByRole('listitem')).toHaveCount(3);
  await expect(highlights).toContainText('was the highest scorer');
});

test('the scorecard opens without a connection and catches up afterwards', async ({
  page,
  context,
}) => {
  await bowl(page, 10);
  await page.goto('/match/demo');
  await expect(live(page)).toBeVisible();
  const shown = await page.getByTestId('score').textContent();
  // The service worker is ready once the files of this page are stored.
  await expect
    .poll(() => page.evaluate(async () => (await (await caches.open('krikbuzz-v1')).keys()).length))
    .toBeGreaterThan(8);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('score')).toHaveText(shown!);
  await expect(page.getByRole('status').first()).toContainText('You are offline');

  await bowl(page, 5);
  await context.setOffline(false);
  await expect(live(page)).toBeVisible({ timeout: 20_000 });
  await expectScoreToMatchApi(page);
  await expect.poll(() => shownSeqs(page)).toEqual(descending(15, 1));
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
  await page.goto('/match/demo');
  for (const section of ['Predict', 'Leaders', 'Chat', 'Ask']) {
    await openSection(page, section);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), section).toBe(320);
  }
});

test('a wicket alert shows a notification that leads to the match', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await page.goto('/match/demo');
  await expect(live(page)).toBeVisible();
  // "Ready" can come a moment before the worker is fully active.
  await expect
    .poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state))
    .toBe('activated');
  // What the server sends, handed straight to the worker instead of through a push service.
  const shown = await context.serviceWorkers()[0]!.evaluate(async () => {
    const scope = globalThis as unknown as {
      PushEvent: new (type: string, init: { data: string }) => ExtendableEvent;
      registration: ServiceWorkerRegistration;
    };
    type ExtendableEvent = Event & { waitUntil: (work: Promise<unknown>) => void };
    const data = JSON.stringify({
      title: 'Wicket! Asha is out',
      body: 'BLR 40/2',
      matchId: 'demo',
    });
    const event = new scope.PushEvent('push', { data });
    // Chrome forgets a notification if it is asked for the list while still showing it.
    const work: Promise<unknown>[] = [];
    event.waitUntil = (promise) => void work.push(promise);
    globalThis.dispatchEvent(event);
    await Promise.all(work);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const all = await scope.registration.getNotifications();
    return all.map(({ title, body, data: extra }) => ({ title, body, data: extra as unknown }));
  });
  expect(shown).toEqual([
    { title: 'Wicket! Asha is out', body: 'BLR 40/2', data: { url: '/match/demo' } },
  ]);
});

test('has no accessibility faults that a scan can find', async ({ page }) => {
  await bowl(page, 30);
  const scan = async (name: string) => {
    // Half-finished fades would be measured as low contrast.
    await page.waitForTimeout(600);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`),
      name,
    ).toEqual([]);
  };
  for (const path of ['/', '/login', '/signup', '/profile']) {
    await page.goto(path);
    await scan(path);
  }
  await page.goto('/match/demo');
  await expect(live(page)).toBeVisible();
  for (const section of ['Predict', 'Leaders', 'Chat', 'Ask']) {
    await openSection(page, section);
    await scan(section);
  }
});

test('the match centre works with the keyboard alone', async ({ page }) => {
  await bowl(page, 6);
  await page.goto('/match/demo');
  await expect(live(page)).toBeVisible();
  const focusOn = async (name: string) => {
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press('Tab');
      const label = await page.evaluate(
        () =>
          document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent,
      );
      if (label?.trim() === name) return;
    }
    throw new Error(`Could not reach "${name}" with the Tab key`);
  };
  await focusOn('Ask');
  await page.keyboard.press('Enter');
  await focusOn('What is the run rate?');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/^The run rate is/)).toBeVisible();
});
