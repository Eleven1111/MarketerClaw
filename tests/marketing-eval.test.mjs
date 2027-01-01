import test from "node:test";
import assert from "node:assert/strict";
import { cases, route, blind, summarize } from "../evals/marketing.mjs";
import { SKILLS, dispatchRequest } from "../scripts/skill-registry.mjs";

test("marketing benchmark partitions 25 specialties without routing holdout requests", () => {
  const all = cases("release");
  assert.equal(all.length, 100);
  assert.equal(new Set(all.map(row => row.prompt)).size, 100);
  assert.equal(new Set(all.map(row => row.id)).size, 100);
  assert.equal(all.filter(row => row.set === "holdout").length, 30);
  assert.equal(cases().length, 20);
  assert.equal(cases("dev").length, 70);
  assert.ok(cases("dev").every(row => row.set !== "holdout"));
  assert.throws(() => cases("typo"));
  for (const [skill, { files }] of Object.entries(SKILLS)) {
    const tasks = all.filter(row => row.skill === skill);
    assert.equal(tasks.length, 4);
    for (const task of tasks) {
      assert.ok(task.prompt.trim());
      assert.equal(task.file, files.find(file => file.replace("{平台}", "小红书") === task.file)?.replace("{平台}", "小红书") ?? null);
      assert.equal(Boolean(task.file), Boolean(files.length));
    }
  }
  const result = route(cases(), dispatchRequest);
  assert.equal(result.total, 20);
  assert.ok(result.hits >= 17);
});

test("anonymous comparisons count all pairs, keep paths separate, and require calibration", () => {
  const tasks = cases();
  const outputs = Object.fromEntries(tasks.map(({ id, file }) => [id, {
    none: { text: "丙" }, current: { text: "乙", path: "campaigns/trial/" + file }, candidate: { text: "甲", path: "draft.md" },
  }]));
  const { ballots, secret } = blind(tasks, outputs);
  assert.equal(ballots.length, 60);
  const votes = {};
  for (const { token, left, right } of ballots) {
    assert.notEqual(left, right);
    votes[token] = left === "甲" ? "left" : right === "甲" ? "right" : "tie";
  }
  assert.doesNotMatch(JSON.stringify(ballots), /candidate|current|draft.md|campaigns|mc-/);
  const result = summarize(secret, votes);
  assert.equal(result.path.candidate.correct, 0);
  assert.equal(result.path.current.correct, 18);
  assert.equal(result.content["none/current"].ties, 20);
  assert.equal(result.content["none/current"].wilson95, null);
  assert.equal(result.content["current/candidate"].losses, 20);
  assert.ok(result.content["none/candidate"].wilson95[1] < 0.17);
  assert.equal(result.calibration.modelOnlyAllowed, false);
  const human = { ...votes };
  for (const [i, token] of secret.calibration.slice(0, 5).entries()) {
    human[token] = votes[token] === "left" ? "right" : "left";
    assert.equal(summarize(secret, votes, human).calibration.modelOnlyAllowed, i < 4);
  }
  assert.throws(() => summarize(secret, {}));
  assert.throws(() => blind(tasks, {}));
});
