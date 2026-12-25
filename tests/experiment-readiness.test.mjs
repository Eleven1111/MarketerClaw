import { test } from "node:test";
import assert from "node:assert/strict";
import { calcAbTest, calcMdeSampleSize } from "../scripts/calc-marketing.mjs";

for (const input of [
  { n1: 99, c1: 5, n2: 100, c2: 25 },
  { n1: 100, c1: 25, n2: 99, c2: 5 },
  { n1: 100, c1: 5, n2: 100, c2: 24 },
]) {
  test(`low samples suppress apparent significance for ${JSON.stringify(input)}`, () => {
    const result = calcAbTest(input);
    assert.ok(result.p_value < result.alpha);
    assert.equal(result.significant, false);
    assert.match(result.verdict, /^INCONCLUSIVE: .*样本不足/);
  });
}

test("exactly 100 per arm and 30 total conversions allow significance testing", () => {
  const result = calcAbTest({ n1: 100, c1: 5, n2: 100, c2: 25 });
  assert.equal(result.significant, true);
  assert.match(result.verdict, /^SIGNIFICANT_WIN:/);
});

test("SRM takes precedence over insufficient sample size", () => {
  const result = calcAbTest({ n1: 10, c1: 0, n2: 100, c2: 20 });
  assert.equal(result.significant, false);
  assert.match(result.verdict, /^INVALID_SRM:/);
});

test("sample planning rejects impossible targets and unrepresentable counts", () => {
  for (const [baseline, mde] of [[0.8, 0.5], [0.5, 1], [0.1, 1e-15]]) {
    assert.throws(() => calcMdeSampleSize({baseline, mde}), /target|sample/i);
  }
});
