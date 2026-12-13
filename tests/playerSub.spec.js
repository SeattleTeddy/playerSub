const { test, expect } = require('@playwright/test');

const kickoff = Date.parse('2026-01-01T12:00:00Z');

test.beforeEach(async ({ page }) => {
    // Keep the tests offline and advance game time without sleeping.
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.clock.install({ time: kickoff - 60000 });
    await page.goto('/');
    await page.clock.pauseAt(kickoff);
});

test.afterEach(async ({ page }) => {
    expect(await page.pageErrors()).toEqual([]);
});

function player(page, name) {
    return page.locator('.player:not(.header)').filter({ hasText: name });
}

async function add(page, name) {
    await page.locator('#playerNameInput').fill(name);
    await page.locator('#addPlayerBtn').click();
}

async function edit(page, name, replacement) {
    page.once('dialog', dialog => replacement === null ? dialog.dismiss() : dialog.accept(replacement));
    await player(page, name).locator('.name').click();
}

test('deleting a player and adding another keeps their controls independent', async ({ page }) => {
    await edit(page, 'Jasper', '');
    await add(page, 'Robin');
    await player(page, 'Robin').locator('.small-button').click();
    await expect(player(page, 'Robin')).toHaveClass(/playing/);
    await expect(player(page, 'Connor')).toHaveClass(/bench/);
    await edit(page, 'Robin', 'River');
    await page.reload();
    await expect(player(page, 'River')).toHaveClass(/playing/);
    await expect(player(page, 'Connor')).toHaveClass(/bench/);
    await expect(page.locator('#benchCount')).toHaveText('10 on bench');
});

test('names are literal text when added, edited and reloaded', async ({ page }) => {
    await add(page, 'A <b>team</b>');
    await expect(player(page, 'A <b>team</b>')).toHaveCount(1);
    await edit(page, 'A <b>team</b>', '  B <i>team</i>  ');
    await edit(page, 'B <i>team</i>', null);
    await page.reload();
    await expect(player(page, 'B <i>team</i>')).toHaveCount(1);
});

test('tracks successive shifts, sorts by time played and counts late arrivals', async ({ page }) => {
    const theo = player(page, 'Theo');
    const clock = page.locator('#startStopBtn');
    await theo.locator('.small-button').click();
    await clock.click();
    await page.clock.fastForward(65000);
    await expect(page.locator('.player:not(.header)').last()).toContainText('Theo');
    await expect(page.locator('#playingCount')).toHaveText('1 playing');
    await theo.locator('.small-button').click();
    await add(page, 'Robin');
    await page.clock.fastForward(14000);
    await theo.locator('.small-button').click();
    await page.clock.fastForward(6000);
    await clock.click();
    await page.clock.fastForward(90000);
    await expect(page.locator('#elapsedTime')).toHaveText('1:25');
    await expect(theo.locator('.timer')).toHaveText('0:06');
    await expect(theo.locator('.total-timer > div')).toHaveText(['1:11', '0:14']);
    await expect(player(page, 'Robin').locator('.timer')).toHaveText('0:20');
});

test('a first-second pause excludes the break and preserves partial seconds', async ({ page }) => {
    const clock = page.locator('#startStopBtn');
    await clock.click();
    await page.clock.runFor(600);
    await clock.click();
    await page.clock.fastForward(30000);
    await clock.click();
    await page.clock.runFor(400);
    await expect(page.locator('#elapsedTime')).toHaveText('0:01');
    await page.clock.runFor(600);
    await expect(page.locator('#elapsedTime')).toHaveText('0:01');
});

test('a substitution uses the game clock even if the display tick was delayed', async ({ page }) => {
    await page.locator('#startStopBtn').click();
    await page.clock.setSystemTime(kickoff + 7000);
    const theo = player(page, 'Theo');
    await theo.locator('.small-button').click();
    await expect(theo.locator('.total-timer > div')).toHaveText(['0:00', '0:07']);
    await expect(page.locator('#elapsedTime')).toHaveText('0:07');
});

test('reload immediately restores running and paused clocks', async ({ page }) => {
    const clock = page.locator('#startStopBtn');
    await clock.click();
    await page.clock.fastForward(11000);
    await page.reload();
    await expect(page.locator('#elapsedTime')).toHaveText('0:11');
    await page.clock.fastForward(5000);
    await clock.click();
    await page.reload();
    await page.clock.fastForward(40000);
    await expect(page.locator('#elapsedTime')).toHaveText('0:16');
    await clock.click();
    await page.clock.fastForward(3000);
    await expect(page.locator('#elapsedTime')).toHaveText('0:19');
});

test('deleting saved data leaves other apps on the same origin alone', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('otherApp', 'keep'));
    await add(page, 'Robin');
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#deleteAllDataBtn').click();
    await page.reload();
    await expect(player(page, 'Robin')).toHaveCount(0);
    await expect(page.locator('#benchCount')).toHaveText('11 on bench');
    expect(await page.evaluate(() => localStorage.getItem('otherApp'))).toBe('keep');
});

