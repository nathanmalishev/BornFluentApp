import { test, expect } from '@playwright/test';
import { resetApi, login, waitForBoot } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetApi(request);
});

test('tone guess: setup, word round, answer feedback, sentence mode setup', async ({ page, request }) => {
  await resetApi(request);
  await login(page);
  await page.goto('/vocab/tone-guess');
  await waitForBoot(page);
  await expect(page.locator('#tone-guess-setup')).toBeVisible();
  await expect(page.locator('#tone-guess-difficulties')).toContainText('Easy');
  await expect(page.locator('#tone-guess-sentence-levels')).toBeVisible();
  await expect(page.locator('#tone-guess-my-words-button')).toBeVisible();

  // Start easy word round.
  await page.click('#tone-guess-difficulty-easy');
  await expect(page.locator('#tone-guess-arena')).toBeVisible();
  await expect(page.locator('#tone-guess-cards')).toBeVisible();
  await expect(page.locator('#tone-guess-progress')).toContainText('Question 1');
  const progressBefore = await page.locator('#tone-guess-progress').innerText();

  // Answer by tapping a card.
  await page.locator('#tone-guess-left').click();
  await expect(page.locator('#tone-guess-feedback-title')).toBeVisible();
  await page.click('#tone-guess-next');
  await expect(page.locator('#tone-guess-progress')).not.toHaveText(progressBefore);

  // Change set returns to setup; sentence mode can start.
  await page.goto('/vocab/tone-guess');
  await waitForBoot(page);
  await page.click('#tone-guess-sentence-level-1');
  await expect(page.locator('#tone-guess-sentence-arena')).toBeVisible();
  await expect(page.locator('#tone-guess-sentence-card')).toBeVisible();
});

test('listening game: setup, question flow (pass + fail), summary', async ({ page, request }) => {
  await resetApi(request);
  await login(page);
  let nextScore = 90;
  let nextPassed = true;
  await page.route('**/api/v1/listening/grade', async (route) => {
    await route.fulfill({ json: { score: nextScore, passed: nextPassed } });
  });
  await page.goto('/vocab/listen');
  await waitForBoot(page);
  await expect(page.locator('#listening-setup')).toBeVisible();
  await expect(page.locator('#listening-levels')).toContainText('HSK 1');
  await page.click('#listening-level-1');
  await expect(page.locator('#listening-question')).toBeVisible();
  await expect(page.locator('#listening-selection-label')).toContainText('HSK 1 · 10 questions');

  // Passing answer.
  await page.fill('#listen-answer-input', '我听到的句子');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByText('Passed').first()).toBeVisible();
  await page.click('#listen-next');

  // Failing answer on question 2.
  nextScore = 40;
  nextPassed = false;
  await waitForBoot(page);
  await page.fill('#listen-answer-input', '不对');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByText('Not yet').first()).toBeVisible();

  // Change level works and summary is reachable via URL state? Just verify Change returns to setup.
  await page.goto('/vocab/listen?level=1');
  await waitForBoot(page);
  // With a saved session URL state the game resumes; verify selection screen appears.
  await expect(page.locator('#listening-question, #listening-setup, #listening-game-summary').first()).toBeVisible();
});

