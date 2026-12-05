#!/usr/bin/env node
/**
 * check-brand-handles.mjs — Zero-dependency brand naming & visual pre-check CLI.
 *
 * Supports:
 *   1. Domain DNS + RDAP availability screening (for mc-product naming)
 *      NOTE: DNS/RDAP absence is an initial screening signal, NOT formal
 *      trademark clearance (CNIPA / USPTO / EUIPO search still required).
 *   2. WCAG 2.1 color contrast ratio verification (for mc-poster / mc-brand)
 *
 * Usage:
 *   node scripts/check-brand-handles.mjs domain <name1.com> [name2.ai ...] [--timeout 8000]
 *   node scripts/check-brand-handles.mjs contrast <#bg> <#fg>
 *
 * Dependencies: none (Node built-in dns + lib.mjs safeFetch + compliance-scanner.mjs).
 */

import { isMain } from "./is-main.mjs";
import { resolveNs, resolve4 } from "dns/promises";
import { safeFetch } from "./lib.mjs";
import { contrastRatio } from "./compliance-scanner.mjs";

const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i;

export function isValidDomain(domain) {
  return DOMAIN_RE.test(String(domain ?? "").trim());
}

/**
 * Probe one domain via DNS (NS / A records) + optional RDAP lookup.
 * `dnsProber` and `fetcher` are injectable for deterministic unit testing.
 */
export async function probeDomain(
  rawDomain,
  {
    timeoutMs = 8_000,
    dnsProber = async (d) => {
      try {
        const ns = await resolveNs(d);
        if (ns.length > 0) return { registered: true, records: ns };
      } catch {
        // Fall through to A record lookup
      }
      try {
        const a = await resolve4(d);
        if (a.length > 0) return { registered: true, records: a };
      } catch (err) {
        return { registered: false, code: err.code ?? "ENOTFOUND" };
      }
      return { registered: false, code: "NO_RECORDS" };
    },
    fetcher = safeFetch,
  } = {}
) {
  const domain = String(rawDomain ?? "").trim().toLowerCase();
  if (!isValidDomain(domain)) {
    return { domain, status: "invalid", detail: "Invalid domain format" };
  }

  const dns = await dnsProber(domain);
  if (dns.registered) {
    return {
      domain,
      status: "taken",
      signal: "dns_active",
      detail: `DNS records found (${(dns.records ?? []).slice(0, 2).join(", ")})`,
    };
  }

  // Fallback to RDAP (rdap.org redirects to authoritative registry; SSRF-safe via safeFetch)
  const rdap = await fetcher(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
    timeoutMs,
  });

  if (rdap.status === 200) {
    return {
      domain,
      status: "taken",
      signal: "rdap_registered",
      detail: "No active DNS, but domain is registered in RDAP",
    };
  }
  if (rdap.status === 404) {
    return {
      domain,
      status: "likely_available",
      signal: "dns_absent_rdap_404",
      detail: "No DNS records and RDAP returned 404 (verify at registrar & trademark office)",
    };
  }
  return {
    domain,
    status: "unknown",
    signal: dns.code ?? "rdap_unreachable",
    detail: rdap.error
      ? `No DNS records; RDAP check unavailable (${rdap.error})`
      : `No DNS records; RDAP returned HTTP ${rdap.status}`,
  };
}

export function checkContrastPair(bg, fg) {
  const ratio = contrastRatio(bg, fg);
  if (ratio === null) {
    throw new Error(`Invalid hex color(s): bg=${bg}, fg=${fg} (expected #RGB or #RRGGBB)`);
  }
  return {
    bg,
    fg,
    ratio,
    wcag_aa_normal: ratio >= 4.5,
    wcag_aa_large: ratio >= 3.0,
    wcag_aaa_normal: ratio >= 7.0,
    verdict:
      ratio >= 7.0
        ? "AAA (极佳可读性)"
        : ratio >= 4.5
          ? "AA (正文与标题均合格)"
          : ratio >= 3.0
            ? "AA-Large Only (仅适合 ≥18pt/24px 大标题，正文不可用)"
            : "FAIL (对比度不足，必须调整明度差)",
  };
}

// ── CLI ───────────────────────────────────────────────────────────────────────

if (isMain(import.meta.url)) {
  const [cmd, ...args] = process.argv.slice(2);
  try {
    if (cmd === "contrast") {
      const [bg, fg] = args;
      if (!bg || !fg) {
        process.stderr.write("Usage: check-brand-handles.mjs contrast <#bg> <#fg>\n");
        process.exit(1);
      }
      const res = checkContrastPair(bg, fg);
      process.stdout.write(JSON.stringify(res, null, 2) + "\n");
      process.exit(res.wcag_aa_large ? 0 : 1);
    }

    if (cmd === "domain") {
      const tIdx = args.indexOf("--timeout");
      const timeoutMs = tIdx >= 0 ? Number(args[tIdx + 1]) : 8_000;
      const domains = args.filter((a, idx) => !a.startsWith("--") && (tIdx < 0 || idx !== tIdx + 1));
      if (domains.length === 0) {
        process.stderr.write("Usage: check-brand-handles.mjs domain <example.com> [...]\n");
        process.exit(1);
      }
      const results = await Promise.all(domains.map((d) => probeDomain(d, { timeoutMs })));
      process.stdout.write(
        JSON.stringify(
          {
            disclaimer: "DNS/RDAP screening only — formal trademark clearance (CNIPA/USPTO/EUIPO) still required.",
            results,
          },
          null,
          2
        ) + "\n"
      );
      process.exit(0);
    }

    process.stderr.write(
      "Usage:\n  check-brand-handles.mjs domain <name.com> [...]\n  check-brand-handles.mjs contrast <#bg> <#fg>\n"
    );
    process.exit(1);
  } catch (err) {
    process.stderr.write(`[check-brand-handles] Error: ${err.message}\n`);
    process.exit(1);
  }
}
