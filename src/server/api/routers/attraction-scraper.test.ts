import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTRPCContext } from "~/server/api/trpc";
import { attractionScraperRouter } from "./attraction-scraper";

// Only infrastructure is mocked; input validation and the real tRPC query run.
vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: null }),
}));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/db/geo", () => ({ geoDb: {} }));
vi.mock("~/lib/logger", () => ({
  createLogger: () => ({ info: vi.fn(), error: vi.fn() }),
  errMsg: (error: unknown) =>
    error instanceof Error ? error.message : String(error),
}));

const caller = attractionScraperRouter.createCaller(() =>
  createTRPCContext({ headers: new Headers() }),
);
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (url.hostname === "commons.wikimedia.org") {
      return Response.json({
        query: {
          pages: {
            "1": {
              imageinfo: [
                {
                  url: "https://upload.wikimedia.org/original.jpg",
                  thumburl: "https://upload.wikimedia.org/thumbnail.jpg",
                },
              ],
            },
            "2": {
              imageinfo: [{ url: "https://upload.wikimedia.org/fallback.jpg" }],
            },
            "3": { imageinfo: [{ url: "javascript:invalid" }] },
          },
        },
      });
    }
    return Response.json({
      query: {
        search: [{ title: "Eiffel Tower", snippet: "A <b>landmark</b>" }],
      },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("fetchAttractionDetails (mocked upstreams)", () => {
  it("returns valid image URLs and strips article markup", async () => {
    const result = await caller.fetchAttractionDetails({
      name: "Eiffel Tower",
      nameLocal: "Tour Eiffel",
      city: { id: 1, name: "Paris" },
    });
    expect(result.imageUrls).toEqual([
      "https://upload.wikimedia.org/thumbnail.jpg",
      "https://upload.wikimedia.org/fallback.jpg",
    ]);
    expect(result.articles).toEqual([
      {
        title: "Eiffel Tower",
        snippet: "A landmark",
        url: "https://en.wikipedia.org/wiki/Eiffel%20Tower",
        lang: "en",
      },
      {
        title: "Eiffel Tower",
        snippet: "A landmark",
        url: "https://ru.wikipedia.org/wiki/Eiffel%20Tower",
        lang: "ru",
      },
    ]);
    expect(result.googleImagesUrl).toContain("Tour%20Eiffel%20Paris");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const commonsURL = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(commonsURL.searchParams.get("gsrsearch")).toBe("Tour Eiffel");
  });

  it("supports attractions without a city or local name", async () => {
    const result = await caller.fetchAttractionDetails({ name: "Colosseum" });
    expect(result.imageUrls).toHaveLength(2);
    const commonsURL = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(commonsURL.searchParams.get("gsrsearch")).toBe("Colosseum");
    expect(result.googleImagesUrl).toBe(
      "https://www.google.com/search?tbm=isch&q=Colosseum",
    );
  });

  it("handles valid empty upstream search results", async () => {
    fetchMock.mockImplementation(async () => Response.json({ query: {} }));
    const result = await caller.fetchAttractionDetails({
      name: "Unknown place",
    });
    expect(result.imageUrls).toEqual([]);
    expect(result.articles).toEqual([]);
  });

  it("includes upstream HTTP diagnostics in the tRPC error", async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response("rate limited", {
          status: 429,
          statusText: "Too Many Requests",
        }),
    );
    await expect(
      caller.fetchAttractionDetails({ name: "Eiffel Tower" }),
    ).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: expect.stringContaining(
        "HTTP 429 Too Many Requests: rate limited",
      ),
    });
  });

  it("rejects malformed upstream JSON instead of returning fabricated data", async () => {
    fetchMock.mockImplementation(async () => new Response("not json"));
    await expect(
      caller.fetchAttractionDetails({ name: "Eiffel Tower" }),
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
  });

  it("limits the upstream error body included in diagnostics", async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response("rate limited ".repeat(100), {
          status: 429,
          statusText: "Too Many Requests",
        }),
    );
    await expect(
      caller.fetchAttractionDetails({ name: "Eiffel Tower" }),
    ).rejects.toMatchObject({
      message: expect.stringMatching(/^.{1,800}$/),
    });
  });

  it("keeps the timeout active while reading upstream response bodies", async () => {
    vi.useFakeTimers();
    // Native timeout signals don't use Vitest's clock. Control the abort
    // directly rather than waiting ten seconds or testing timer internals.
    const controller = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    fetchMock.mockImplementation(
      async (_input, options) =>
        ({
          ok: true,
          text: () =>
            new Promise<string>((_resolve, reject) => {
              options!.signal!.addEventListener(
                "abort",
                () => reject(new Error("Body aborted")),
                { once: true },
              );
            }),
        }) as Response,
    );
    const result = caller.fetchAttractionDetails({ name: "Eiffel Tower" });
    const assertion = expect(result).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: expect.stringContaining(
        "commons.wikimedia.org timed out after 10000ms",
      ),
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    controller.abort(new DOMException("Timed out", "TimeoutError"));
    await assertion;
  });

  it("uses native timeout signals for each upstream request", async () => {
    vi.useFakeTimers();
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const result = caller.fetchAttractionDetails({ name: "Eiffel Tower" });
    await vi.advanceTimersByTimeAsync(1000);
    await expect(result).resolves.toMatchObject({
      imageUrls: expect.any(Array),
    });
    expect(timeout).toHaveBeenCalledTimes(3);
    expect(timeout).toHaveBeenCalledWith(10000);
    for (const [, options] of fetchMock.mock.calls) {
      expect(options?.signal).toBeInstanceOf(AbortSignal);
    }
  });
});
