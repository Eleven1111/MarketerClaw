import { NextRequest, NextResponse } from "next/server";

// The workbench can start a local CLI and spend API credits, and it has no login.
// Binding to 127.0.0.1 does not stop DNS rebinding: a hostile page can point its
// own domain at loopback, after which Origin and Host agree. Check Host itself.
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];

export function middleware(request: NextRequest) {
  const allowed = new Set([...LOOPBACK, ...(process.env.MC_ALLOWED_HOSTS ?? "")
    .split(",").map(item => item.trim().toLowerCase()).filter(Boolean)]);
  function isAllowed(value: string) {
    const match = /^(\[[0-9a-f:.]+\]|[a-z0-9._-]+)(?::(\d{1,5}))?$/.exec(value.toLowerCase());
    return match && allowed.has(match[1]) &&
      (match[2] === undefined || (Number(match[2]) > 0 && Number(match[2]) <= 65535));
  }
  // A proxy may rewrite Host. Never use its forwarded value to override a rejected Host.
  const forwarded = request.headers.get("x-forwarded-host");
  if (isAllowed(request.headers.get("host") ?? "") && (forwarded === null || isAllowed(forwarded))) {
    return NextResponse.next();
  }
  return NextResponse.json(
    { error: "不允许的访问地址。请使用 http://127.0.0.1 打开，或在 MC_ALLOWED_HOSTS 中登记该主机名。" },
    { status: 403 },
  );
}
