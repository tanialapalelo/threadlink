import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "@/lib/security";

// Every page gets its own nonce, so a script that somebody manages to put into
// a page does not run. Next.js reads it from the request and adds it to its own.
export function proxy(request: NextRequest) {
  const policy = contentSecurityPolicy(btoa(crypto.randomUUID()), process.env.NODE_ENV === "development");
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  // Pages only: the API sets its own, and files need none.
  matcher: ["/((?!api/|_next/static|_next/image|icons/|sw.js|manifest.webmanifest|icon.svg|apple-icon.png).*)"],
};
