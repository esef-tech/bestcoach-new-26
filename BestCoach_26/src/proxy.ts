import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

const MAX_SESSION_COOKIE_SIZE = 8192;
const TLP_PAGES = ["/shop", "/loyalty"];
const TLP_AUTH_REQUIRED_PAGES = ["/loyalty"];
const SESSION_COOKIE_NAMES = [
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
];

export default async function proxy(req: NextRequest) {
  const oversizedCookie = SESSION_COOKIE_NAMES.find(
    (name) =>
      (req.cookies.get(name)?.value.length ?? 0) > MAX_SESSION_COOKIE_SIZE
  );

  if (oversizedCookie) {
    const response = NextResponse.redirect(
      new URL("/signin?session=reset", req.url)
    );
    SESSION_COOKIE_NAMES.forEach((name) => response.cookies.delete(name));
    return response;
  }

  const token = await getToken({
    req,
    secret: process.env.NEXTAUTH_SECRET,
  });
  const { pathname } = req.nextUrl;

  const isTlpPage = TLP_PAGES.some(
    (page) => pathname === page || pathname.startsWith(`${page}/`)
  );
  const isTlpAuthRequiredPage = TLP_AUTH_REQUIRED_PAGES.some(
    (page) => pathname === page || pathname.startsWith(`${page}/`)
  );
  const isTlpMemberAllowedPage = pathname === "/" || isTlpPage;

  if (token?.role === "TLP_MEMBER" && !isTlpMemberAllowedPage) {
    const url = req.nextUrl.clone();
    url.pathname = "/loyalty";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (!token && isTlpAuthRequiredPage) {
    const url = req.nextUrl.clone();
    url.pathname = "/signin/tlp";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Run on all page requests except Next.js internals, API routes and
  // static files.
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|mp4|webm|js|css|map|woff|woff2|ttf)$).*)",
  ],
};