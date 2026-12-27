import { NextResponse } from "next/server";
import { getOrderPulse, getOrderView } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = new URL(req.url).searchParams;
  const view = await (q.has("pulse") ? getOrderPulse : getOrderView)(id, q.get("t"));
  if (!view) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  return NextResponse.json(view);
}
