#!/usr/bin/env node
/**
 * check-site-signals.mjs — Site-level SEO / GEO / DTC / Diagnose signal checks
 *
 * Fetches robots.txt (including 2026 AI crawler matrix), llms.txt, sitemap.xml,
 * homepage On-Page/E-E-A-T trust signals, and probes common staging/test
 * subdomain prefixes. Outputs structured JSON so mc-seo, mc-geo, mc-dtc, and
 * mc-diagnose work from real measurements instead of guessing.
 *
 * All outbound requests go through lib.mjs's safeFetch (SSRF-guarded).
 *
 * Usage:
 *   node scripts/check-site-signals.mjs <origin-url> [--timeout <ms>]
 *
 * Dependencies: none (Node built-in fetch/dns/net only).
 */

import { isMain } from "./is-main.mjs";
import { safeFetch } from "./lib.mjs";

const STAGING_PREFIXES = ["test", "staging", "dev", "preview", "beta", "uat"];

export const AI_CRAWLERS = [
  { agent: "OAI-SearchBot", role: "search", owner: "OpenAI (ChatGPT Search)" },
  { agent: "ChatGPT-User", role: "live-fetch", owner: "OpenAI (user browse)" },
  { agent: "GPTBot", role: "training", owner: "OpenAI (model training)" },
  { agent: "PerplexityBot", role: "search", owner: "Perplexity (index)" },
  { agent: "Perplexity-User", role: "live-fetch", owner: "Perplexity (user fetch)" },
  { agent: "Claude-SearchBot", role: "search", owner: "Anthropic (search)" },
  { agent: "ClaudeBot", role: "training", owner: "Anthropic (training)" },
  { agent: "Google-Extended", role: "training", owner: "Google (Gemini training)" },
  { agent: "Bytespider", role: "search+training", owner: "ByteDance (Doubao/TikTok)" },
  { agent: "Applebot-Extended", role: "training", owner: "Apple Intelligence" },
];

// ── robots.txt & AI crawler matrix ───────────────────────────────────────────

export function parseRobots(text) {
  const lines = String(text ?? "").split(/\r?\n/).map((l) => l.trim());
  let currentAgents = [];
  let seenRuleSinceAgent = false;
  let disallowAllForStar = false;
  const sitemaps = [];
  /** @type {Map<string, Array<{type: 'allow'|'disallow', path: string}>>} */
  const groups = new Map();

  for (const raw of lines) {
    const line = raw.split("#")[0].trim();
    if (!line) continue;
    const [rawKey, ...rest] = line.split(":");
    if (!rawKey || rest.length === 0) continue;
    const key = rawKey.trim().toLowerCase();
    const value = rest.join(":").trim();

    if (key === "user-agent") {
      const ua = value.toLowerCase();
      if (seenRuleSinceAgent) {
        currentAgents = [ua];
        seenRuleSinceAgent = false;
      } else {
        currentAgents.push(ua);
      }
      if (!groups.has(ua)) groups.set(ua, []);
    } else if (key === "disallow" || key === "allow") {
      seenRuleSinceAgent = true;
      if (key === "disallow" && currentAgents.includes("*") && value === "/") {
        disallowAllForStar = true;
      }
      for (const ua of currentAgents) {
        if (!groups.has(ua)) groups.set(ua, []);
        groups.get(ua).push({ type: key, path: value });
      }
    } else if (key === "sitemap") {
      sitemaps.push(value);
    }
  }

  return { disallowAllForStar, sitemaps, groups };
}

function isRootBlocked(rules) {
  if (!rules || rules.length === 0) return false;
  // Longest-match for "/" (empty Disallow means allow all).
  let bestLen = -1;
  let bestType = "allow";
  for (const r of rules) {
    if (r.type === "disallow" && r.path === "") continue;
    if (r.path === "/" || r.path === "/*") {
      const len = r.path.length;
      if (len > bestLen || (len === bestLen && r.type === "allow")) {
        bestLen = len;
        bestType = r.type;
      }
    }
  }
  return bestType === "disallow";
}

