import { wilson95 } from "../scripts/calc-marketing.mjs";
import { randomInt, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { isMain } from "../scripts/is-main.mjs";
import { dispatchRequest } from "../scripts/skill-registry.mjs";

const groups = ["none", "current", "candidate"];
const kinds = ["ordinary", "missing", "data", "compliance"];
const pairs = [[0, 1], [0, 2], [1, 2]].map(pair => pair.map(i => groups[i]));
const rows = readFileSync(new URL("cases.tsv", import.meta.url), "utf8").trim().split("\n").slice(1);
export function cases(split = "daily") {
  if (!["daily", "dev", "release"].includes(split)) throw Error("Use daily, dev or release");
  return rows.flatMap((row, i) => {
    const [name, file, ...tasks] = row.split("\t");
    return tasks.map((prompt, j) => {
      const offset = (j - i + 100) % 4;
      const set = offset === 3 || (i >= 20 && offset === 2) ? "holdout" : i < 20 && offset === 0 ? "daily" : "dev";
      return { id: name + "-" + kinds[j], skill: "mc-" + name, file: file === "-" ? null : file, prompt, set };
    });
  }).filter(c => split === "release" || c.set === "daily" || (split === "dev" && c.set === "dev"));
}

export function route(tasks, dispatch) {
  const scores = {};
  for (const { skill, prompt } of tasks) {
    const count = scores[skill] ??= { hits: 0, total: 0 };
    count.total++;
    if (dispatch(prompt).skill === skill) count.hits++;
  }
  return { hits: Object.values(scores).reduce((sum, row) => sum + row.hits, 0), total: tasks.length, scores };
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function blind(tasks, outputs) {
  const ballots = [], key = {}, paths = [];
  for (const { id, prompt, file } of tasks) {
    for (const group of groups) {
      const draft = outputs[id]?.[group];
      if (typeof draft?.text !== "string") throw Error("Missing draft: " + id + "/" + group);
      if (file) paths.push({ id, group, correct: draft.path === "campaigns/trial/" + file });
    }
    for (const pair of pairs) {
      const token = randomUUID();
      const [left, right] = shuffle([...pair]);
      key[token] = { id, left, right, pair: pair.join("/") };
      ballots.push({ token, prompt, left: outputs[id][left].text, right: outputs[id][right].text });
    }
  }
  shuffle(ballots);
  return { ballots, secret: { key, paths, calibration: ballots.slice(0, 20).map(b => b.token) } };
}

export function summarize({ key, paths, calibration }, votes, human = {}) {
  const valid = vote => ["left", "right", "tie"].includes(vote);
  const content = {};
  for (const [token, row] of Object.entries(key)) {
    if (!valid(votes[token])) throw Error("Missing or invalid vote: " + token);
    const counts = content[row.pair] ??= { wins: 0, losses: 0, ties: 0 };
    if (votes[token] === "tie") counts.ties++;
    else if (row[votes[token]] === row.pair.split("/")[0]) counts.wins++;
    else counts.losses++;
  }
  for (const counts of Object.values(content)) {
    const n = counts.wins + counts.losses;
    counts.rate = n ? counts.wins / n : null;
    counts.wilson95 = wilson95(counts.wins, n);
  }
  const path = {};
  for (const { group, correct } of paths) {
    const counts = path[group] ??= { correct: 0, total: 0 };
    counts.total++;
    if (correct) counts.correct++;
  }
  const calibrated = calibration.filter(token => valid(human[token]));
  const agreement = calibrated.length ? calibrated.filter(token => votes[token] === human[token]).length / calibrated.length : null;
  return { path, content, calibration: { n: calibrated.length, agreement, modelOnlyAllowed: calibrated.length >= 20 && agreement >= 0.8 } };
}

if (isMain(import.meta.url)) {
  const [command, arg, input, extra] = process.argv.slice(2);
  const read = file => JSON.parse(readFileSync(file, "utf8"));
  const print = value => console.log(JSON.stringify(value, null, 2));
  if (command === "prompts") print(cases(arg).map(({ id, prompt }) => ({ id, prompt })));
  else if (command === "route") {
    const tasks = cases(arg);
    const baseline = execFileSync("git", ["show", "7eb92e6:scripts/skill-registry.mjs"], { cwd: new URL("../", import.meta.url) });
    const old = await import("data:text/javascript;base64," + baseline.toString("base64"));
    print({ baseline: route(tasks, old.dispatchRequest), current: route(tasks, dispatchRequest) });
  } else if (command === "blind" && extra) {
    const { ballots, secret } = blind(cases(arg), read(input));
    writeFileSync(extra, JSON.stringify(secret), { flag: "wx", mode: 0o600 });
    print(ballots);
  } else if (command === "score") print(summarize(read(arg), read(input), extra ? read(extra) : {}));
  else throw Error("See evals/README.md for prompts, route, blind and score");
}
