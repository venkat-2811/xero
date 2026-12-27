import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// Keeps the shop owner's login fresh on /owner pages.
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );
  // Checks the login's signature right here instead of asking Supabase on every page, and renews it when it's
  // about to expire. Admin pages do the strict check themselves (requireAdmin).
  await supabase.auth.getClaims();
  return response;
}

// Skip pages the browser is only preparing in advance
export const config = {
  matcher: [
    { source: "/owner/:path*", missing: [{ type: "header", key: "next-router-prefetch" }] },
    { source: "/admin/:path*", missing: [{ type: "header", key: "next-router-prefetch" }] },
  ],
};
