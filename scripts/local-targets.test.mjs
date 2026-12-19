import { afterEach, expect, it, vi } from "vitest";
import { localTargets } from "./local-targets.mjs";

const db = "postgresql://postgres:example@127.0.0.1:54322/postgres";
const api = "http://localhost:54321";
afterEach(() => vi.unstubAllEnvs());

it.each(["127.0.0.1", "localhost", "[::1]"])("allows loopback %s", (host) => {
  expect(() => localTargets(db.replace("127.0.0.1", host), api.replace("localhost", host))).not.toThrow();
});

it.each(["project.supabase.co", "127.0.0.1.example.com", "localhost.example.com", "127.0.0.2"])(
  "rejects %s in either target even with ALLOW_REMOTE=1",
  (host) => {
    vi.stubEnv("ALLOW_REMOTE", "1");
    expect(() => localTargets(db.replace("127.0.0.1", host), api)).toThrow();
    expect(() => localTargets(db, api.replace("localhost", host))).toThrow();
  }
);

it("requires both addresses and rejects PostgreSQL host overrides", () => {
  expect(() => localTargets(undefined, api)).toThrow();
  expect(() => localTargets(db, "")).toThrow();
  expect(() => localTargets(db + "?host=example.org", api)).toThrow();
  expect(() => localTargets(db, "http://localhost@remote.example")).toThrow();
});
