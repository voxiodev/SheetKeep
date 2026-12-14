async page => {
  const ctx = page.context();
  const consoleErrors = [];
  page.on("console", m => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("pageerror", e => consoleErrors.push(e.message));

  await ctx.route("**/api/**", async route => {
    await route.fulfill({ status: 404, contentType: "text/html", body: "<html><body>404 Static Host</body></html>" });
  });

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

  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });

  await page.click("#tab-signup");
  await page.fill("#signup-name", "Alice Owner");
  await page.fill("#signup-email", "alice@example.com");
  await page.fill("#signup-password", "secret123");
  await page.fill("#signup-pin", "1234");
  await page.click("#signup-submit-btn");

  await page.waitForSelector("#app-screen:not(.hidden)");
  await page.fill("#note-title", "Public Architecture");
  await page.fill("#note-content", "Shared directly via cloud link");
  await page.click("#composer-save-btn");

  await page.waitForSelector('article[data-note-id]:not([data-note-id^="TEMP_"])');
  await page.click('button[aria-label="Share Public Architecture"]');
  await page.waitForSelector("#share-modal:not(.hidden)");

  // Toggle Public link access ON
  await page.click("#share-public-toggle");
  await page.waitForSelector("#share-public-controls:not(.hidden)");
  await page.waitForFunction(() => {
    const inp = document.getElementById("share-link-input");
    const tog = document.getElementById("share-public-toggle");
    return inp && inp.value.includes("?share=") && tog && !tog.disabled;
  });

  const shareUrl = await page.inputValue("#share-link-input");
  const descView = await page.textContent("#share-public-desc");
  const uiText = await page.evaluate(() => document.body.innerText);

  if (!shareUrl.startsWith("http://localhost:3000/?share=")) {
    throw new Error("Invalid shareUrl: " + shareUrl);
  }
  if (uiText.includes("static hosting") || uiText.includes("Google Sheets") || uiText.includes("Apps Script")) {
    throw new Error("Forbidden backend/static text appeared in UI");
  }

  await page.screenshot({ path: ".playwright-cli/share-modal.png" });

  // Open ?share=<token> in a fresh unauthenticated mobile context
  const browser = ctx.browser();
  const guestCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await guestCtx.route("**/api/**", async route => {
    await route.fulfill({ status: 404, contentType: "text/html", body: "<html><body>404 Static Host</body></html>" });
  });
  await guestCtx.route("https://script.google.com/**", async route => {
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

  const guestPage = await guestCtx.newPage();
  guestPage.on("console", m => { if (m.type() === "error") consoleErrors.push(m.text()); });

  await guestPage.goto(shareUrl, { waitUntil: "networkidle" });
  await guestPage.waitForSelector("#shared-note-card:not(.hidden)");
  const guestMeta = await guestPage.textContent("#shared-meta-text");
  const guestTitle = await guestPage.textContent("#shared-view-title");
  if (!guestMeta.includes("Shared by Alice Owner") || !guestMeta.includes("View only")) {
    throw new Error("Unexpected guestMeta: " + guestMeta);
  }
  await guestPage.screenshot({ path: ".playwright-cli/shared-view-only.png" });

  // Switch permission to Editor on owner page
  await page.click("#share-perm-edit");
  await page.waitForFunction(() => {
    const d = document.getElementById("share-public-desc");
    const btn = document.getElementById("share-perm-edit");
    return d && d.textContent.includes("can edit") && btn && !btn.disabled;
  });

  await guestPage.reload({ waitUntil: "networkidle" });
  await guestPage.waitForSelector("#shared-edit-form:not(.hidden)");
  await guestPage.fill("#shared-edit-title", "Public Architecture Updated");
  await guestPage.fill("#shared-edit-content", "Edited cleanly from shared mobile link");
  await guestPage.click("#shared-edit-save-btn");
  await guestPage.waitForFunction(() => {
    const s = document.getElementById("shared-edit-submeta");
    return s && s.textContent.includes("Last edited by");
  });
  await guestPage.screenshot({ path: ".playwright-cli/shared-editor-view.png" });

  await guestCtx.close();

  return {
    shareUrl,
    descView,
    guestMeta,
    guestTitle,
    consoleErrors
  };
}
