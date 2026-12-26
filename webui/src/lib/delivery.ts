import path from "path";
import { ownerFor, finishDelivery } from "../../../scripts/skill-contract.mjs";
import { campaignDirFor, savedGrowthMode } from "./campaigns";

export function checkCampaignText(slug: string, file: string, text: string, mode?: string) {
  const dir = campaignDirFor(slug);
  const skill = ownerFor(file);
  if (!dir || !skill) throw new Error("战役或交付路径未登记");
  mode ??= savedGrowthMode(slug, file);
  return finishDelivery(skill, `campaigns/${slug}/${file}`, text, mode, path.dirname(path.join(dir, file)));
}
