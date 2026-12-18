import { test, expect } from "@playwright/test";
import { expectEditor, setEditorText } from "./editor";

test("mobile branch picker remembers each manuscript and removes only the chosen branch", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const title = page.getByLabel("Story title");
  await title.fill("North");
  await setEditorText(page, "Original");
  for (let i = 1; i <= 11; i++) {
    await button("Branch").click();
    await button("New Branch").click();
    await expect(title).toHaveValue(`North · Branch ${i}`);
    await setEditorText(page, `Version ${i}`);
  }
  await button("Branch").click();
  const dialog = page.getByRole("dialog", { name: "Story branches" });
  await expect(dialog.locator('[aria-current="true"]')).toHaveText("Branch 11");
  await expect(button("Delete Branch 11")).toHaveCount(0);
  const box = (await dialog.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  await button("Branch 2").click();
  await expectEditor(page, "Version 2");
  await button("Branch").click();
  await button("Branch 11").click();
  await button("My stories").click();
  await expect(page.locator(".story-card")).toHaveCount(1);
  await button("New story").click();
  await title.fill("South");
  await button("Branch").click();
  await button("New Branch").click();
  await setEditorText(page, "Southern branch");
  await button("My stories").click();
  await expect(page.locator(".story-card")).toHaveCount(2);
  await page.locator(".story-open").filter({ hasText: "North" }).click();
  await expectEditor(page, "Version 11");
  await page.reload();
  await expectEditor(page, "Version 11");
  await button("Branch").click();
  page.once("dialog", (d) => d.accept());
  await button("Delete Branch 2").click();
  await expect(button("Branch 2")).toHaveCount(0);
  await button("Main").click();
  await expectEditor(page, "Original");
  await button("My stories").click();
  await page.locator(".story-open").filter({ hasText: "South" }).click();
  await expectEditor(page, "Southern branch");
  await page.reload();
  await expectEditor(page, "Southern branch");
  await button("My stories").click();
  await page.locator(".story-open").filter({ hasText: "North" }).click();
  await expectEditor(page, "Original");
  await button("Branch").click();
  await expect(button("Branch 2")).toHaveCount(0);
  await expect(button("Branch 11")).toBeVisible();
});

test("connections, fetched models and token budgets are shared across stories and reloads", async ({
  page,
}) => {
  await page.route("https://openrouter.ai/api/v1/**", (route) =>
    route.fulfill({ json: { data: [{ id: "test/a" }, { id: "test/b" }] } }),
  );
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const label = (name: string) => page.getByLabel(name, { exact: true });
  await button("Connection").click();
  await label("Provider").selectOption("openrouter");
  await label("API key · saved on this device").fill("fake-test-key");
  await button("Fetch models").click();
  await label("Fetched models").selectOption("test/b");
  await button("Settings").click();
  await label("Writing Output (tokens)").fill("345");
  await label("Max context (tokens)").fill("22000");
  await button("New").click();
  await expect(label("Max context (tokens)")).toHaveValue("22000");
  await expect(label("Writing Output (tokens)")).toHaveValue("345");
  await label("Writing Output (tokens)").fill("678");
  await button("My stories").click();
  await page
    .locator(".story-open")
    .filter({ hasText: "The hours between" })
    .click();
  await expect(label("Writing Output (tokens)")).toHaveValue("678");
  await expect(page.locator(".saved")).toHaveText("Saved");
  await page.reload();
  await button("Connection").click();
  await expect(label("Fetched models")).toHaveValue("test/b");
  await expect(label("Model")).toHaveValue("test/b");
  await button("Settings").click();
  await expect(label("Writing Output (tokens)")).toHaveValue("678");
});

test("an old nested branch survives migration, deletion of its parent and reload", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".cm-editor").waitFor();
  await page.evaluate(async () => {
    const modulePath = "/src/storage/stories.ts";
    const { storage } = await import(modulePath);
    const [original] = await storage.all();
    const root = {
      ...original,
      title: "Legacy",
      modified: 1,
      text: "Main text",
    };
    const first = {
      ...root,
      title: "Legacy · Branch 1",
      id: "first",
      parent: root.id,
      modified: 2,
      text: "First text",
    };
    const second = {
      ...first,
      title: "Legacy · Branch 2",
      id: "second",
      parent: first.id,
      modified: 3,
      text: "Last text",
      connection: { ...root.connection, model: "latest-model" },
    };
    await storage.saveBatch(
      [root, first, second],
      new Map([["writing-preferences", null]]),
    );
  });
  await page.reload();
  await expectEditor(page, "Last text");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Branch").click();
  page.once("dialog", (dialog) => dialog.accept());
  await button("Delete Branch 1").click();
  await button("Main").click();
  await expectEditor(page, "Main text");
  await button("Connection").click();
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue(
    "latest-model",
  );
  await page.reload();
  await expectEditor(page, "Main text");
  await button("Branch").click();
  await button("Branch 2").click();
  await expectEditor(page, "Last text");
  await button("My stories").click();
  await expect(page.locator(".story-card")).toHaveCount(1);
  page.once("dialog", (dialog) => dialog.accept());
  await button("Delete Legacy").click();
  await expect(page.locator(".story-card")).toHaveCount(1);
  await page.reload();
  await expectEditor(page, "");
  await button("Connection").click();
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue(
    "latest-model",
  );
  await button("Branch").click();
  await expect(button("Branch 2")).toHaveCount(0);
});

test("the bottom toolbar stays on one line with a long manuscript on mobile", async ({
  page,
}) => {
  await page.goto("/");
  await setEditorText(page, "word ".repeat(15315));
  const dock = page.locator(".compose-dock");
  await expect(dock.locator(".document-status")).toContainText(/15.315/);
  for (const width of [320, 360, 375, 390, 412, 438, 550, 600]) {
    await page.setViewportSize({ width, height: 740 });
    const layout = await dock.evaluate((el) => {
      const centers = [...el.querySelectorAll("button")].map((button) => {
        const rect = button.getBoundingClientRect();
        return rect.y + rect.height / 2;
      });
      const status = el.querySelector(".document-status")!;
      return {
        aligned: Math.max(...centers) - Math.min(...centers) < 1,
        overflow: el.scrollWidth - el.clientWidth,
        clipped: status.scrollWidth > status.clientWidth,
      };
    });
    expect(layout, "width " + width).toEqual({
      aligned: true,
      overflow: 0,
      clipped: false,
    });
  }
});
