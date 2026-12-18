import { describe, expect, test, vi } from "vitest";
import { DataLoadError } from "../types";
import { createDatabucketsClient, type FetchFn } from "./client";

const TOKEN = "test-token-not-real";
const BASE_URL = "https://databuckets.example.test/api/";

function fakeFetch(status: number, body: unknown) {
  return vi.fn<FetchFn>(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
}

async function failureOf(promise: Promise<unknown>): Promise<DataLoadError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  if (error instanceof DataLoadError) return error;
  throw new Error(`expected a DataLoadError, got ${String(error)}`);
}

describe("createDatabucketsClient", () => {
  test("getInsight sends GET with the bearer token and insight_id", async () => {
    const fetchFn = fakeFetch(200, { id: 81523 });
    const client = createDatabucketsClient({ baseUrl: BASE_URL, token: TOKEN, fetchFn });

    await expect(client.getInsight(81523)).resolves.toEqual({ id: 81523 });

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(String(url)).toBe("https://databuckets.example.test/api/get_insight?insight_id=81523");
    expect(init?.method).toBe("GET");
    expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${TOKEN}`);
  });

  test("runInsight posts org_id + query with skip_save so the saved insight is never overwritten", async () => {
    const fetchFn = fakeFetch(200, { rows: [] });
    const client = createDatabucketsClient({ baseUrl: BASE_URL, token: TOKEN, fetchFn });

    await client.runInsight(10064, { steps: [] });

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(String(url)).toBe("https://databuckets.example.test/api/run_insight2");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ org_id: 10064, query: { steps: [] }, skip_save: true, is_extended: false });
  });

  test("runInsightCsv uses the CSV endpoint", async () => {
    const fetchFn = fakeFetch(200, { url: "https://files.example.test/x.csv" });
    const client = createDatabucketsClient({ baseUrl: BASE_URL, token: TOKEN, fetchFn });

    await client.runInsightCsv(10064, { steps: [] });

    expect(String(fetchFn.mock.calls[0]![0])).toBe("https://databuckets.example.test/api/run_insight2_csv");
  });

  test("getQueryResult returns null on 404 (no cached result yet)", async () => {
    const client = createDatabucketsClient({ baseUrl: BASE_URL, token: TOKEN, fetchFn: fakeFetch(404, "not found") });
    await expect(client.getQueryResult(10064, { steps: [] })).resolves.toBeNull();
  });

  test("HTTP errors become UPSTREAM errors that never contain the token or response body", async () => {
    const client = createDatabucketsClient({
      baseUrl: BASE_URL,
      token: TOKEN,
      fetchFn: fakeFetch(500, `boom ${TOKEN}`),
    });

    const error = await failureOf(client.runInsight(10064, {}));

    expect(error.code).toBe("UPSTREAM");
    expect(error.message).toContain("run_insight2");
    expect(error.message).toContain("500");
    expect(error.message).not.toContain(TOKEN);
    expect(error.message).not.toContain("boom");
  });

  test("network failures and invalid JSON become UPSTREAM errors without the token", async () => {
    const failing = vi.fn<FetchFn>(async () => {
      throw new TypeError(`connect failed ${TOKEN}`);
    });
    const offline = createDatabucketsClient({ baseUrl: BASE_URL, token: TOKEN, fetchFn: failing });
    const garbled = createDatabucketsClient({ baseUrl: BASE_URL, token: TOKEN, fetchFn: fakeFetch(200, "<html>") });

    const offlineError = await failureOf(offline.getInsight(1));
    expect(offlineError.code).toBe("UPSTREAM");
    expect(offlineError.message).not.toContain(TOKEN);
    await expect(garbled.getInsight(1)).rejects.toMatchObject({ code: "UPSTREAM" });
  });

  test("refuses a non-https base URL (the token must not travel in clear text)", () => {
    expect(() => createDatabucketsClient({ baseUrl: "http://evil.example/", token: TOKEN })).toThrow(/https/);
  });
});
