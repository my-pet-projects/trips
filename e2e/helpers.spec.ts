import { expect, test } from "@playwright/test";

import { waitForCountrySelectReady } from "./attractions.helpers";
import { isVisibleWithin } from "./helpers";
import { clickFirstMapTarget, waitForMapTargets } from "./maps.helpers";

test.describe("E2E helpers", () => {
  test("waits for the country input when the trigger is also a combobox", async ({
    page,
  }) => {
    await page.setContent(`
      <div data-testid="country-select-container">
        <input disabled role="combobox" aria-label="Country" />
        <button disabled role="combobox" aria-label="Open options">Open</button>
      </div>
    `);
    await page.evaluate(() => {
      setTimeout(() => {
        document.querySelector("input")!.disabled = false;
      }, 100);
    });

    const countryInput = await waitForCountrySelectReady(page);
    await countryInput.fill("Italy");
    await expect(countryInput).toHaveValue("Italy");
    await expect(
      page.getByRole("combobox", { name: "Open options" }),
    ).toBeDisabled();
  });

  test("waits for optional content instead of checking it immediately", async ({
    page,
  }) => {
    await page.setContent('<a hidden href="/trips/1/view">View trip</a>');
    await page.evaluate(() => {
      setTimeout(
        () => document.querySelector("a")!.removeAttribute("hidden"),
        100,
      );
    });

    expect(await isVisibleWithin(page.getByRole("link"))).toBe(true);
  });

  test("returns false when optional content never appears", async ({
    page,
  }) => {
    expect(await isVisibleWithin(page.getByRole("link"), 100)).toBe(false);
  });

  test("selects a visible attraction rather than a city or hidden marker", async ({
    page,
  }) => {
    await page.setContent(`
      <div class="leaflet-marker-pane">
        <button class="leaflet-marker-icon">City</button>
        <button hidden class="leaflet-marker-icon custom-marker">Hidden attraction</button>
        <button class="leaflet-marker-icon custom-marker">Attraction</button>
      </div>
      <output></output>
      <script>
        document.addEventListener("click", (event) => {
          document.querySelector("output").textContent = event.target.textContent;
        });
      </script>
    `);

    await waitForMapTargets(page);
    await clickFirstMapTarget(page);
    await expect(page.locator("output")).toHaveText("Attraction");
  });

  test("expands nested clusters before selecting an attraction", async ({
    page,
  }) => {
    await page.setContent(`
      <button class="leaflet-control-zoom-in">Zoom in</button>
      <div class="leaflet-marker-pane">
        <button class="leaflet-marker-icon marker-cluster">Outer cluster</button>
      </div>
      <output></output>
      <script>
        document.addEventListener("click", (event) => {
          const target = event.target;
          if (target.textContent === "Outer cluster") {
            target.textContent = "Inner cluster";
          } else if (target.textContent === "Inner cluster") {
            target.className = "leaflet-marker-icon custom-marker";
            target.textContent = "Attraction";
          } else {
            document.querySelector("output").textContent = target.textContent;
          }
        });
      </script>
    `);

    await waitForMapTargets(page);
    await clickFirstMapTarget(page);
    await expect(page.locator("output")).toHaveText("Attraction");
  });
});
