import { listCampaigns, readBrandMemory } from "@/lib/campaigns";
import { DashboardClient } from "@/components/dashboard/dashboard-client";

export const dynamic = "force-dynamic";

export default function DashboardPage() {
  const campaigns = listCampaigns();
  const memory = readBrandMemory();

  return (
    <DashboardClient
      campaigns={campaigns}
      memoryUpdatedAt={memory.exists ? memory.updatedAt : null}
    />
  );
}
