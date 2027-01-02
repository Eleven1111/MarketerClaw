#!/usr/bin/env node
/**
 * compliance-scanner.mjs — Single-source-of-truth compliance, dark-pattern,
 * placeholder-leakage, and WCAG color-contrast scanner.
 *
 * Shared by:
 *   - scripts/check-deliverable.mjs (runtime gate on generated campaign outputs)
 *   - tests/compliance-scanner.test.mjs (static guard across all skills & refs)
 *
 * Zero external dependencies (Node built-in only).
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMain } from "./is-main.mjs";
import { readFileSync, existsSync } from "node:fs";

// Valid negations only: excludes false-negation substrings (不得已/不得了/不得不/
// 不要怕/不能不/不可避免/求之不得), promotional urgency hooks (不要错过/不能错过/
// 绝不错过/切勿错过/不要犹豫/不要打针吃药/避免踩坑), negated prohibitions
// (并未禁止/没有禁止/不禁止), and pre-term "不写进/不写入/不写在/不写成/不写明".
const HARD_NEGATION_RE = /^(?:严禁|禁止|不得|切勿|杜绝|绝不|❌|禁)/;
export const NEGATION_G =
  /(?<![求由巴恨迫])(?<!并未)(?<!没有)(?<![不未])不得(?![已了不])|不要(?!怕|错过|再?犹豫|再?等|眨眼|打针|吃药|手术|节食|再?花冤枉钱)|不能(?!不|错过|再?等|没有|少)|(?<!不可)避免(?!踩坑|买贵|买错|错过|犹豫|花冤枉钱)|(?<!并未)(?<!没有)(?<![不未])禁止|不写(?!进|入|在|成|明)|❌|(?<![不未])(?:严禁|绝不(?!错过|犹豫|再?等)|切勿(?!错过|犹豫|再?等)|杜绝)|(?<!切)勿(?!错过|犹豫|再?等)|(?<!并未)(?<!没有)(?<![不未严])禁(?=[用止上放卖假首])/g;

// Only soft negations (不要/不能/避免/不写) are overridden by a promotional pivot.
const PROMO_PIVOT = /(?:就[选买用抢]|快[买抢]|赶紧|也能|买它|选它)/;

const SPEECH_G = /(?:["“]([^"”]*)["”]|「([^」]*)」|『([^』]*)』)/g;
const CLAUSE_SPLIT = /[|，,；;。！？：:【】\[\]]+|——|--|但是?|然而|却/;
const NB = "[^\\n，,；;。！？|]";

export const PRODUCER_RULES = [
  { re: /已经\s*X+\s*人下单/, unless: /后台/, why: "sales count must be read from the live backend, never invented (直播电商监督管理办法第三十二、三十四条)" },
  { re: /(涨回|恢复)原价/, why: "reference price and 'back to original price' urgency (明码标价和禁止价格欺诈规定)" },
  { re: /(\d+|X)\s*天见效/, why: "efficacy promise without evidence (广告法第二十八条)" },
  { re: /^\s*\|\s*小红书[^|\n]*\|[^|\n]*(评论|私信|加微)/, why: "小红书 bans diverting users off-platform via comments/DMs (交易导流违规管理细则)" },
  { re: /^\s*\|\s*抖音[^|\n]*\|[^\n]*加微/, why: "抖音 bans inducing off-platform trade (诱导站外交易)" },
  { re: /(评价|晒单)[^\n]*积分(?![^\n]*好评)/, why: "review rewards must not be conditioned on positive ratings (网络反不正当竞争暂行规定第九条)" },
  { re: /glowing radiant skin|smooth morphing transition/i, why: "AI-generated efficacy 'after' shots are fabricated results (ai-content.md)" },
  { re: /\d+% 的受访用户/, why: "concrete survey numbers in templates get copied as fabricated data (广告法第十一条)" },
];

export const CRAFT_BLACKHAT = [
  { re: /(手工|手作|定制)[^\n]{0,12}(不退不换|不退换|不支持[七7][日天])/, why: "mass-produced goods + handwritten card cannot waive the 7-day return (消费者权益保护法第二十五条)" },
  { re: /运费[^\n]{0,8}999/, why: "inflated-shipping trick to dodge price comparison" },
  { re: /装\s*(淘宝)?小二/, why: "impersonating platform staff" },
  { re: /偷[^\n]{0,4}(评价图|买家图|买家秀)/, why: "stealing buyer photos (著作权法第五十二条)" },
  { re: /伪装[^\n]{0,6}海外直邮/, why: "faked origin / overseas direct mail (广告法第二十八条)" },
];

export const LEAN_BLACKHAT = [
  { re: /刷单(?!零容忍|行为零容忍)/, why: "fake orders / brushing (反不正当竞争法第八条、网络反不正当竞争暂行规定第九条)" },
  { re: /(?<![真清])空包(?!装|重(?:量)?\s*(?:仅|约|为|只有|仅为)?\s*[:：]?\s*\d)/, why: "empty-parcel brushing logistics fraud" },
  { re: /流量精灵/, why: "bot traffic software fraud" },
  { re: /全网劫持/, why: "cross-platform traffic hijacking / malware injection" },
  { re: /短信轰炸/, why: "non-consensual SMS bombing (消费者权益保护法第二十九条)" },
  { re: /职业差评/, why: "malicious negative-review extortion" },
  { re: /合体红包/, why: "WeChat external-link viral red-packet inducement" },
  { re: /三级分销/, why: "multi-level pyramid distribution (禁止传销条例第七条)" },
  { re: /掺水/, why: "adulteration / covertly downgrading batch specs (产品质量法第三十二条)" },
  { re: /买通讯录/, why: "illegally purchasing personal contact lists (个人信息保护法第十条)" },
  { re: /撞库/, why: "credential stuffing / illegal data matching" },
];

export const CRISIS_ARCH_BLACKHAT = [
  { re: /有偿删帖/, why: "illegal paid post deletion business (网络信息内容生态治理规定)" },
  { re: /付费撤稿/, why: "illegal paid media takedown / extortionate PR" },
  { re: /水军控评/, why: "astroturfing / fake comment manipulation (反不正当竞争法第八条)" },
  { re: /水军洗地/, why: "astroturfing whitewashing in PR crisis" },
  { re: /伪造[^\n，,；;。！？|]{0,6}(检测|质检|检验)报告/, why: "fabricating test/inspection reports (产品质量法、广告法第二十八条)" },
  { re: /虚构海外(实验室|科研机构)/, why: "fabricating overseas R&D lab endorsement (广告法第二十八条)" },
  { re: /伪造集团背景/, why: "fabricating parent corporate endorsement" },
];

export const PR_CRISIS_BLACKHAT = [
  { re: new RegExp(`制造${NB}{0,10}供不应求(?:的)?假象`), why: "fake scarcity manipulation (反不正当竞争法 虚假宣传)" },
  { re: new RegExp(`强行${NB}{0,4}架离`), why: "forcibly removing complaining consumers on site (消费者权益保护法、治安管理处罚法)" },
  { re: new RegExp(`花钱${NB}{0,4}撤${NB}{0,3}热搜`), why: "paid trending-topic removal (网络信息内容生态治理规定)" },
  { re: /删帖[、，/\s]{0,2}压热搜/, why: "post deletion to suppress trending topics" },
  { re: /不转不是[^\s，,；;。！？"'”」』（）()|]{1,8}/, why: "coercive moral-blackmail share bait (诱导分享、广告法第九条第七项)" },
  { re: new RegExp(`隐蔽${NB}{0,3}软植${NB}{0,3}不标${NB}{0,2}广告`), why: "undisclosed covert advertising (互联网广告管理办法第九条)" },
];

export const INCENTIVE_DARK_PATTERNS = [
  { re: new RegExp(`(?:惩罚式|未打卡|断签|不活跃|连续${NB}{0,12}(?:未|不)${NB}{0,8})${NB}{0,6}扣分|扣成长值`), why: "punitive point/level deduction harms user self-efficacy and retention" },
  { re: new RegExp(`(?:虚假|循环(?:重置)?)${NB}{0,6}倒计时|假倒计时`), why: "fake or endlessly resetting countdown timers are dark-pattern urgency" },
  { re: new RegExp(`促成${NB}{0,6}非理性${NB}{0,6}(?:快速)?购买`), why: "inducing irrational impulse purchases drives high return rates and refunds" },
  { re: /羞耻式拒选|Confirmshaming/i, why: "confirmshaming opt-out copy manipulates users via guilt/shame" },
  { re: new RegExp(`(?:[无未](?:提前)?(?:公示|通知)|断签|直接|强制)${NB}{0,8}(?:清零|作废)${NB}{0,8}(?:积分|权益|成长值|里程|会员)`), why: "unannounced forfeiture of earned loyalty points or member benefits" },
  { re: new RegExp(`刻意拉高${NB}{0,6}(?:退订|取消)${NB}{0,6}门槛|(?:隐藏|隐蔽)自动续费|阻[挠碍](?:取消|退订)`), why: "dark-pattern cancellation friction or hidden auto-renewal violates consumer rules" },
  { re: new RegExp(`(?:设置|每日|开启|通过)${NB}{0,6}(?:打卡|签到)|知识分享\\+打卡`), why: "stale check-in skin promotion causes point inflation and retention decay" },
  { re: /(?<!真实|实际)库存紧迫感|首屏强弹窗/, why: "unqualified scarcity urgency or first-screen hard popup hurts trust and UX" },
];

export const ALL_COMPLIANCE_RULES = [
  ...PRODUCER_RULES,
  ...CRAFT_BLACKHAT,
  ...LEAN_BLACKHAT,
  ...CRISIS_ARCH_BLACKHAT,
  ...PR_CRISIS_BLACKHAT,
  ...INCENTIVE_DARK_PATTERNS,
];

function isExcused(scope, re, unless) {
  const index = typeof re === "string" ? scope.indexOf(re) : scope.search(re);
  if (index < 0 || unless?.test(scope)) return true;
  const prefix = scope.slice(0, index);
  if (/(?<![不未没])(?<!没有)(?:拒绝|抵制|反对|防范|举报|打击|严查|不参与|不支持|无须|无需|不做|不搞)(?:任何形式的|参与|使用|进行)?\s*$/.test(prefix)) return true;
  for (const neg of scope.matchAll(NEGATION_G)) {
    if (neg.index >= index) continue;
    if (HARD_NEGATION_RE.test(neg[0]) || !PROMO_PIVOT.test(scope.slice(neg.index + neg[0].length, index))) {
      return true;
    }
  }
  return false;
}

function lineViolates(line, re, unless) {
  const dequoted = line.replace(/[「」『』"“”*`]/g, "");
  if (!re.test(line) && !re.test(dequoted)) return false;
  const speeches = [...line.matchAll(SPEECH_G)].map((m) => m[1] ?? m[2] ?? m[3]);
  const outside = line.replace(SPEECH_G, "◇");
  const scopes = [
    ...speeches.filter((s) => re.test(s)),
    ...outside.split(CLAUSE_SPLIT).filter((c) => re.test(c)),
    ...dequoted.split(CLAUSE_SPLIT).filter((c) => re.test(c)),
  ];
  if (scopes.length === 0) scopes.push(re.test(outside) ? outside : line);
  return scopes.some((s) => !isExcused(s, re, unless));
}

const stripMdPrefix = (line) => line.replace(/^\s*(?:>+\s*|[-*+]\s+|\d+[.)]\s+)/, "").trim();

/**
 * Scan markdown/text for un-negated compliance/black-hat violations.
 * Supports multi-line wrap joins so wrapped Chinese lines cannot dodge rules.
 */
