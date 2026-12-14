async page => {
  const ctx = page.context();
  const consoleErrors = [];
  page.on("console", m => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("pageerror", e => consoleErrors.push(e.message));

  await ctx.route("https://script.google.com/**", async route => {
    const req = route.request();
    const url = new URL(req.url());
    const targetUrl = "http://127.0.0.1:4199" + url.search;
    const res = await fetch(targetUrl, {
      method: req.method(),
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: req.method() === "POST" ? (req.postData() || "{}") : undefined
    });
    const txt = await res.text();
    await route.fulfill({
      status: 200,
      contentType: "application/json; charset=utf-8",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: txt
    });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });

  await page.click("#tab-signup");
  await page.fill("#signup-name", "Sam Reader");
  await page.fill("#signup-email", "sam@example.com");
  await page.fill("#signup-password", "secret123");
  await page.fill("#signup-pin", "1234");
  await page.click("#signup-submit-btn");

  await page.waitForSelector("#app-screen:not(.hidden)");

  const cats = ["Work", "Personal", "Engineering", "Design", "Ideas", "Finance", "Travel", "Health"];
  for (const cat of cats) {
    await page.click("#header-new-note-btn");
    await page.waitForSelector("#composer-form:not(.hidden)");
    await page.fill("#note-title", cat + " Note");
    await page.fill("#note-category", cat);
    await page.fill("#note-content", "Testing category chip scroll for " + cat);
    await page.click("#composer-save-btn");
  }

  await page.waitForSelector("#category-filters:not(.hidden)");
  await page.waitForFunction(() => {
    const el = document.getElementById("category-filters");
    return el && el.scrollWidth > el.clientWidth;
  });

  const box = await page.locator("#category-filters").boundingBox();
  const initialScroll = await page.evaluate(() => {
    const el = document.getElementById("category-filters");
    return {
      scrollLeft: el.scrollLeft,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      docOverflow: document.documentElement.scrollWidth > window.innerWidth
    };
  });

  // 1. Vertical mouse wheel DOWN -> scrolls #category-filters RIGHT
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 160);
  await page.waitForTimeout(80);
  const afterWheelDown = await page.evaluate(() => document.getElementById("category-filters").scrollLeft);
  if (afterWheelDown <= 0) {
    throw new Error("Expected vertical mouse wheel down to scroll #category-filters right, got scrollLeft=" + afterWheelDown);
  }

  await page.screenshot({ path: ".playwright-cli/cat-filters-scrolled.png" });

  // 2. Vertical mouse wheel UP -> scrolls #category-filters LEFT
  await page.mouse.wheel(0, -160);
  await page.waitForTimeout(80);
  const afterWheelUp = await page.evaluate(() => document.getElementById("category-filters").scrollLeft);
  if (afterWheelUp >= afterWheelDown) {
    throw new Error("Expected vertical mouse wheel up to scroll #category-filters left, got " + afterWheelUp + " vs " + afterWheelDown);
  }

  // 3. Mouse drag left/right on #category-filters without changing active category
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx + 60, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 80, cy, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(60);
  const afterDrag = await page.evaluate(() => document.getElementById("category-filters").scrollLeft);
  if (afterDrag <= 0) {
    throw new Error("Expected mouse drag to scroll #category-filters horizontally, got " + afterDrag);
  }

  return {
    initialScroll,
    afterWheelDown,
    afterWheelUp,
    afterDrag,
    consoleErrors
  };
}