export function auditAiCrawlers(robotsText) {
  const { groups } = parseRobots(robotsText ?? "");
  const starRules = groups.get("*") ?? [];
  const crawlers = {};
  const blockedSearchBots = [];

  for (const { agent, role, owner } of AI_CRAWLERS) {
    const specific = groups.get(agent.toLowerCase());
    const effective = specific ? specific : starRules;
    const blocked = isRootBlocked(effective);
    crawlers[agent] = {
      role,
      owner,
      rule_source: specific ? "explicit" : starRules.length ? "wildcard" : "default-allow",
      status: blocked ? "blocked" : "allowed",
    };
    if (blocked && (role === "search" || role === "live-fetch")) {
      blockedSearchBots.push(agent);
    }
  }

  return {
    status: blockedSearchBots.length > 0 ? "warn" : "pass",
    blocked_search_bots: blockedSearchBots,
    detail: blockedSearchBots.length
      ? `AI search/live-fetch crawler(s) blocked in robots.txt: ${blockedSearchBots.join(", ")}`
      : "No AI search/live-fetch crawlers are blocked at root in robots.txt.",
    crawlers,
  };
}

async function checkRobots(origin, timeoutMs) {
  const url = new URL("/robots.txt", origin).toString();
  const res = await safeFetch(url, { timeoutMs });

  if (res.error) {
    return { status: "error", http_status: null, detail: res.error, sitemap_directive: null, raw_text: null };
  }
  if (res.status === 404) {
    return {
      status: "warn",
      http_status: 404,
      detail: "robots.txt not found — not required, but its absence means no explicit sitemap discovery hint for crawlers.",
      sitemap_directive: null,
      raw_text: "",
    };
  }
  if (!res.ok) {
    return { status: "warn", http_status: res.status, detail: `robots.txt returned HTTP ${res.status}`, sitemap_directive: null, raw_text: null };
  }

  const { disallowAllForStar, sitemaps } = parseRobots(res.text);
  if (disallowAllForStar) {
    return {
      status: "fail",
      http_status: res.status,
      detail: "User-agent: * has Disallow: / — the entire site is blocked from crawling.",
      sitemap_directive: sitemaps[0] ?? null,
      raw_text: res.text,
    };
  }
  return {
    status: "pass",
    http_status: res.status,
    detail: sitemaps.length
      ? `robots.txt found, no blanket disallow, declares ${sitemaps.length} sitemap(s).`
      : "robots.txt found, no blanket disallow, but no Sitemap: directive declared.",
    sitemap_directive: sitemaps[0] ?? null,
    raw_text: res.text,
  };
}

async function checkLlmsTxt(origin, timeoutMs) {
  const url = new URL("/llms.txt", origin).toString();
  const res = await safeFetch(url, { timeoutMs });
  if (res.error) return { status: "info", http_status: null, present: false, detail: res.error };
  if (res.ok && (res.text ?? "").trim().length > 0) {
    return {
      status: "pass",
      http_status: res.status,
      present: true,
      bytes: Buffer.byteLength(res.text, "utf-8"),
      detail: `llms.txt present (${Buffer.byteLength(res.text, "utf-8")} bytes).`,
    };
  }
  return {
    status: "info",
    http_status: res.status,
    present: false,
    detail: `No llms.txt found (HTTP ${res.status ?? "?"}) — optional GEO navigation manifest.`,
  };
}

// ── sitemap.xml ──────────────────────────────────────────────────────────────

export function countTags(xml, tag) {
  const re = new RegExp(`<${tag}\\b`, "gi");
  return (xml.match(re) ?? []).length;
}