test('a saved team with duplicate IDs retains both players and their times', async ({ page }) => {
    await page.evaluate(now => {
        localStorage.setItem('players', JSON.stringify([
            { id: 5, name: 'Sam', currentStatus: 'playing', lastSubbedInTime: 4, totalTimeOut: 4 },
            { id: 5, name: 'Jo', currentStatus: 'bench', lastSubbedOutTime: 8, totalTimeIn: 8 }
        ]));
        localStorage.setItem('startTime', now - 12000);
        localStorage.setItem('isRunning', 'true');
        localStorage.setItem('pauseTime', 'null');
    }, kickoff);
    await page.reload();
    await expect(player(page, 'Sam').locator('.total-timer > div')).toHaveText(['0:08', '0:04']);
    await expect(player(page, 'Jo').locator('.total-timer > div')).toHaveText(['0:08', '0:04']);
    await player(page, 'Jo').locator('.small-button').click();
    await page.clock.fastForward(3000);
    await page.reload();
    await expect(page.locator('#playingCount')).toHaveText('2 playing');
    await expect(player(page, 'Jo').locator('.timer')).toHaveText('0:03');
    await expect(player(page, 'Sam').locator('.timer')).toHaveText('0:11');
    const ids = await page.evaluate(() => JSON.parse(localStorage.getItem('players')).map(p => p.id));
    expect(new Set(ids).size).toBe(2);
});

test('a confirmed clock reset keeps the roster and cancels all running timers', async ({ page }) => {
    await edit(page, 'Theo', 'Ari');
    await player(page, 'Ari').locator('.small-button').click();
    await page.locator('#startStopBtn').click();
    await page.clock.fastForward(34000);
    page.once('dialog', dialog => dialog.dismiss());
    await page.locator('#resetGameBtn').click();
    await page.clock.fastForward(2000);
    await expect(page.locator('#elapsedTime')).toHaveText('0:36');
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#resetGameBtn').click();
    await page.clock.fastForward(3000);
    await expect(page.locator('#elapsedTime')).toHaveText('0:00');
    await page.reload();
    await expect(player(page, 'Ari').locator('.total-timer > div')).toHaveText(['0:00', '0:00']);
    await expect(page.locator('#playingCount')).toHaveText('0 playing');
    await expect(page.locator('#benchCount')).toHaveText('11 on bench');
});

test('switching teams stops the game and replaces the whole roster', async ({ page }) => {
    await page.locator('#startStopBtn').click();
    await page.clock.fastForward(9000);
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#resetSoundersBtn').click();
    await page.clock.fastForward(9000);
    await expect(page.locator('#elapsedTime')).toHaveText('0:00');
    await expect(player(page, 'João Paulo')).toHaveCount(1);
    await expect(player(page, 'Theo')).toHaveCount(0);
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#resetSampleTeamBtn').click();
    await page.reload();
    await expect(player(page, 'Theo')).toHaveCount(1);
    await expect(player(page, 'João Paulo')).toHaveCount(0);
});

test('an empty roster stays empty and accepts a name via Enter', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('players', '[]'));
    await page.reload();
    await expect(page.locator('#benchCount')).toHaveText('0 on bench');
    const input = page.locator('#playerNameInput');
    await input.fill('  Jamie  ');
    await input.press('Enter');
    await expect(page.getByRole('button', { name: 'Sub in Jamie', exact: true })).toBeVisible();
    await edit(page, 'Jamie', '  ');
    await page.reload();
    await expect(page.locator('#benchCount')).toHaveText('0 on bench');
});

test('malformed saved data falls back to a usable roster', async ({ page }) => {
    await page.evaluate(() => {
        localStorage.setItem('players', 'malformed');
        localStorage.setItem('savedPlayers', 'also malformed');
    });
    await page.reload();
    await expect(page.getByRole('alert')).toContainText('Could not load');
    await expect(page.locator('#benchCount')).toHaveText('11 on bench');
    await add(page, 'Robin');
    await page.reload();
    await expect(page.locator('#benchCount')).toHaveText('12 on bench');
    await expect(page.getByRole('alert')).toBeEmpty();
});

test('blocked storage warns the coach and allows in-memory play', async ({ page }) => {
    await page.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', {
            get() { throw new DOMException('Storage disabled', 'SecurityError'); }
        });
    });
    await page.reload();
    await page.locator('#startStopBtn').click();
    await player(page, 'Theo').locator('.small-button').click();
    await page.clock.fastForward(62000);
    await expect(page.getByRole('alert')).toContainText('Could not save');
    await expect(player(page, 'Theo').locator('.timer')).toHaveText('1:02');
});

test('clock ticks preserve keyboard focus while the roster reorders', async ({ page }) => {
    await page.getByRole('button', { name: 'Sub in Theo' }).click();
    await page.getByRole('button', { name: 'Start game' }).click();
    const control = page.getByRole('button', { name: 'Sub in Jasper' });
    await control.focus();
    await page.clock.runFor(2000);
    await expect(control).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#playingCount')).toHaveText('2 playing');
});

test('at 320px the controls, headers and timers fit an hour-long match', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.locator('#startStopBtn').click();
    await page.clock.fastForward(3600000);
    await expect(page.locator('#elapsedTime')).toHaveText('60:00');
    const clipped = await page.locator('html, .controls-container, .player > *, .total-timer > div')
        .evaluateAll(nodes => nodes.filter(node => node.scrollWidth > node.clientWidth + 1)
            .map(node => node.className || node.textContent.slice(0, 20)));
    expect(clipped).toEqual([]);
});