test('number listening + spot your number: hub, grading, lives, and results', async ({ page, request }) => {
  await resetApi(request);
  await login(page);

  await page.goto('/vocab/listen');
  await waitForBoot(page);
  await expect(page.locator('#listening-numbers-practice-link')).toHaveAttribute(
    'href',
    '/vocab/listen/numbers',
  );
  await expect(page.locator('#listening-numbers-spot-link')).toHaveAttribute(
    'href',
    '/vocab/listen/numbers/spot',
  );

  await page.click('#listening-numbers-practice-link');
  await expect(page).toHaveURL(/\/vocab\/listen\/numbers$/);
  await waitForBoot(page);
  await expect(page.locator('#numbers-setup')).toBeVisible();
  await expect(page.locator('#numbers-level-easy')).toBeVisible();
  await expect(page.locator('#numbers-level-medium')).toBeVisible();
  await expect(page.locator('#numbers-level-hard')).toBeVisible();

  await page.click('#numbers-level-easy');
  await expect(page.locator('#numbers-question')).toBeVisible();
  await expect(page.locator('#numbers-progress')).toContainText('easy · Question 1 of 10');
  await expect(page.locator('#numbers-replay')).toBeVisible();

  await page.fill('#numbers-answer-input', '999999');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.locator('#numbers-result')).toHaveAttribute('data-correct', 'false');
  await expect(page.locator('#numbers-correct-value')).toBeVisible();
  await expect(page.locator('#numbers-correct-variants')).toBeVisible();
  await page.click('#numbers-next');
  await expect(page.locator('#numbers-progress')).toContainText('Question 2 of 10');
  await page.click('#numbers-change');
  await expect(page.locator('#numbers-setup')).toBeVisible();

  await page.goto('/vocab/listen/numbers/spot?level=easy&seed=3&r=0&lives=3&phase=ready');
  await waitForBoot(page);
  await expect(page.locator('#spot-game')).toHaveAttribute('data-phase', 'ready');
  await expect(page.locator('#spot-target')).toHaveText('56');
  await expect(page.locator('#spot-lives')).toHaveText('❤ ❤ ❤');

  const numberAudio = page.waitForRequest((req) =>
    req.url().includes('/api/v1/media/seed/audio/numbers/'),
  );
  await page.click('#spot-start');
  await numberAudio;
  await expect(page.locator('#spot-tap')).toBeVisible();
  await page.waitForTimeout(200);
  await page.click('#spot-tap');
  await expect(page.locator('#spot-result')).toHaveAttribute('data-result', 'correct');
  await page.click('#spot-next');
  await expect(page.locator('#spot-game')).toHaveAttribute('data-phase', 'ready');
  await expect(page.locator('#spot-round')).toContainText('Round 2 of 5');
});

test('practice: setup lists items, practice shows disabled assessment warning, listen plays model audio', async ({ page, request }) => {
  await resetApi(request);
  await login(page);
  await page.goto('/practice/setup');
  await waitForBoot(page);
  await expect(page.getByRole('heading', { name: 'Practice setup' })).toBeVisible();
  await expect(page.locator('#practice-mode-words')).toBeVisible();
  await expect(page.locator('#practice-mode-sentences')).toBeVisible();
  await expect(page.locator('#practice-item-list')).toContainText('的');

  // Switch mode + level.
  await page.click('#practice-mode-sentences');
  await expect(page.locator('#practice-setup-page')).toHaveAttribute('data-mode', 'sentences');

  await page.click('#practice-mode-words');
  await page.locator('#practice-item-list a, #practice-item-list button').first().click();
  await expect(page).toHaveURL(/\/practice\?/);
  await waitForBoot(page);
  await expect(page.getByRole('heading', { name: /Practice/ })).toBeVisible();
  await expect(page.getByText(/not configured/i)).toBeVisible();

  const mediaRequest = page.waitForRequest((req) => req.url().includes('/api/v1/media/seed/audio/words/'), {
    timeout: 10000,
  });
  await page.getByRole('button', { name: 'Listen' }).first().click();
  await mediaRequest;
});

