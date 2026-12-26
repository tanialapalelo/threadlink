import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fakeApi, json } from "@/test-helpers";
import { clearUnsent, keepUnsent, readUnsent, removeUnsent, resendAll, unsentKey } from "./unsent";

const key = unsentKey("u1", "s1");
const link = (id: string) => ({ id, url: `https://example.com/${id}`, note: "", tags: [] });

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

test("keeps each link once, newest first, apart for every person", () => {
  keepUnsent(key, link("a"));
  keepUnsent(key, link("b"));
  keepUnsent(key, link("a"));
  expect(readUnsent(key).map((l) => l.id)).toEqual(["a", "b"]);
  expect(readUnsent(unsentKey("u2", "s1"))).toEqual([]);
  keepUnsent(unsentKey("u1", "old"), link("c"));
  keepUnsent(unsentKey("u2", "s1"), link("d"));
  clearUnsent("u1");
  expect(readUnsent(key)).toEqual([]);
  expect(readUnsent(unsentKey("u1", "old"))).toEqual([]);
  expect(readUnsent(unsentKey("u2", "s1"))).toHaveLength(1);
});

test("sends them with their own ID, oldest first", async () => {
  keepUnsent(key, link("a"));
  keepUnsent(key, link("b"));
  const api = fakeApi({ "POST /spaces/s1/links": () => json(201, {}) });

  expect(await resendAll(key, "s1")).toBe(2);

  const sent = api.calls("POST /spaces/s1/links").map(([, init]) => JSON.parse(String(init?.body)));
  expect(sent).toEqual([link("a"), link("b")]);
  expect(readUnsent(key)).toEqual([]);
});

test("without a connection they all stay; a refused one stays and the rest goes", async () => {
  keepUnsent(key, link("a"));
  keepUnsent(key, link("b"));
  const api = fakeApi({ "POST /spaces/s1/links": () => Promise.reject(new TypeError("offline")) });
  expect(await resendAll(key, "s1")).toBe(0);
  expect(api.calls("POST /spaces/s1/links")).toHaveLength(1);
  expect(readUnsent(key)).toHaveLength(2);

  api.routes["POST /spaces/s1/links"] = (init) =>
    String(init.body).includes('"a"') ? json(400, { error: "bad_url" }) : json(201, {});
  expect(await resendAll(key, "s1")).toBe(1);
  expect(readUnsent(key).map((l) => l.id)).toEqual(["a"]);
});

test("one removed while the others are sent does not go, and nothing is sent twice", async () => {
  keepUnsent(key, link("a"));
  keepUnsent(key, link("b"));
  let answer = () => {};
  const api = fakeApi({
    "POST /spaces/s1/links": () => new Promise<Response>((done) => (answer = () => done(json(201, {})))),
  });
  const both = [resendAll(key, "s1"), resendAll(key, "s1")];
  await vi.waitFor(() => expect(api.calls("POST /spaces/s1/links")).toHaveLength(1));
  removeUnsent(key, "b");
  answer();
  expect(await Promise.all(both)).toEqual([1, 1]);
  expect(api.calls("POST /spaces/s1/links")).toHaveLength(1);
});

test("something else in storage is not a problem", () => {
  localStorage.setItem(key, "{broken");
  expect(readUnsent(key)).toEqual([]);
});
