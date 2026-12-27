// Normally public/sw.js answers this on the phone and the files never leave it.
// This runs only if the phone's background script isn't active yet; the files are not read or kept.
export async function POST(req: Request) {
  return Response.redirect(new URL("/share?empty=1", req.url), 303);
}
export async function GET(req: Request) {
  return Response.redirect(new URL("/share", req.url), 303);
}
