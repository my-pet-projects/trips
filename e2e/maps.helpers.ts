import { expect, type Page } from "@playwright/test";

export const LEAFLET_CONTAINER = ".leaflet-container";
export const LEAFLET_CIRCLE_MARKER =
  ".leaflet-marker-pane .leaflet-marker-icon.custom-marker";
export const MARKER_CLUSTER = ".leaflet-marker-pane .marker-cluster";

export async function waitForLeafletMap(page: Page) {
  await expect(page.locator(LEAFLET_CONTAINER)).toBeVisible({ timeout: 45000 });
}

export function desktopFilterBar(page: Page) {
  return page.getByTestId("map-filter-bar-desktop");
}

export async function clickFirstMapTarget(page: Page) {
  const marker = page.locator(`${LEAFLET_CIRCLE_MARKER}:visible`).first();
  const cluster = page.locator(`${MARKER_CLUSTER}:visible`).first();

  // Expand a cluster at its own location, not at the map's center. Retry
  // after zoom/spiderfy animations until an attraction marker is available.
  await expect(async () => {
    if (await marker.isVisible()) return;
    if (await cluster.isVisible()) await cluster.dispatchEvent("click");
    expect(await marker.isVisible()).toBe(true);
  }).toPass({ timeout: 30000, intervals: [500, 1000] });

  await marker.dispatchEvent("click");
}

export async function waitForMapTargets(page: Page) {
  await expect(async () => {
    const markerCount = await page
      .locator(`${LEAFLET_CIRCLE_MARKER}:visible`)
      .count();
    const clusterCount = await page
      .locator(`${MARKER_CLUSTER}:visible`)
      .count();
    expect(markerCount + clusterCount).toBeGreaterThan(0);
  }).toPass({ timeout: 45000 });
}

export async function hasMapTargets(page: Page): Promise<boolean> {
  try {
    await waitForMapTargets(page);
    return true;
  } catch {
    return false;
  }
}
