import { listCampaigns } from "@/lib/campaigns";
import { DashboardClient } from "@/components/dashboard/dashboard-client";

export const dynamic = "force-dynamic";

export default function DashboardPage() {
  const campaigns = listCampaigns();

  return <DashboardClient campaigns={campaigns} />;
}
