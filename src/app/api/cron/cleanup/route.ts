import { NextResponse } from "next/server";
import { tidy } from "@/lib/cleanup";

export const maxDuration = 60;

// Once a night from Vercel (vercel.json), as a backup for /api/cron/tidy.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await tidy());
}
