const { test, expect } = require("@playwright/test");

test.use({ serviceWorkers: "block" });

test.describe("Asset & Frame Loading Reliability", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("domcontentloaded");
  });

  test("Movie frames, eye close-ups, and eye reveal stills load from both site bundles", async ({ page, request }) => {
    const media = await page.evaluate(() => GS.sections.flatMap(section =>
      section.frames.flatMap(frame => [frame.content, frame.revealContent].filter(Boolean))
    ));
    expect(new Set(media).size).toBe(40);

    for (const prefix of ["/", "/sites/guess-the-frame/"]) {
      for (const path of media) {
        const response = await request.get(prefix + encodeURI(path));
        expect(response.status(), "Image failed to load: " + path).toBe(200);
        expect(response.headers()["content-type"]).toContain("image/webp");
      }
    }
  });

  test("All 3 Sections (Frames, Plot, Eyes) are active and populated", async ({ page }) => {
    const sections = await page.evaluate(() => GS.sections);
    expect(sections.length).toBe(3);
    expect(sections[0].id).toBe(1);
    expect(sections[0].frames.length).toBe(20);
    expect(sections[1].id).toBe(2);
    expect(sections[1].frames.length).toBe(10);
    expect(sections[2].id).toBe(3);
    expect(sections[2].frames.length).toBe(10);
  });

  test("Tie-breaker frames resolve over HTTP with status 200", async ({ page, request }) => {
    const tieFrames = await page.evaluate(() => {
      return (GS.tieBreaker && GS.tieBreaker.frames) ? GS.tieBreaker.frames.map(f => f.content) : [];
    });

    expect(tieFrames.length).toBeGreaterThan(0);

    for (const framePath of tieFrames.slice(0, 8)) {
      const response = await request.get("/" + encodeURI(framePath));
      expect(response.status(), "Tie breaker frame failed to load: " + framePath).toBe(200);
    }
  });

  test("Avatar WebPs, PNGs and SVGs for core players resolve with status 200", async ({ request }) => {
    const webpAvatars = ["ayank", "ayush", "joel", "praggya", "ruhaan"];
    for (const av of webpAvatars) {
      const response = await request.get("/avvtar/" + av + ".webp");
      expect(response.status(), "WebP avatar failed to load: " + av).toBe(200);
      const ct = response.headers()["content-type"] || "";
      expect(ct.includes("webp") || ct.includes("image")).toBe(true);
    }
    const svgAvatars = ["aman", "amish", "aziz", "vish"];
    for (const av of svgAvatars) {
      const response = await request.get("/avvtar/" + av + ".svg");
      expect(response.status(), "SVG avatar failed to load: " + av).toBe(200);
    }
  });

  test("FrameDisplay handles missing or broken images gracefully without crashing", async ({ page }) => {
    const handledGracefully = await page.evaluate(async () => {
      try {
        UI.showScreen("gameScreen");
        const brokenFrame = {
          type: "image",
          content: "non_existent_folder/broken_frame_9999.webp",
          answer: "BROKEN",
          year: "2099"
        };
        FrameDisplay.showFrame(brokenFrame);
        return true;
      } catch (e) {
        return false;
      }
    });

    expect(handledGracefully).toBe(true);
    await expect(page.locator("#frameLayer use")).toHaveAttribute("href", "#icon-clapperboard");
    await expect(page.locator("#frameStageLoader")).toBeHidden();
  });

  test("Preloaded frames are fully visible on the first paint", async ({ page }) => {
    const paintedFrames = await page.evaluate(async () => {
      UI.showScreen("gameScreen");
      const frames = [GS.sections[0].frames[0], GS.sections.find(s => s.id === 3).frames[0]];
      const images = await Promise.all(frames.map(frame => FrameDisplay.preloadImage(frame.content)));
      const painted = [];
      for (const [index, frame] of frames.entries()) {
        FrameDisplay.reset();
        const placeholder = document.getElementById("framePlaceholder");
        const initialPlaceholderOpacity = getComputedStyle(placeholder).opacity;
        FrameDisplay.showFrame(frame);
        const img = document.querySelector("#imageContainer img");
        await new Promise(requestAnimationFrame);
        painted.push({
          reused: img === images[index],
          width: img?.naturalWidth || 0,
          opacity: img && getComputedStyle(img).opacity,
          initialPlaceholderOpacity,
          placeholderOpacity: getComputedStyle(placeholder).opacity
        });
      }
      return painted;
    });

    for (const frame of paintedFrames) {
      expect(frame.reused).toBe(true);
      expect(frame.width).toBeGreaterThan(0);
      expect(frame.opacity).toBe("1");
      expect(frame.initialPlaceholderOpacity).toBe("1");
      expect(frame.placeholderOpacity).toBe("0");
    }
  });

  test("A cold frame shares its preload and cannot replace a later round", async ({ page }) => {
    const source = await page.evaluate(() =>
      new URL(GS.sections[0].frames[0].content + "?slow-frame", location.href).href
    );
    let releaseFrame;
    const gate = new Promise(resolve => { releaseFrame = resolve; });
    await page.route(source, async route => {
      await gate;
      await route.continue();
    });

    try {
      const shared = await page.evaluate(async source => {
        UI.showScreen("gameScreen");
        const [first, next] = GS.sections[0].frames;
        await FrameDisplay.preloadImage(next.content);
        window.slowFramePreload = FrameDisplay.preloadImage(source);
        FrameDisplay.showFrame({ ...first, content: source });
        return FrameDisplay.preloadImage(source) === window.slowFramePreload;
      }, source);
      expect(shared).toBe(true);
      await expect(page.locator("#frameStageLoader")).toHaveCSS("display", "block");
      await expect(page.locator("#framePlaceholder")).toHaveCSS("opacity", "1");

      const nextSource = await page.evaluate(() => {
        const next = GS.sections[0].frames[1];
        FrameDisplay.showFrame(next);
        return new URL(next.content, location.href).href;
      });
      await expect(page.locator("#frameStageLoader")).toBeHidden();
      releaseFrame();
      await page.evaluate(async () => { await window.slowFramePreload; });
      const visibleFrame = page.locator("#imageContainer img");
      await expect(visibleFrame).toHaveCount(1);
      await expect(visibleFrame).toHaveJSProperty("src", nextSource);
    } finally {
      releaseFrame();
    }
  });
});
