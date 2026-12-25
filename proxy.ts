import { NextRequest, NextResponse } from "next/server";

// One demo login for the whole site, including the API route.
export function proxy(req: NextRequest) {
  const { APP_USER, APP_PASSWORD } = process.env;
  const expected = "Basic " + btoa(`${APP_USER}:${APP_PASSWORD}`);
  if (APP_USER && APP_PASSWORD && req.headers.get("authorization") === expected) return NextResponse.next();
  return new NextResponse("Login required", { status: 401, headers: { "WWW-Authenticate": "Basic" } });
}
