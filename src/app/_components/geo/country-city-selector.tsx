"use client";

import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { api } from "~/trpc/react";
import type { City, Country } from "~/types";
import { CityCombobox } from "./city-combobox";
import { CountryCombobox } from "./country-combobox";

type CountryCitySelectorProps = {
  initialCountry?: string;
  initialCity?: string;
  onChange?: (country: Country | null, city: City | null) => void;
  showLabels?: boolean;
};

type LocationSelection = {
  country: Country | null;
  city: City | null;
};

export function CountryCitySelector({
  initialCountry,
  initialCity,
  onChange,
  showLabels = true,
}: CountryCitySelectorProps) {
  const [selection, setSelection] = useState<LocationSelection>();
  const [citySearchQuery, setCitySearchQuery] = useState(initialCity ?? "");

  const {
    data: countries,
    isLoading: isLoadingCountries,
    error: countriesError,
  } = api.geo.getCountries.useQuery();

  const selectedCountry = selection
    ? selection.country
    : (countries?.find((country) => country.cca2 === initialCountry) ?? null);

  const {
    data: cities,
    isLoading: isLoadingCities,
    error: citiesError,
  } = api.geo.getCitiesByCountry.useQuery(
    {
      countryCode: selectedCountry?.cca2 ?? "",
      search: citySearchQuery || undefined,
    },
    {
      enabled: !!selectedCountry?.cca2,
    },
  );

  const selectedCity = selection
    ? selection.city
    : (cities?.find((city) => city.name === initialCity) ?? null);

  const countryOptions = useMemo(
    () =>
      countries?.map((c) => ({
        value: c.cca2,
        label: c.name,
        fullCountry: c,
      })) ?? [],
    [countries],
  );

  const cityOptions = useMemo(() => {
    const options =
      cities?.map((c) => ({
        value: c.id,
        label: c.name,
        fullCity: c,
      })) ?? [];

    if (selectedCity && !options.some((o) => o.value === selectedCity.id)) {
      options.unshift({
        value: selectedCity.id,
        label: selectedCity.name,
        fullCity: selectedCity,
      });
    }

    return options;
  }, [cities, selectedCity]);

  useEffect(() => {
    if (selection || !countries) return;
    if (selectedCountry && initialCity && !cities) return;

    setSelection({ country: selectedCountry, city: selectedCity });
  }, [
    selection,
    countries,
    cities,
    selectedCountry,
    selectedCity,
    initialCity,
  ]);

  const notifyChange = useEffectEvent((next: LocationSelection) => {
    onChange?.(next.country, next.city);
  });

  useEffect(() => {
    if (selection) notifyChange(selection);
  }, [selection]);

  return (
    <div className="flex w-full flex-col gap-6 sm:flex-row sm:gap-4 md:gap-6">
      <div className="flex-1">
        <CountryCombobox
          value={selectedCountry}
          onChange={(country) => {
            setSelection({ country, city: null });
            setCitySearchQuery("");
          }}
          options={countryOptions}
          isLoading={isLoadingCountries}
          error={!!countriesError}
          showLabel={showLabels}
        />
      </div>
      <div className="flex-1">
        <CityCombobox
          value={selectedCity}
          onChange={(city) => {
            setSelection({ country: selectedCountry, city });
          }}
          onDebouncedSearchTermChange={setCitySearchQuery}
          countryCode={selectedCountry?.cca2 ?? null}
          options={cityOptions}
          isLoading={isLoadingCities}
          error={!!citiesError}
          isDisabled={!selectedCountry}
          showLabel={showLabels}
        />
      </div>
    </div>
  );
}
