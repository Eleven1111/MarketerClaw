import test from "node:test";
import assert from "node:assert/strict";
import {analyzeActivation} from "../scripts/activation.mjs";

const event = (userId, event, minutes) => ({userId, event, at: new Date(minutes*60000).toISOString()});
const sample = {
  asOf: event("a","end",2880).at, windowHours: 24, steps: ["signup","import","report"],
  events: [event("a","report",10),event("a","signup",0),event("a","import",1),
    event("a","report",20),event("a","signup",2000),event("b","signup",0),
    event("c","signup",2160),event("c","report",2200)]
};

test("first signup per user, exclude immature users even if already activated", () => {
  const result = analyzeActivation(sample);
  assert.deepEqual([result.registered,result.mature,result.pending,result.activated,result.activationRate],
    [3,2,1,1,0.5]);
  assert.equal(result.medianMinutesToValue,10);
  assert.deepEqual(result.funnel.map(s => [s.reached,s.lost,s.medianStepMinutes]),[[2,0,0],[1,1,1],[1,0,9]]);
});

test("value is independent of guided path, window inclusive, no pre-signup or late credit", () => {
  const result = analyzeActivation({...sample,events:[
    event("a","signup",1440),event("a","report",2880),event("b","report",2),
    event("b","signup",5),event("b","report",1446),event("c","signup",0),
    event("c","report",4),event("c","import",5)]});
  assert.equal(result.activated,2);
  assert.equal(result.medianMinutesToValue,722);
  assert.equal(result.funnel[2].reached,0);
  assert.equal(result.funnel[2].lost,1);
});

test("unobserved rates and durations are null", () => {
  const result = analyzeActivation({...sample,events:[event("a","signup",1441)]});
  assert.equal(result.activationRate,null);
  assert.equal(result.medianMinutesToValue,null);
  assert.equal(result.funnel[1].lossRate,null);
});

test("bad schema, invalid dates, missing registration and future records fail explicitly", () => {
  for (const patch of [{steps:["x","x"]},{steps:["x"]},{windowHours:0},{windowHours:"24"},
    {asOf:"2026-02-30T00:00:00Z"},{asOf:"2026-01-02"},{events:[event("","signup",0)]},
    {events:[event("a","report",1)]},{events:[event("a","signup",2881)]},
    {events:[event("a","signup",0),{userId:"a",event:"report",at:"bad"}]}]) {
    assert.throws(() => analyzeActivation({...sample,...patch}));
  }
});
