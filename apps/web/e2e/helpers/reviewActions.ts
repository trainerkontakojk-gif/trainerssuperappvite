import type { Page } from "@playwright/test";

export async function reviewActions(page: Page) {
  const trigger = page.getByRole("button", { name: "Aksi lain", exact: true });
  if ((await trigger.getAttribute("aria-expanded")) !== "true")
    await trigger.click();
  return page.getByRole("menu");
}

export async function reviewAction(page: Page, name: string) {
  return (await reviewActions(page)).getByRole("menuitem", {
    name,
    exact: true,
  });
}
