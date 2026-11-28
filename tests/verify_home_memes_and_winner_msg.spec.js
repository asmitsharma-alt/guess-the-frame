import { test, expect } from '@playwright/test';

test.describe('Winner Screen & Home Screen Meme Removal & Winner Message Verification', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
  });

  test('Home screen has NO memes or meme pills', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const homeLeftMeme = page.locator('#homeMemeLeftPopup');
    const homeRightMeme = page.locator('#homeMemeRightPopup');
    const homeLeftPill = page.locator('#homeMemeLeftPill');
    const homeRightPill = page.locator('#homeMemeRightPill');

    expect(await homeLeftMeme.count()).toBe(0);
    expect(await homeRightMeme.count()).toBe(0);
    expect(await homeLeftPill.count()).toBe(0);
    expect(await homeRightPill.count()).toBe(0);
  });

  test('Winner screen has no legacy meme popups or pills', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.evaluate(() => {
      UI.showScreen('winnerScreen');
      if (typeof WinnerScreen !== 'undefined') {
        if (WinnerScreen.openMeme) WinnerScreen.openMeme('all');
      }
    });

    const memeLeft = page.locator('#cwMemeLeftPopup');
    const memeRight = page.locator('#cwMemeRightPopup');
    const memePillLeft = page.locator('#cwMemeLeftPill');
    const memePillRight = page.locator('#cwMemeRightPill');

    expect(await memeLeft.count()).toBe(0);
    expect(await memeRight.count()).toBe(0);
    expect(await memePillLeft.count()).toBe(0);
    expect(await memePillRight.count()).toBe(0);
  });

  test('Vish Exposed sits outside the victory card and auto-plays after two seconds', async ({ page }) => {
    for (const viewport of [
      { width: 1280, height: 720 }, { width: 1440, height: 900 },
      { width: 920, height: 680 }, { width: 390, height: 844 }
    ]) {
      await page.setViewportSize(viewport);
      if (viewport.width < 900) await page.goto('/?bypass_restrict=1');
      await page.evaluate(() => {
        window.vishPlaybackStarted = null;
        const video = document.getElementById('winnerVishVideo');
        video.addEventListener('playing', () => {
          window.vishPlaybackStarted = performance.now() - window.winnerOpenedAt;
        }, { once: true });
        window.winnerOpenedAt = performance.now();
        WinnerScreen.show(GS.players);
      });
      await expect(page.locator('.cw-info-text')).toHaveText(
        'Umeed hai ki aap sabko game khelne mein maza aaya hoga. Milte hain agle hafte!'
      );
      await expect(page.getByRole('region', { name: 'Vish Exposed' })).toBeVisible();
      const clip = page.locator('#winnerVishVideo');
      const videoCard = page.locator('.cw-vish-card');
      const victoryCard = page.locator('.comic-winner-card');
      await expect(victoryCard.locator('video')).toHaveCount(0);
      await expect(clip).toBeVisible();
      if (viewport.width >= 900) {
        await expect.poll(async () => (await clip.boundingBox()).width).toBeCloseTo(432, 0);
      }
      const box = await clip.boundingBox();
      const side = await videoCard.boundingBox();
      const victory = await victoryCard.boundingBox();
      expect(
        side.x + side.width <= victory.x ||
        side.y + side.height <= victory.y ||
        side.y >= victory.y + victory.height
      ).toBe(true);
      if (viewport.width >= 1200) {
        expect(side.x + side.width).toBeLessThanOrEqual(victory.x);
      }
      if (viewport.width <= 1359 || viewport.height <= 890) {
        await expect(page.locator('#cwQrPillTriggerRight')).toBeVisible();
      } else {
        const rightQr = await page.locator('#cwQrPopupRight').boundingBox();
        expect(victory.x + victory.width).toBeLessThanOrEqual(rightQr.x);
      }
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
      await expect.poll(() => page.evaluate(() => window.vishPlaybackStarted)).toBeGreaterThanOrEqual(1990);
      await expect.poll(() => clip.evaluate(video => video.currentTime)).toBeGreaterThan(0);
      await page.evaluate(() => UI.showScreen('homeScreen'));
      await expect.poll(() => clip.evaluate(video => video.paused)).toBe(true);
    }
  });

  test('Vish Exposed falls back to muted autoplay when sound is blocked', async ({ page }) => {
    await page.evaluate(() => {
      const video = document.getElementById('winnerVishVideo');
      const play = video.play.bind(video);
      video.play = () => video.muted
        ? play()
        : Promise.reject(new DOMException('Autoplay with sound blocked', 'NotAllowedError'));
      UI.showScreen('winnerScreen');
    });
    const clip = page.locator('#winnerVishVideo');
    await expect.poll(() => clip.evaluate(video => video.currentTime)).toBeGreaterThan(0);
    expect(await clip.evaluate(video => video.muted)).toBe(true);
  });

  test('Leaving the winner page cancels pending autoplay', async ({ page }) => {
    await page.evaluate(() => {
      UI.showScreen('winnerScreen');
      UI.showScreen('homeScreen');
    });
    expect(await page.evaluate(() => UI._vishPlaybackTimer)).toBeNull();
    expect(await page.locator('#winnerVishVideo').evaluate(video => video.paused)).toBe(true);
  });

  test('All three modes have the updated lineup and award points for aliases', async ({ page }) => {
    const result = await page.evaluate(() => {
      const sections = GS.sections;
      const playlist = MultiplayerEngine.generateAuthoritativePlaylist();
      const probes = [
        { section: sections[0], answer: 'THEY CALL HIM OG', guess: 'OG' },
        { section: sections[1], answer: 'TAARE ZAMEEN PAR', guess: 'TZP' },
        { section: sections[2], answer: 'EIZA GONZALEZ', guess: 'Eiza Gonzalez' }
      ];
      const scores = probes.map(({ section, answer, guess }) => {
        const frame = section.frames.find(item => item.answer === answer);

        GS.players = [{ id: 'p1', name: 'Tester', score: 0, avatar: 'aman' }];
        MultiplayerEngine.isHost = true;
        MultiplayerEngine.isMatchActive = true;
        MultiplayerEngine.isRoundFinished = false;
        MultiplayerEngine.playerId = 'p1';
        MultiplayerEngine.playerName = 'Tester';
        MultiplayerEngine.currentPlaylist = [{ ...frame, sectionName: section.name, sectionId: section.id }];
        MultiplayerEngine.currentPlayIndex = 0;
        MultiplayerEngine.currentRoundWinners = [];
        MultiplayerEngine._roundGuessedCorrectIds = new Set();
        MultiplayerEngine.validateAndProcessGuess({
          playerId: 'p1', playerName: 'Tester', playerAvatar: 'aman', guess, roundIndex: 0
        });
        return GS.players[0].score;
      });

      return {
        frameCount: sections[0].frames.length,
        plotCount: sections[1].frames.length,
        eyeCount: sections[2].frames.length,
        everyAliasMatches: sections.every(section => section.frames.every(frame => !frame.aliases || frame.aliases.every(alias =>
          FuzzyMatcher.isMatch(alias, frame.answer) || frame.aliases.some(item => FuzzyMatcher.isMatch(alias, item))
        ))),
        playlistSize: playlist.length,
        scores
      };
    });

    expect(result.frameCount).toBe(20);
    expect(result.plotCount).toBe(10);
    expect(result.eyeCount).toBe(10);
    expect(result.everyAliasMatches).toBe(true);
    expect(result.playlistSize).toBe(40);
    expect(result.scores).toEqual([10, 10, 10]);
  });

  test('Winner screen displays right QR pop-up cleanly on large desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Trigger WinnerScreen directly
    await page.evaluate(() => {
      UI.showScreen('winnerScreen');
      WinnerScreen.openQrPopup('all');
    });

    await page.waitForTimeout(400);

    const qrLeft = page.locator('#cwQrPopup');
    const qrRight = page.locator('#cwQrPopupRight');
    const stage = page.locator('.cw-center-stage-grid');

    // Left QR removed per user request
    expect(await qrLeft.count()).toBe(0);
    await expect(qrRight).toBeVisible();

    const boxQrRight = await qrRight.boundingBox();
    const boxStage = await stage.boundingBox();

    expect(boxQrRight).not.toBeNull();
    expect(boxStage).not.toBeNull();

    // Horizontal separation: Right QR is to the right of the center stage
    expect(boxQrRight.x).toBeGreaterThan(boxStage.x + boxStage.width);
  });
});
