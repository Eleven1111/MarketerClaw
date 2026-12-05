import { NextResponse } from "next/server";
import { readBrandMemory } from "@/lib/campaigns";

export const dynamic = "force-dynamic";

export function GET() {
  const memory = readBrandMemory();
  return NextResponse.json(memory);
}