async function checkSitemap(origin, sitemapDirective, timeoutMs) {
  const url = sitemapDirective || new URL("/sitemap.xml", origin).toString();
  const res = await safeFetch(url, { timeoutMs });

  if (res.error) {
    return { status: "error", http_status: null, url, detail: res.error, url_count: null, is_index: false };
  }
  if (!res.ok) {
    return { status: "fail", http_status: res.status, url, detail: `sitemap not reachable (HTTP ${res.status ?? "?"})`, url_count: null, is_index: false };
  }

  const isIndex = /<sitemapindex\b/i.test(res.text);
  const urlCount = isIndex ? countTags(res.text, "sitemap") : countTags(res.text, "url");

  return {
    status: "pass",
    http_status: res.status,
    url,
    detail: isIndex
      ? `Sitemap index with ${urlCount} child sitemap(s).`
      : `Sitemap with ${urlCount} URL(s).`,
    url_count: urlCount,
    is_index: isIndex,
  };
}

// ── On-Page & E-E-A-T trust signals ──────────────────────────────────────────

export function extractTitle(html) {
  const m = html?.match(/<title[^>]*>([^<]*)<\/title>/i);
  return m ? m[1].trim() : null;
}

export function extractOnPageSignals(html) {
  const text = String(html ?? "");
  const title = extractTitle(text);
  const descMatch =
    text.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ??
    text.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
  const metaDescription = descMatch ? descMatch[1].trim() : null;

  const h1Matches = [...text.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) =>
    m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
  );
  const canonicalMatch =
    text.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ??
    text.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i);
  const hreflangCount = (text.match(/<link[^>]+hreflang=["'][^"']+["']/gi) ?? []).length;
  const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(text);

  const hrefs = [...text.matchAll(/<a[^>]+href=["']([^"'#]+)["']/gi)].map((m) => m[1].toLowerCase());
  const hasLink = (re) => hrefs.some((h) => re.test(h));
  const trustLinks = {
    about: hasLink(/\/about|about-us|关于/),
    contact: hasLink(/\/contact|contact-us|联系/),
    privacy: hasLink(/privacy|隐私/),
    terms: hasLink(/terms|tos|条款/),
    refund_or_return: hasLink(/refund|return|退换|售后/),
    shipping: hasLink(/shipping|delivery|物流|配送/),
  };

  const issues = [];
  if (!title) issues.push("missing <title>");
  if (!metaDescription) issues.push("missing meta description");
  if (h1Matches.length === 0) issues.push("missing <h1>");
  if (h1Matches.length > 1) issues.push(`multiple <h1> tags (${h1Matches.length})`);
  if (!canonicalMatch) issues.push("missing canonical link");
  if (!hasViewport) issues.push("missing mobile viewport meta");

  return {
    status: issues.length === 0 ? "pass" : "warn",
    title,
    title_length: title ? title.length : 0,
    meta_description: metaDescription,
    meta_description_length: metaDescription ? metaDescription.length : 0,
    h1_count: h1Matches.length,
    h1_first: h1Matches[0] ?? null,
    canonical: canonicalMatch ? canonicalMatch[1] : null,
    hreflang_count: hreflangCount,
    has_viewport: hasViewport,
    trust_links: trustLinks,
    issues,
  };
}

// ── staging / test subdomain exposure ────────────────────────────────────────

export function tokenSet(text) {
  return new Set(
    (text ?? "")
      .toLowerCase()
      .replace(/<[^>]+>/g, " ")
      .split(/[^a-z0-9一-龥]+/)
      .filter((t) => t.length > 1)
  );
}

export function jaccardSimilarity(a, b) {
  if (a.size === 0 || b.size === 0) return null;
  let intersection = 0;
  for (const tok of a) if (b.has(tok)) intersection += 1;
  const union = a.size + b.size - intersection;
  return union === 0 ? null : intersection / union;
}

async function probeStagingHost(prefix, rootHost, timeoutMs, prodTokens) {
  const host = `${prefix}.${rootHost}`;
  const res = await safeFetch(`https://${host}`, { timeoutMs, redirect: "manual" });

  if (res.error) return { host, reachable: false };
  if (res.status !== 200) return { host, reachable: false, http_status: res.status };

  const noindex = /<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(res.text ?? "");
  const title = extractTitle(res.text);
  const similarity = prodTokens ? jaccardSimilarity(tokenSet(res.text), prodTokens) : null;

  return { host, reachable: true, http_status: 200, noindex, title, similarity };
}

