import { basename, dirname } from "node:path";
import { runContract } from "./skill-contract.mjs";

const args = process.argv.slice(2);
runContract(args.length ? args : [basename(dirname(process.argv[1]))]);
