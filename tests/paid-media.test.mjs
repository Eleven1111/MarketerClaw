import test from "node:test";
import assert from "node:assert/strict";
import { paidMedia } from "../scripts/paid-media.mjs";

const base = {price:200, contribution:80, profit:20};
test("paid-media separates marginal performance, zero conversions and holdout sizes", () => {
  const result = paidMedia({...base, spend:1000, orders:20, "next-spend":1500, "next-orders":24,
    "zero-visitors":300, audience:1000, holdout:0.2});
  assert.equal(result.breakEvenRoas, 2.5);
  assert.equal(result.maxCac, 60);
  assert.equal(result.marginalCac, 125);
  assert.equal(result.incrementalNet, -180);
  assert.equal(result.withinTarget, false);
  assert.ok(Math.abs(result.zeroConversionUpper95 - 0.009936)<1e-6);
  assert.deepEqual(result.allocation, {control:200, exposed:800});
});
test("paid-media never treats losses, empty arms or incomplete inputs as viable", () => {
  for (const args of [{spend:1}, {audience:10,holdout:0.001},{contribution:220},{"zero-visitors":0},{orders:-2}])
    assert.throws(()=>paidMedia({...base,...args}));
  assert.equal(paidMedia({...base,contribution:-5}).breakEvenRoas, null);
  const flat = paidMedia({...base,spend:100,orders:1,"next-spend":130,"next-orders":1});
  assert.equal(flat.marginalCac,null);
  assert.equal(flat.withinTarget,false);
});
