import { NextResponse, type NextRequest } from "next/server";

/**
 * A quick first gate for the admin portal: no session cookie, straight to sign-in.
 * It only checks that the cookie exists. Every page and API route still checks the
 * session itself against the database, so this is never the only lock.
 */
export function proxy(request: NextRequest) {
  const signedOut = !request.cookies.has("hawi_staff");
  const isSignIn = request.nextUrl.pathname === "/admin/sign-in";
  const res =
    signedOut && !isSignIn ? NextResponse.redirect(new URL("/admin/sign-in", request.url)) : NextResponse.next();
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
