const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'block' });

test('the lobby plays the full intro and countdown in sync for the host and guest', async ({ context }) => {
  test.setTimeout(75000);
  const host = await context.newPage();
  const guest = await context.newPage();
  await guest.setViewportSize({ width: 390, height: 844 });
  await guest.addInitScript(() => {
    const actualNow = Date.now;
    Date.now = () => actualNow() + 10000;
  });

  await Promise.all([host, guest].map(page => page.goto('/', { waitUntil: 'domcontentloaded' })));
  await expect(host.getByRole('img', { name: 'Guess The Frame VI' })).toBeVisible();
  await expect(host.locator('.h-logo-img')).toHaveJSProperty('naturalWidth', 800);

  const guestAssets = await guest.evaluate(() => {
    const frame = GS.sections[0].frames[0];
    frame.content += '?guest-readiness';
    MatchIntro.url += '?guest-readiness';
    return {
      frame: new URL(frame.content, location.href).href,
      video: new URL(MatchIntro.url, location.href).href
    };
  });
  let allowGuestVideo;
  const guestVideoGate = new Promise(resolve => { allowGuestVideo = resolve; });
  await guest.route(guestAssets.video, async route => {
    await guestVideoGate;
    await route.continue();
  });
  let failGuestFrame = true;
  await guest.route(guestAssets.frame, route =>
    failGuestFrame ? route.fulfill({ status: 503 }) : route.continue()
  );

  await Promise.all([host, guest].map((page, index) => page.evaluate(isHost => {
    const engine = MultiplayerEngine;
    engine.roomCode = 'INTRO';
    engine.roomId = 'room_INTRO';
    engine.playerId = isHost ? 'intro_host' : 'intro_guest';
    engine.isHost = isHost;
    engine.hasJoinedAck = true;
    GS.players = [
      { id: 'intro_host', name: 'Host', isHost: true, loaded: false, score: 0 },
      { id: 'intro_guest', name: 'Guest', isHost: false, loaded: false, score: 0 }
    ];
    engine.broadcastChannel = new BroadcastChannel('test_match_intro');
    engine.broadcastChannel.onmessage = event => engine.handleIncomingEvent(event.data);
    UI.showScreen('playerLobbyScreen');
    engine.renderLobbyUI();
    const video = document.getElementById('matchIntroVideo');
    window.introEnded = false;
    video.addEventListener('ended', () => { window.introEnded = true; });
  }, index === 0)));

  await guest.evaluate(() => MultiplayerEngine.startClientHeartbeat());
  await guest.waitForFunction(() => Math.abs((MultiplayerEngine._clockSync?.offset || 0) + 10000) < 250);
  const startButton = host.locator('#lobbyStartBtn');
  await expect(host.locator('#lobbyStartBtnText')).toContainText('1/2 READY', { timeout: 15000 });
  await expect(startButton).toBeDisabled();
  expect(await host.evaluate(() => {
    PlayerLobby.start();
    return Boolean(MultiplayerEngine.isMatchActive);
  })).toBe(false);

  allowGuestVideo();
  await expect(host.getByText('↻ RETRYING ASSETS…')).toBeVisible();
  await expect(startButton).toBeDisabled();
  failGuestFrame = false;
  await expect(startButton).toBeEnabled({ timeout: 12000 });
  await expect(host.locator('#lobbyPlayerList').getByText('✅ READY', { exact: true })).toHaveCount(2);

  await Promise.all([host, guest].map(page => page.waitForFunction(() => {
    const video = document.getElementById('matchIntroVideo');
    return video.src.startsWith('blob:') && video.readyState >= 3 &&
      Math.abs(video.duration - 23.933333) < 0.02;
  })));
  await startButton.click();
  await Promise.all([host, guest].map(page => expect(page.locator('#matchIntroScreen')).toBeVisible()));
  await expect(guest.locator('#matchIntroVideo')).toHaveCSS('object-fit', 'cover');
  await expect(guest.locator('#matchIntroVideo')).toHaveCSS('width', '390px');
  await expect(guest.locator('#matchIntroVideo')).toHaveCSS('height', '844px');
  await expect(guest.locator('#matchIntroScreen > :visible')).toHaveCount(1);
  await expect(guest.locator('#matchIntroCountdown')).toBeHidden();
  expect(await guest.evaluate(() => Array.from(document.body.children)
    .filter(element => element.getClientRects().length)
    .map(element => element.id))).toEqual(['matchIntroScreen']);
  await expect(guest.locator('#gameScreen')).toBeHidden();
  await guest.setViewportSize({ width: 1280, height: 720 });

  await Promise.all([host, guest].map(page => page.waitForFunction(() =>
    document.getElementById('matchIntroVideo').currentTime > 0.5
  )));
  const playback = await Promise.all([host, guest].map(page => page.locator('#matchIntroVideo').evaluate(video => video.currentTime)));
  expect(Math.abs(playback[0] - playback[1])).toBeLessThan(0.35);
  await host.locator('#matchIntroVideo').click();
  await expect.poll(() => host.evaluate(() => document.fullscreenElement?.id)).toBe('matchIntroScreen');

  await Promise.all([host, guest].map(async page => {
    const countdown = page.locator('#matchIntroCountdown');
    await expect(countdown).toBeVisible({ timeout: 27000 });
    await expect(countdown).toHaveText('3');
    expect(await page.evaluate(() => window.introEnded)).toBe(true);
    await expect(countdown).toHaveText('2');
    await expect(countdown).toHaveText('1');
    await expect(page.locator('#gameScreen')).toBeHidden();
  }));
  await Promise.all([host, guest].map(page => expect(page.locator('#gameScreen')).toBeVisible()));
  await expect.poll(() => host.evaluate(() => document.fullscreenElement)).toBeNull();
  await Promise.all([host, guest].map(page => expect(page.locator('#matchIntroScreen')).toBeHidden()));
});
