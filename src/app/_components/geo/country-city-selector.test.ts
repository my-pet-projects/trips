// @vitest-environment jsdom

import { act, createElement, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CountryCitySelector } from "./country-city-selector";

const queries = vi.hoisted(() => ({
  cities: undefined as { id: number; name: string }[] | undefined,
  error: null as Error | null,
}));

vi.mock("~/trpc/react", () => ({
  api: {
    geo: {
      getCountries: {
        useQuery: () => ({
          data: [
            { cca2: "FR", name: "France" },
            { cca2: "IT", name: "Italy" },
          ],
          isLoading: false,
        }),
      },
      getCitiesByCountry: {
        useQuery: ({ countryCode }: { countryCode: string }) => ({
          data: countryCode === "FR" ? queries.cities : undefined,
          error: countryCode === "FR" ? queries.error : null,
          isLoading: !!countryCode && !queries.cities && !queries.error,
        }),
      },
    },
  },
}));

vi.mock("./country-combobox", () => ({
  CountryCombobox: ({
    onChange,
  }: {
    onChange: (country: { cca2: string; name: string } | null) => void;
  }) =>
    createElement(
      "div",
      null,
      createElement(
        "button",
        { id: "clear-country", onClick: () => onChange(null) },
        "Clear country",
      ),
      createElement(
        "button",
        {
          id: "select-italy",
          onClick: () => onChange({ cca2: "IT", name: "Italy" }),
        },
        "Italy",
      ),
    ),
}));

vi.mock("./city-combobox", () => ({
  CityCombobox: ({ value }: { value: { name: string } | null }) =>
    createElement("output", { id: "selected-city" }, value?.name ?? ""),
}));

describe("CountryCitySelector initialization", () => {
  let container: HTMLDivElement;
  let root: Root;
  let strictMode: boolean;
  const onChange = vi.fn();

  async function render(callback = onChange) {
    await act(async () => {
      const selector = createElement(CountryCitySelector, {
        initialCountry: "FR",
        initialCity: "Paris",
        onChange: callback,
      });
      root.render(
        strictMode ? createElement(StrictMode, null, selector) : selector,
      );
    });
  }

  async function click(id: string) {
    await act(async () =>
      container.querySelector<HTMLButtonElement>(`#${id}`)!.click(),
    );
  }

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    queries.cities = undefined;
    queries.error = null;
    onChange.mockClear();
    strictMode = false;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("notifies immediately when country is cleared before cities load", async () => {
    await render();
    expect(onChange).not.toHaveBeenCalled();

    await click("clear-country");
    expect(onChange).toHaveBeenLastCalledWith(null, null);

    // A late result for the original country must not restore Paris.
    queries.cities = [{ id: 1, name: "Paris" }];
    await render();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(container.querySelector("#selected-city")!.textContent).toBe("");
  });

  it("preserves a new country selection while the original cities load", async () => {
    await render();
    await click("select-italy");
    expect(onChange).toHaveBeenLastCalledWith(
      { cca2: "IT", name: "Italy" },
      null,
    );

    queries.cities = [{ id: 1, name: "Paris" }];
    await render();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(container.querySelector("#selected-city")!.textContent).toBe("");
  });

  it("initializes the URL selection when cities finish loading normally", async () => {
    await render();
    queries.cities = [{ id: 1, name: "Paris" }];
    await render();
    expect(onChange).toHaveBeenLastCalledWith(
      { cca2: "FR", name: "France" },
      { id: 1, name: "Paris" },
    );

    await click("clear-country");
    expect(onChange).toHaveBeenLastCalledWith(null, null);
  });

  it("allows clearing after the city lookup fails without silently changing URL filters", async () => {
    await render();
    queries.error = new Error("City lookup failed");
    await render();
    expect(onChange).not.toHaveBeenCalled();
    await click("clear-country");
    expect(onChange).toHaveBeenLastCalledWith(null, null);
  });

  it("notifies once when cached initial data is available in Strict Mode", async () => {
    strictMode = true;
    queries.cities = [{ id: 1, name: "Paris" }];
    await render();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("keeps the selected city when search results change", async () => {
    queries.cities = [{ id: 1, name: "Paris" }];
    await render();

    queries.cities = [{ id: 2, name: "Lyon" }];
    await render();
    expect(container.querySelector("#selected-city")!.textContent).toBe(
      "Paris",
    );
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("uses the latest callback without re-notifying on unrelated renders", async () => {
    queries.cities = [{ id: 1, name: "Paris" }];
    await render();

    const updatedCallback = vi.fn();
    await render(updatedCallback);
    expect(updatedCallback).not.toHaveBeenCalled();

    await click("clear-country");
    expect(updatedCallback).toHaveBeenLastCalledWith(null, null);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
