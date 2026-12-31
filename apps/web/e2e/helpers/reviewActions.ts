import type { Page } from "@playwright/test";

export async function reviewActions(page: Page) {
  const trigger = page.getByRole("button", { name: "Aksi lain", exact: true });
  if ((await trigger.getAttribute("aria-expanded")) !== "true")
    await trigger.click();
  const menu = page.getByRole("menu");
  await menu.evaluate(async (element) => {
    await Promise.allSettled(
      element.getAnimations().map((animation) => animation.finished),
    );
  });
  return menu;
}

export async function reviewAction(page: Page, name: string) {
  return (await reviewActions(page)).getByRole("menuitem", {
    name,
    exact: true,
  });
}
