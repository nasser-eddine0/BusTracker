import { expect, test } from "@playwright/test";

test("minimal welcome screen opens role selection from its only action", async ({ page }) => {
  await page.goto("/");

  const signIn = page.getByRole("link", { name: "Sign In", exact: true });
  await expect(page.locator(".welcome-minimal-photo")).toBeVisible();
  await expect(page.locator(".welcome-page img")).toHaveCount(1);
  await expect(page.locator(".welcome-page a")).toHaveCount(1);
  await expect(signIn).toBeVisible();
  await expect(signIn).toHaveAttribute("href", "/choose-role");

  await signIn.focus();
  await expect(signIn).toBeFocused();
  await signIn.press("Enter");

  await expect(page).toHaveURL(/\/choose-role$/);
  await expect(page.getByRole("heading", { name: /Transport scolaire|نقل مدرسي/ })).toBeVisible();
});

test("minimal welcome screen is responsive without scrolling", async ({ page }) => {
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 360, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.locator(".welcome-minimal-photo")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign In", exact: true })).toBeVisible();

    const dimensions = await page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      clientHeight: document.documentElement.clientHeight,
      scrollHeight: document.documentElement.scrollHeight,
    }));
    expect(dimensions.scrollWidth).toBe(dimensions.clientWidth);
    expect(dimensions.scrollHeight).toBe(dimensions.clientHeight);
  }
});

test("welcome image waits for loading before the continuous focus reveal", async ({ page }) => {
  let releaseFullImage;
  const fullImageRequest = new Promise((resolve) => {
    releaseFullImage = resolve;
  });

  await page.route("**/welcome-school-bus.png", async (route) => {
    await fullImageRequest;
    await route.continue();
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });

  const pageRoot = page.locator(".welcome-page");
  const fullImage = page.locator(".welcome-minimal-photo");

  await expect(pageRoot).toHaveAttribute("data-image-ready", "false");
  await expect(fullImage).toHaveCSS("opacity", "0.84");
  await expect(fullImage).toHaveCSS("filter", "blur(18px) brightness(0.92) saturate(0.94)");

  releaseFullImage();

  await expect(pageRoot).toHaveAttribute("data-image-ready", "true");

  const blurSamples = await fullImage.evaluate(async (image) => {
    const samples = [];
    const startedAt = performance.now();

    while (performance.now() - startedAt < 1750) {
      const match = getComputedStyle(image).filter.match(/blur\(([\d.]+)px\)/);
      samples.push(match ? Number(match[1]) : 0);
      await new Promise(requestAnimationFrame);
    }

    return samples;
  });

  expect(blurSamples.length).toBeGreaterThan(15);
  expect(blurSamples[0]).toBeGreaterThan(0);
  expect(blurSamples.at(-1)).toBeLessThan(0.1);

  for (let index = 1; index < blurSamples.length; index += 1) {
    expect(blurSamples[index]).toBeLessThanOrEqual(blurSamples[index - 1] + 0.05);
  }

  await expect(fullImage).toHaveCSS("filter", "blur(0px) brightness(1.02) saturate(1.03)");
  await expect(fullImage).toHaveCSS("opacity", "1");
});

test("welcome image is immediately sharp with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  const fullImage = page.locator(".welcome-minimal-photo");

  await expect(fullImage).toHaveCSS("filter", "none");
  await expect(fullImage).toHaveCSS("opacity", "1");
  await expect(fullImage).toHaveCSS("transform", "none");
});
