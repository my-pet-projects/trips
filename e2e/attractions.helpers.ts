import { expect, type Page } from "@playwright/test";

export async function waitForCountrySelectReady(page: Page) {
  const container = page.getByTestId("country-select-container");
  await expect(container).toBeVisible({ timeout: 15000 });

  // Before hydration, the dropdown trigger can also have role="combobox".
  // Its accessible name is "Open options", not "Country".
  const input = container.getByRole("combobox", {
    name: "Country",
    exact: true,
  });
  await expect(input).toBeEnabled({ timeout: 30000 });
  return input;
}
