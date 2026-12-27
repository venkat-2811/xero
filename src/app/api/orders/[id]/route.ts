import { NextResponse } from "next/server";
import { getOrderView } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = await getOrderView(id, new URL(req.url).searchParams.get("t"));
  if (!view) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  return NextResponse.json(view);
}
