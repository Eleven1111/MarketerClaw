import { NextRequest, NextResponse } from "next/server";

// The workbench can start a local CLI and spend API credits, and it has no login.
// Binding to 127.0.0.1 does not stop DNS rebinding: a hostile page can point its
// own domain at loopback, after which Origin and Host agree. Check Host itself.
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];

export function middleware(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").toLowerCase();
  const name = /^(\[[0-9a-f:.]+\]|[a-z0-9._-]+)(:\d+)?$/.exec(host)?.[1];
  const extra = (process.env.MC_ALLOWED_HOSTS ?? "")
    .split(",").map(item => item.trim().toLowerCase()).filter(Boolean);
  if (name && (LOOPBACK.includes(name) || extra.includes(name))) return NextResponse.next();
  return NextResponse.json(
    { error: "不允许的访问地址。请使用 http://127.0.0.1 打开，或在 MC_ALLOWED_HOSTS 中登记该主机名。" },
    { status: 403 },
  );
}
