import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { isValidDomain, probeDomain, checkContrastPair } from "../scripts/check-brand-handles.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "scripts", "check-brand-handles.mjs");

test("isValidDomain validates well-formed domains and rejects bad inputs", () => {
  assert.equal(isValidDomain("marketerclaw.com"), true);
  assert.equal(isValidDomain("sub.brand-lab.co.uk"), true);
  assert.equal(isValidDomain("not a domain"), false);
  assert.equal(isValidDomain("http://example.com"), false);
});

test("probeDomain distinguishes taken (DNS/RDAP), likely_available (404), unknown, and invalid", async () => {
  const takenDns = await probeDomain("taken.com", {
    dnsProber: async () => ({ registered: true, records: ["ns1.example.com"] }),
  });
  assert.equal(takenDns.status, "taken");
  assert.equal(takenDns.signal, "dns_active");

  const takenRdap = await probeDomain("parked.com", {
    dnsProber: async () => ({ registered: false, code: "ENOTFOUND" }),
    fetcher: async () => ({ ok: true, status: 200 }),
  });
  assert.equal(takenRdap.status, "taken");
  assert.equal(takenRdap.signal, "rdap_registered");

  const free = await probeDomain("brand-new-xyz99.com", {
    dnsProber: async () => ({ registered: false, code: "ENOTFOUND" }),
    fetcher: async () => ({ ok: false, status: 404 }),
  });
  assert.equal(free.status, "likely_available");

  const offline = await probeDomain("maybe-free.com", {
    dnsProber: async () => ({ registered: false, code: "ENOTFOUND" }),
    fetcher: async () => ({ ok: false, status: 0, error: "Network unreachable" }),
  });
  assert.equal(offline.status, "unknown");

  const bad = await probeDomain("bad_domain!!");
  assert.equal(bad.status, "invalid");
});

test("checkContrastPair classifies AAA, AA, AA-Large, and FAIL accurately", () => {
  assert.equal(checkContrastPair("#0F172A", "#F8FAFC").wcag_aaa_normal, true);
  assert.equal(checkContrastPair("#FFFFFF", "#767676").wcag_aa_normal, true);
  const largeOnly = checkContrastPair("#FFFFFF", "#949494");
  assert.equal(largeOnly.wcag_aa_normal, false);
  assert.equal(largeOnly.wcag_aa_large, true);
  const fail = checkContrastPair("#EEEEEE", "#CCCCCC");
  assert.equal(fail.wcag_aa_large, false);
  assert.match(fail.verdict, /FAIL/);
});

test("CLI contrast exits 0 on AA pass and 1 on FAIL", () => {
  const pass = spawnSync("node", [CLI, "contrast", "#0F172A", "#F8FAFC"], { encoding: "utf-8" });
  assert.equal(pass.status, 0, pass.stderr);
  assert.equal(JSON.parse(pass.stdout).wcag_aa_normal, true);

  const fail = spawnSync("node", [CLI, "contrast", "#EEEEEE", "#CCCCCC"], { encoding: "utf-8" });
  assert.equal(fail.status, 1);
  assert.equal(JSON.parse(fail.stdout).wcag_aa_large, false);
});