async function checkStagingSubdomains(origin, timeoutMs, prodRes) {
  const rootHost = new URL(origin).hostname;
  const prodTokens = prodRes?.ok ? tokenSet(prodRes.text) : null;

  const probes = await Promise.all(
    STAGING_PREFIXES.map((p) => probeStagingHost(p, rootHost, timeoutMs, prodTokens))
  );
  const publicHosts = probes.filter((p) => p.reachable);

  if (publicHosts.length === 0) {
    return { status: "pass", checked_hosts: STAGING_PREFIXES.map((p) => `${p}.${rootHost}`), public_hosts: [], detail: "No public staging/test subdomain detected." };
  }

  if (publicHosts.every((h) => h.noindex)) {
    return {
      status: "pass",
      checked_hosts: STAGING_PREFIXES.map((p) => `${p}.${rootHost}`),
      public_hosts: publicHosts.map((h) => h.host),
      detail: "Public staging host(s) found but all carry a noindex tag.",
    };
  }

  const highSimilarity = publicHosts.filter((h) => h.similarity !== null && h.similarity >= 0.6);
  const unknownSimilarity = publicHosts.filter((h) => h.similarity === null);

  if (highSimilarity.length > 0) {
    return {
      status: "fail",
      checked_hosts: STAGING_PREFIXES.map((p) => `${p}.${rootHost}`),
      public_hosts: publicHosts.map((h) => h.host),
      similar_hosts: highSimilarity.map((h) => h.host),
      detail: `${highSimilarity.map((h) => h.host).join(", ")} is publicly accessible, unprotected, and closely mirrors production content.`,
    };
  }

  return {
    status: "warn",
    checked_hosts: STAGING_PREFIXES.map((p) => `${p}.${rootHost}`),
    public_hosts: publicHosts.map((h) => h.host),
    detail: unknownSimilarity.length
      ? `${unknownSimilarity.map((h) => h.host).join(", ")} is publicly accessible; similarity to production could not be confirmed (production page fetch failed or returned no content).`
      : "Public staging host(s) found but content similarity to production is low — likely a genuinely separate site, confirm manually.",
  };
}

// ── CLI ───────────────────────────────────────────────────────────────────────

function getArg(args, flag, fallback) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : fallback;
}

export async function runSiteSignals(origin, { timeoutMs = 10_000 } = {}) {
  const [robotsFull, prodRes, llms_txt] = await Promise.all([
    checkRobots(origin, timeoutMs),
    safeFetch(origin, { timeoutMs }),
    checkLlmsTxt(origin, timeoutMs),
  ]);
  const { raw_text, ...robots } = robotsFull;
  const ai_crawlers = raw_text !== null ? auditAiCrawlers(raw_text) : { status: "error", blocked_search_bots: [], detail: "robots.txt unavailable", crawlers: {} };
  const [sitemap, staging_subdomains] = await Promise.all([
    checkSitemap(origin, robots.sitemap_directive, timeoutMs),
    checkStagingSubdomains(origin, timeoutMs, prodRes),
  ]);
  const on_page = prodRes.ok
    ? extractOnPageSignals(prodRes.text)
    : { status: "error", detail: prodRes.error ?? `HTTP ${prodRes.status}`, issues: ["homepage unreachable"] };

  return { origin, robots, ai_crawlers, llms_txt, sitemap, on_page, staging_subdomains };
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  const origin = args[0];
  const timeoutMs = Number(getArg(args, "--timeout", "10000"));

  if (!origin) {
    process.stderr.write("Usage: check-site-signals.mjs <origin-url> [--timeout <ms>]\n");
    process.exit(1);
  }

  const result = await runSiteSignals(origin, { timeoutMs });
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
}