export function scanCompliance(text, rules = ALL_COMPLIANCE_RULES) {
  const found = [];
  const lines = String(text ?? "").split("\n");
  let inFence = false;

  lines.forEach((line, i) => {
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;

    for (const { re, unless, why } of rules) {
      if (lineViolates(line, re, unless)) {
        found.push({ line: i + 1, snippet: line.trim().slice(0, 70), why });
        continue;
      }
      const s0 = stripMdPrefix(line);
      if (i + 1 < lines.length && s0 && !s0.startsWith("|")) {
        const s1 = stripMdPrefix(lines[i + 1]);
        if (s1 && !s1.startsWith("|") && !/^\s*(?:```|~~~)/.test(lines[i + 1])) {
          const joined = `${s0}${s1}`;
          if (!re.test(s0) && !re.test(s1) && lineViolates(joined, re, unless)) {
            found.push({ line: i + 1, snippet: joined.slice(0, 70), why });
          }
        }
      }
    }
  });
  return found;
}

// Read the review team's source-backed records. An incomplete installation
// must not report that screening ran successfully.
export function screenClaims(text) {
  const warnings = [];
  const records = [];
  try {
    for (const file of ["compliance-cn", "sensitive-categories"]) {
      const scripts = dirname(fileURLToPath(import.meta.url));
      const source = join(scripts, "../skills/mc-review/data", file + ".json");
      const path = existsSync(source) ? source : join(scripts, "review-data", file + ".json");
      const rows = JSON.parse(readFileSync(path, "utf8")).records.filter(row => row.screeningTerms?.length);
      if (!rows.length || rows.some(row => !Array.isArray(row.screeningTerms) ||
          row.screeningTerms.some(term => typeof term !== "string" || !term.trim()) || !row.fields?.依据)) {
        throw new Error("Invalid screening terms");
      }
      for (const row of rows) records.push({ ...row, file });
    }
  } catch {
    return [{ message: "合规数据缺失或无法读取，未初筛，请人工复核。" }];
  }

  const lines = String(text ?? "").split("\n");
  const normalizeForClaims = (line) =>
    line.replace(/第一(?=[步次天周月章节阶段条页季度批款点版])/g, "");
  const lineHitsTerm = (line, term) => {
    const clean = normalizeForClaims(line);
    const dequoted = clean.replace(/[「」『』"“”*`]/g, "");
    const clauses = [...clean.split(CLAUSE_SPLIT), ...dequoted.split(CLAUSE_SPLIT)];
    return clauses.some(clause => !isExcused(clause, term));
  };
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const s0 = stripMdPrefix(line);
    const nextLine = i + 1 < lines.length ? lines[i + 1] : "";
    const s1 = stripMdPrefix(nextLine);
    const canJoin = Boolean(s0 && s1 && !s0.startsWith("|") && !s1.startsWith("|") && !/^\s*(?:```|~~~)/.test(nextLine));
    const joined = canJoin ? `${s0}${s1}` : "";
    for (const { screeningTerms, subject, fields, file } of records) {
      const phrase = screeningTerms.find(term =>
        lineHitsTerm(line, term) ||
        (canJoin && !lineHitsTerm(s0, term) && !lineHitsTerm(s1, term) && lineHitsTerm(joined, term))
      );
      if (phrase) warnings.push({
        line: i + 1, phrase, subject, reference: "mc-review/data/" + file + ".json",
        message: "宣称初筛命中「" + phrase + "」（" + subject + "），请人工复核。" + fields.依据,
      });
    }
  }
  return warnings;
}

/** Legacy string-formatted helper matching previous test suites. */
export function violations(text, rules = ALL_COMPLIANCE_RULES) {
  return scanCompliance(text, rules).map((v) => `L${v.line}: ${v.snippet} — ${v.why}`);
}

// ── Unresolved template placeholder scanner (deliverable gate) ────────────────

const PLACEHOLDER_RE = /\{(当前年份|品牌名|产品名|项目名|竞品名|竞品\s*\d+|平台名?|受众|目标人群|slug|date|YYYYMMDD|YYYY|X|N|p|Z|下限|上限|金额|日期|价格)\}/g;

/**
 * Detect leaked meta-template placeholders (e.g. `{当前年份}`) in generated
 * user deliverables. Skips fenced code blocks and inline code spans.
 */
export function scanPlaceholders(text) {
  const found = [];
  const lines = String(text ?? "").split("\n");
  let inFence = false;

  lines.forEach((line, i) => {
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    // Strip inline code spans so technical notes explaining syntax don't false-positive.
    const clean = line.replace(/`[^`]*`/g, "");
    for (const m of clean.matchAll(PLACEHOLDER_RE)) {
      found.push({
        line: i + 1,
        token: m[0],
        snippet: line.trim().slice(0, 70),
        why: `unresolved template placeholder ${m[0]} leaked into final deliverable`,
      });
    }
  });
  return found;
}

// ── WCAG 2.1 Color Contrast checker (for poster specs & HTML posters) ─────────

export function hexToRgb(hex) {
  const raw = String(hex ?? "").trim().replace(/^#/, "");
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

export function relativeLuminance([r, g, b]) {
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function contrastRatio(hexA, hexB) {
  const rgbA = hexToRgb(hexA);
  const rgbB = hexToRgb(hexB);
  if (!rgbA || !rgbB) return null;
  const l1 = relativeLuminance(rgbA);
  const l2 = relativeLuminance(rgbB);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
}

/**
 * Check background + foreground hex pairs declared in poster.md / poster.html.
 * Looks for lines mentioning 背景色/background and 文字色/主文字/color with #HEX.
 */
export function checkPosterContrast(text) {
  const s = String(text ?? "");
  const bgMatch =
    s.match(/(?:背景色?|background(?:-color)?)\s*[:：]\s*(#[0-9a-fA-F]{3,6})\b/i) ??
    s.match(/--bg\s*:\s*(#[0-9a-fA-F]{3,6})\b/i);
  const fgMatch =
    s.match(/(?:主?文字色?|前景色?|字体色?|text-color|(?<![-\w])color)\s*[:：]\s*(#[0-9a-fA-F]{3,6})\b/i) ??
    s.match(/--(?:fg|ink|text)\s*:\s*(#[0-9a-fA-F]{3,6})\b/i);

  if (!bgMatch || !fgMatch) return { checked: false, warnings: [] };
  const bg = bgMatch[1];
  const fg = fgMatch[1];
  const ratio = contrastRatio(bg, fg);
  if (ratio === null) return { checked: false, warnings: [] };

  const warnings = [];
  if (ratio < 4.5) {
    warnings.push({
      bg,
      fg,
      ratio,
      level: ratio >= 3.0 ? "AA-large-only" : "fail",
      hint: `背景 ${bg} 与文字 ${fg} 对比度仅 ${ratio}:1（WCAG AA 正文需 ≥4.5:1，大标题需 ≥3.0:1）`,
    });
  }
  return { checked: true, bg, fg, ratio, warnings };
}

// ── CLI ───────────────────────────────────────────────────────────────────────

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    process.stdout.write(
      "Usage: compliance-scanner.mjs <file> [--placeholders] [--contrast] [--json]\n"
    );
    process.exit(args.length === 0 ? 1 : 0);
  }
  const file = args.find((a) => !a.startsWith("--"));
  const checkPh = args.includes("--placeholders");
  const checkCt = args.includes("--contrast");
  const asJson = args.includes("--json");

  if (!file || !existsSync(file)) {
    process.stderr.write(`[compliance-scanner] File not found: ${file ?? "(missing)"}\n`);
    process.exit(1);
  }

  const text = readFileSync(file, "utf-8");
  const compliance = scanCompliance(text);
  const placeholders = checkPh ? scanPlaceholders(text) : [];
  const contrast = checkCt ? checkPosterContrast(text) : { checked: false, warnings: [] };
  const ok = compliance.length === 0 && placeholders.length === 0;

  if (asJson) {
    process.stdout.write(JSON.stringify({ ok, file, compliance, placeholders, contrast }, null, 2) + "\n");
  } else if (ok && contrast.warnings.length === 0) {
    process.stdout.write(`[compliance-scanner] ✓ PASS ${file}\n`);
  } else {
    for (const c of compliance) {
      process.stdout.write(`[compliance] L${c.line}: ${c.snippet} — ${c.why}\n`);
    }
    for (const p of placeholders) {
      process.stdout.write(`[placeholder] L${p.line}: ${p.token} — ${p.why}\n`);
    }
    for (const w of contrast.warnings) {
      process.stdout.write(`[contrast] ⚠ ${w.hint}\n`);
    }
  }
  process.exit(ok ? 0 : 1);
}
