import {readFileSync} from "node:fs";
import {percentile} from "./analyze-csv.mjs";
import {isMain} from "./is-main.mjs";

function timestamp(input) {
  const ms = Date.parse(input);
  if (typeof input !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(input)
      || !Number.isFinite(ms) || new Date(ms).toISOString().slice(0,19) !== input.slice(0,19)) {
    throw Error("Expected a valid UTC timestamp ending in Z");
  }
  return ms;
}

function median(values) {
  return values.length ? percentile(values.sort((a,b) => a-b), 0.5) : null;
}

const validName = value => typeof value === "string" && value.length && value === value.trim();

export function analyzeActivation({asOf,windowHours,steps,events}) {
  const cutoff = timestamp(asOf);
  if (!Number.isFinite(windowHours) || windowHours <= 0 || !Number.isSafeInteger(windowHours*3600000))
    throw Error("Invalid windowHours");
  if (!Array.isArray(steps) || steps.length < 2 || !steps.every(validName) || new Set(steps).size !== steps.length)
    throw Error("Expected distinct signup, optional intermediate steps and value event");
  if (!Array.isArray(events)) throw Error("Expected events array");

  const histories = new Map();
  for (const {userId,event,at} of events) {
    const time = timestamp(at);
    if (!validName(userId) || !validName(event) || time > cutoff) throw Error("Invalid event or event after asOf");
    if (!steps.includes(event)) continue;
    if (!histories.has(userId)) histories.set(userId,[]);
    histories.get(userId).push({event,time});
  }

  const durations = steps.map(() => []);
  const timesToValue = [];
  let registered = 0;
  for (const history of histories.values()) {
    history.sort((a,b) => a.time-b.time);
    const start = history.findIndex(row => row.event === steps[0]);
    if (start < 0) continue;
    registered++;
    const signup = history[start].time;
    const deadline = signup + windowHours*3600000;
    if (deadline > cutoff) continue;
    let next = 0, previous = signup, activated = false;
    for (let i = start; i < history.length; i++) {
      const {event,time} = history[i];
      if (time > deadline) break;
      // A user may reach value without completing the guided path.
      if (!activated && event === steps.at(-1)) {
        timesToValue.push((time-signup)/60000);
        activated = true;
      }
      if (event === steps[next]) {
        durations[next].push((time-previous)/60000);
        previous = time;
        next++;
      }
    }
  }
  if (!registered) throw Error("No registration events found");
  const mature = durations[0].length;
  const activated = timesToValue.length;
  const funnel = steps.map((event,i) => {
    const previous = i ? durations[i-1].length : mature;
    const reached = durations[i].length;
    const lost = previous-reached;
    return {event,reached,lost,lossRate:previous ? lost/previous : null,medianStepMinutes:median(durations[i])};
  });
  return {asOf,windowHours,registered,mature,pending:registered-mature,activated,
    activationRate:mature ? activated/mature : null,medianMinutesToValue:median(timesToValue),funnel};
}

if (isMain(import.meta.url)) {
  try {
    if (!process.argv[2]) throw Error("Usage: node activation.mjs events.json");
    console.log(JSON.stringify(analyzeActivation(JSON.parse(readFileSync(process.argv[2],"utf8"))),null,2));
  } catch (error) {
    console.error("[activation]",error.message);
    process.exitCode = 1;
  }
}
