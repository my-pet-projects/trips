import fs from "node:fs";
import path from "node:path";

import {
  clerk,
  clerkSetup,
  setupClerkTestingToken,
} from "@clerk/testing/playwright";
import { expect, test as setup } from "@playwright/test";

import { assertClerkAuthEnv, clerkAuthFile } from "./clerk-auth";

setup.describe.configure({ mode: "serial" });
setup.setTimeout(120000);

setup("prepare Clerk auth for E2E", async ({ page }) => {
  assertClerkAuthEnv();

  await clerkSetup();
  await setupClerkTestingToken({ page });

  await page.goto("/");
  await clerk.signIn({
    page,
    signInParams: {
      strategy: "password",
      identifier: process.env.E2E_CLERK_USER_USERNAME!,
      password: process.env.E2E_CLERK_USER_PASSWORD!,
    },
  });

  // Confirm protected API calls work (raw triage markers depend on this).
  await page.goto("/attractions/raw?country=FR");
  await page.waitForLoadState("domcontentloaded");
  await clerk.loaded({ page });
  await expect(page.getByTestId("raw-map-view")).toBeVisible();
  const response = await page.request.get(
    "/api/trpc/rawAttraction.getTriageMapData",
    {
      params: {
        batch: "1",
        input: JSON.stringify({ "0": { json: { countryCode: "FR" } } }),
      },
    },
  );
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as {
    result?: { data?: { json?: { raw?: unknown[]; existing?: unknown[] } } };
  }[];
  expect(body[0]?.result?.data?.json?.raw).toEqual(expect.any(Array));
  expect(body[0]?.result?.data?.json?.existing).toEqual(expect.any(Array));
  await expect(page.getByText("Not authenticated")).not.toBeVisible({
    timeout: 15000,
  });

  fs.mkdirSync(path.dirname(clerkAuthFile), { recursive: true });
  await page.context().storageState({ path: clerkAuthFile });
});
