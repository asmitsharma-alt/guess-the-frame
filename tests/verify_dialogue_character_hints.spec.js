import { test, expect } from '@playwright/test';

test.describe('Section 2: Guess the Plot & Hint System', () => {
  test('Section 2 contains the 10 exact new plots', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    const plots = await page.evaluate(() => {
      const s2 = GS.sections.find(s => s.id === 2);
      return s2 ? s2.frames : [];
    });

    expect(plots.map(({ answer, year }) => [answer, year])).toEqual([
      ['ANDHADHUN', '2018'],
      ['SHUTTER ISLAND', '2010'],
      ['ZINDAGI NA MILEGI DOBARA', '2011'],
      ['WHIPLASH', '2014'],
      ['HERA PHERI', '2000'],
      ['ARRIVAL', '2016'],
      ['A WEDNESDAY!', '2008'],
      ['OLDBOY', '2003'],
      ['TAARE ZAMEEN PAR', '2007'],
      ['CATCH ME IF YOU CAN', '2002']
    ]);
    const cluePhrases = [
      'blind for musical inspiration', 'storm-battered psychiatric facility', 'bachelor road trip across Spain',
      'tyrannical studio band conductor', 'misdialed ransom call', 'circular written language',
      'four dangerous militants', 'windowless hotel-style room', 'undiagnosed dyslexia', 'cashing millions in forged checks'
    ];
    plots.forEach((round, index) => {
      expect(round.type).toBe('plot');
      expect(round.plot).toContain(cluePhrases[index]);
    });
  });

  test('Requesting hint on a plot round generates masked hint and deducts 4 points', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    const result = await page.evaluate(() => {
      const s2 = GS.sections.find(s => s.id === 2);
      const testPlotFrame = s2.frames[9];

      GS.players = [{ id: 'p1', name: 'Tester', score: 10, avatar: 'aman' }];
      MultiplayerEngine.playerId = 'p1';
      MultiplayerEngine.playerName = 'Tester';
      MultiplayerEngine.currentPlaylist = [{ ...testPlotFrame, sectionName: 'Guess the Plot', sectionId: 2 }];
      MultiplayerEngine.currentPlayIndex = 0;
      MultiplayerEngine.currentMaskedHint = null;
      MultiplayerEngine.hasUsedHintThisRound = false;

      // Trigger hint
      MultiplayerEngine.requestHint();

      return {
        scoreAfter: GS.players[0].score,
        maskedHint: MultiplayerEngine.currentMaskedHint
      };
    });

    // Verify points deducted
    expect(result.scoreAfter).toBe(6);
    expect(result.maskedHint).toBeTruthy();
    expect(result.maskedHint).toContain('-');
  });
});
