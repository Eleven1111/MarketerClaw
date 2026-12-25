import path from "path";
import fs from "fs";
import { ownerFor, finishDelivery } from "../../../scripts/skill-contract.mjs";
import { readResearchData } from "../../../scripts/research.mjs";
import { campaignDirFor } from "./campaigns";

export function checkCampaignText(slug: string, file: string, text: string, mode?: string) {
  const dir = campaignDirFor(slug);
  const skill = ownerFor(file);
  if (!dir || !skill) throw new Error("战役或交付路径未登记");
  if (skill === "mc-research" && !mode) {
    const queriesPath = path.join(dir, "research", "queries.json");
    if (fs.existsSync(queriesPath)) {
      mode = readResearchData(dir, "queries").level;
    } else {
      const briefPath = path.join(dir, "brief.md");
      if (fs.existsSync(briefPath)) {
        const match = fs.readFileSync(briefPath, "utf8").match(/^> 研究档位 (standard|deep|exhaustive)$/m);
        if (match) mode = match[1];
      }
    }
  }
  return finishDelivery(skill, `campaigns/${slug}/${file}`, text, mode, path.dirname(path.join(dir, file)));
}
