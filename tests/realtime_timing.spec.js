const { test, expect } = require('@playwright/test');

test('round clocks and reveals stay aligned with latency, clock skew, and duplicate delivery', async ({ browser }) => {
  const host = await browser.newPage();
  const peer = await browser.newPage();
  const sent = [];
  const pending = new Set();
  const latencyMs = 95;
  const clockSkewMs = 1700;

  async function connect(page, other, isHost) {
    await page.route('https://unpkg.com/mqtt@5.3.5/dist/mqtt.min.js', route => route.fulfill({ body: '' }));
    await page.exposeFunction('sendTestPacket', (packet, qos) => {
      sent.push({ type: packet.type, qos });
      for (const delay of [latencyMs, latencyMs + 55]) {
        const timer = setTimeout(() => {
          pending.delete(timer);
          if (!other.isClosed()) void other.evaluate(message => MultiplayerEngine.handleIncomingEvent(message), packet).catch(() => {});
        }, delay);
        pending.add(timer);
      }
    });
    await page.goto('/');
    await page.evaluate(({ isHost, clockSkewMs }) => {
      const playerId = isHost ? 'test_host' : 'test_peer';
      GS.players = [
        { id: 'test_host', name: 'Host', isHost: true, avatar: 'aman', score: 0 },
        { id: 'test_peer', name: 'Peer', isHost: false, avatar: 'amish', score: 0 }
      ];
      Object.assign(MultiplayerEngine, {
        roomCode: 'TIMING',
        roomId: 'room_TIMING',
        playerId,
        playerName: isHost ? 'Host' : 'Peer',
        isHost,
        hasJoinedAck: true,
        hostSettings: { timer: 3 },
        mqttClient: {
          connected: true,
          publish: (_topic, data, options) => void window.sendTestPacket(JSON.parse(data), options.qos)
        }
      });
      if (!isHost) {
        const now = Date.now;
        Date.now = () => now() + clockSkewMs;
      }
      const wallTime = () => performance.timeOrigin + performance.now();
      window.timing = { started: 0, revealed: 0, starts: 0 };
      const originalStart = TC.startWithDuration;
      TC.startWithDuration = function (...args) {
        if (!window.timing.started) window.timing.started = wallTime();
        return originalStart.apply(this, args);
      };
      const originalRemoteStart = MultiplayerEngine.handleRemoteRoundStart;
      MultiplayerEngine.handleRemoteRoundStart = function (...args) {
        window.timing.starts++;
        return originalRemoteStart.apply(this, args);
      };
      const overlay = document.getElementById('answerOverlay');
      new MutationObserver(() => {
        if (overlay.classList.contains('visible') && !window.timing.revealed) window.timing.revealed = wallTime();
      }).observe(overlay, { attributes: true, attributeFilter: ['class'] });
      UI.showScreen('gameScreen');
    }, { isHost, clockSkewMs });
  }

  try {
    await Promise.all([connect(host, peer, true), connect(peer, host, false)]);
    await peer.evaluate(() => MultiplayerEngine.sendEvent('CLIENT_HEARTBEAT'));
    await peer.waitForFunction(() => MultiplayerEngine._clockSync !== null);
    const offset = await peer.evaluate(() => MultiplayerEngine._clockSync.offset);
    expect(Math.abs(offset + clockSkewMs)).toBeLessThan(65);

    await host.evaluate(() => {
      const section = GS.sections[1];
      MultiplayerEngine.currentPlaylist = [{ ...section.frames[0], sectionName: section.name, sectionId: section.id }];
      MultiplayerEngine.startRound(0);
    });
    await Promise.all([host, peer].map(page => page.waitForFunction(() => window.timing.started > 0)));
    await host.evaluate(() => MultiplayerEngine.hostTogglePause());
    await peer.waitForFunction(() => MultiplayerEngine.isPaused);
    const pauseTimes = await Promise.all([host, peer].map(page => page.evaluate(() => TC.pausedMs)));
    expect(pauseTimes[0]).toBeGreaterThan(0);
    expect(pauseTimes[0]).toBe(pauseTimes[1]);
    await host.evaluate(() => MultiplayerEngine.hostTogglePause());
    await peer.waitForFunction(() => !MultiplayerEngine.isPaused && TC.deadline > Date.now());
    const deadlines = await Promise.all([host, peer].map(page => page.evaluate(() => TC.deadline)));
    expect(Math.abs(deadlines[1] - clockSkewMs - deadlines[0])).toBeLessThan(65);

    await peer.evaluate(() => MultiplayerEngine.submitGuessDirect('ANDHADHUN 2018'));
    await peer.waitForFunction(() => MultiplayerEngine.currentRoundWinners.some(w => w.playerId === 'test_peer'));
    await Promise.all([host, peer].map(page => page.waitForFunction(() => window.timing.revealed > 0)));
    const [hostTiming, peerTiming] = await Promise.all([host, peer].map(page => page.evaluate(() => window.timing)));
    expect(peerTiming.starts).toBe(1);
    expect(Math.abs(peerTiming.started - hostTiming.started)).toBeLessThan(80);
    expect(Math.abs(peerTiming.revealed - hostTiming.revealed)).toBeLessThan(80);
    expect(await peer.locator('#ansTitle').textContent()).toBe('Andhadhun');
    expect(await peer.evaluate(() => GS.players.find(p => p.id === 'test_peer').score)).toBe(10);
    expect(sent).toEqual(expect.arrayContaining([
      { type: 'HOST_CLOCK_SYNC', qos: 0 },
      { type: 'ROUND_START', qos: 1 },
      { type: 'SUBMIT_GUESS', qos: 1 },
      { type: 'ROUND_FINISH_BROADCAST', qos: 1 }
    ]));
  } finally {
    for (const timer of pending) clearTimeout(timer);
    await Promise.all([host.close(), peer.close()]);
  }
});