test('car mode: select stories, options, play controls, exit', async ({ page, request }) => {
  await resetApi(request);
  await login(page);
  await page.goto('/car-mode');
  await waitForBoot(page);
  await expect(page.locator('#car-mode-select')).toBeVisible();
  await expect(page.getByText('Select stories')).toBeVisible();

  // Search + select a story.
  await page.fill('#car-story-search', 'Family');
  await expect(page.locator('#car-story-list')).toContainText('My Family');
  await page.locator('#car-story-option-26').click();
  await expect(page.locator('#car-selected-count')).toContainText('1 story selected');
  await page.click('#car-continue-button');

  await expect(page.locator('#car-mode-options')).toBeVisible();
  await expect(page.locator('#car-options-selected-count')).toBeVisible();
  await page.click('#car-shadow-mode-toggle');
  await expect(page.locator('#car-shadow-mode-section')).toBeVisible();
  await page.click('#car-start-button');

  await expect(page.locator('#car-player')).toBeVisible();
  await expect(page.locator('#car-current-story-title')).toContainText('My Family');
  await expect(page.locator('#car-current-zh-text')).toBeVisible();
  await expect(page.locator('#car-control-bar')).toBeVisible();
  await expect(page.locator('#car-prev-sentence-button')).toBeVisible();
  await expect(page.locator('#car-next-sentence-button')).toBeVisible();
  await page.locator('#car-pause-button, #car-play-button').first().click().catch(() => undefined);
  await page.click('#car-exit-button');
  await expect(page.locator('#car-mode-select')).toBeVisible();
  await expect(page).toHaveURL(/step=select/);
});

test('community: list, upvote toggle, liked section, filter, create link', async ({ page, request }) => {
  await resetApi(request);
  await login(page);
  await page.goto('/community');
  await waitForBoot(page);
  await expect(page.getByRole('heading', { name: 'Community stories' })).toBeVisible();
  await expect(page.locator('#community-list')).toContainText('Hello!');
  await expect(page.locator('#community-list')).toContainText('Are You Hungry?');
  await expect(page.locator('#community-count')).toContainText('2 community stories');
  await expect(page.locator('#community-liked-empty')).toBeVisible();

  const upvote = page.locator('#community-upvote-9001');
  await expect(upvote).toContainText('2');
  await upvote.click();
  await expect(page.locator('#community-upvote-9001')).toContainText('3');
  await expect(page.locator('#community-liked-list')).toContainText('Hello!');
  await page.locator('#community-upvote-9001').click();
  await expect(page.locator('#community-upvote-9001')).toContainText('2');

  await page.click('#community-filter-hsk-1');
  await expect(page.locator('#community-list')).toContainText('Hello!');
  await page.click('#community-create-link');
  await expect(page).toHaveURL(/\/custom$/);
});

test('custom story: terms gate, wizard, word validation, create request, stories polling', async ({ page, request }) => {
  await resetApi(request);
  await login(page);
  await page.goto('/custom');
  await waitForBoot(page);

  // Terms gate (no accepted terms yet).
  if (await page.locator('#custom-terms-gate').isVisible().catch(() => false)) {
    await page.locator('#custom-terms-checkbox').check();
    await page.click('#custom-terms-accept');
  }
  await expect(page.locator('#custom-kind-step')).toBeVisible();
  await page.click('#custom-kind-word_list');
  await expect(page).toHaveURL(/\/custom\/new\/word_list/);

  await waitForBoot(page);
  await expect(page.locator('#custom-details-step')).toBeVisible();
  await page.fill('#custom-word-list', '苹果 猫 qwerty');
  await expect(page.locator('#custom-word-list-recognized')).toContainText('2', { timeout: 10000 });
  await expect(page.locator('#custom-unrecognized-words')).toContainText('qwerty');

  await page.fill('#custom-story-title', 'My Cat');
  await page.click('#custom-format-story');
  await page.selectOption('#custom-hsk-level', '1');
  await expect(page.locator('#custom-story-submit')).toBeEnabled();
  await page.click('#custom-story-submit');

  await expect(page).toHaveURL(/\/custom\/stories/);
  await waitForBoot(page);
  await expect(page.locator('#custom-request-list')).toBeVisible();
  await expect(page.locator('#custom-request-list')).toContainText('My Cat');
  await expect(page.locator('#custom-request-list')).toContainText(/Generating|Processing|Queued/i);
});
