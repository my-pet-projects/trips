import type { Locator } from "@playwright/test";

export async function isVisibleWithin(locator: Locator, timeout = 15000) {
  try {
    await locator.waitFor({ state: "visible", timeout });
    return true;
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") return false;
    throw error;
  }
}
