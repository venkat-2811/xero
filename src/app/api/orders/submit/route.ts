import { NextResponse } from "next/server";
import { PDFDocument } from "pdf-lib";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadOrderForCustomer, paymentMethodsFor } from "@/lib/server-utils";
import { createOrder, payoutMode, razorpayKeyId } from "@/lib/razorpay";
import { findPrintService, parsePageRange, round2 } from "@/lib/pricing";
import { COMMISSION_PCT, type PaymentMethod } from "@/lib/config";
import { getPlanPeriods, istDate, isShopPaused, planOn } from "@/lib/billing";
import type { Service } from "@/lib/types";

export const maxDuration = 60;

type FileIn = {
  path: string;
  name: string;
  source_kind: "upload" | "photo" | "text" | "web" | "idcard";
  range: string;
  color: boolean;
  duplex: boolean;
  paper: "A4" | "A3";
  copies: number;
};

// Step 2: verify the uploaded files and work out the price on the server.
// Pay-at-counter / direct UPI orders join the queue straight away. Online orders join once paid.
export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return bad("Invalid request");

  const order = await loadOrderForCustomer(String(b.orderId ?? ""), String(b.token ?? ""));
  if (!order || order.status !== "draft") return bad("This order has expired. Please try again.", 410);

  const db = supabaseAdmin();
  const { data: shop } = await db.from("shops").select("*").eq("id", order.shop_id).single();
  const { data: svcRows } = await db.from("services").select("*").eq("shop_id", order.shop_id).eq("is_active", true);
  const services = ((svcRows ?? []) as Service[]).map((s) => ({ ...s, price: Number(s.price) }));
  if (!shop) return bad("Shop not found", 404);
  if (await isShopPaused(shop.id)) return bad("This shop isn't taking orders on Xero right now. Please ask at the counter.", 403);

  const source: "walkin" | "remote" = b.source === "walkin" ? "walkin" : "remote";
  if (source === "remote" && !shop.accepts_remote) return bad("This shop only takes orders inside the shop.");

  const name = String(b.customer?.name ?? "").trim().slice(0, 60);
  const phone = String(b.customer?.phone ?? "").replace(/\D/g, "").slice(-10);
  if (name.length < 2) return bad("Please enter your name.");
  if (source === "remote" && phone.length !== 10) return bad("Please enter a 10-digit mobile number.");

  const allowed = paymentMethodsFor(shop);
  const payment = b.payment_method as PaymentMethod;
  if (payment === "online" && !allowed.includes("online")) return bad("Online payment is coming soon. Please pay the shop by UPI or cash.");
  if (payment === "counter" && source !== "walkin") {
    return bad("Cash is only for customers inside the shop. Scan the QR on the shop counter to order with cash.");
  }
  if (!allowed.includes(payment)) {
    return bad(
      source === "remote" && !allowed.includes("upi")
        ? "This shop hasn't added its UPI ID yet, so it can't take orders from home. Please order inside the shop."
        : "That payment option isn't available at this shop."
    );
  }

  const files: FileIn[] = Array.isArray(b.files) ? b.files.slice(0, 30) : [];
  const svcIn: { id: string; qty: number }[] = Array.isArray(b.services) ? b.services.slice(0, 30) : [];
  if (!files.length && !svcIn.length) return bad("Add at least one file or service.");

  const prefix = `${order.shop_id}/${order.id}/`;
  const items: Record<string, unknown>[] = [];
  let position = 0;

  for (const f of files) {
    if (typeof f.path !== "string" || !f.path.startsWith(prefix) || f.path.includes("..")) return bad("Invalid file.");
    const settings = {
      color: !!f.color,
      duplex: !!f.duplex,
      paper: f.paper === "A3" ? ("A3" as const) : ("A4" as const),
    };
    const copies = Math.min(500, Math.max(1, Math.floor(Number(f.copies) || 1)));
    const svc = findPrintService(services, settings);
    if (!svc) return bad(`The shop doesn't offer ${settings.color ? "colour" : "B/W"} ${settings.paper} printing.`);

    const { data: blob, error } = await db.storage.from("jobs").download(f.path);
    if (error || !blob) return bad(`“${f.name}” didn't finish uploading. Please try again.`);
    let pageCount = 0;
    try {
      const doc = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
      pageCount = doc.getPageCount();
    } catch {
      return bad(`“${f.name}” couldn't be read.`);
    }
    const range = String(f.range ?? "").slice(0, 100);
    const pages = parsePageRange(range, pageCount);
    if (!pages) return bad(`Page range for “${f.name}” is invalid (it has ${pageCount} pages).`);

    const sides = pages.length * copies;
    items.push({
      order_id: order.id,
      position: position++,
      kind: "file",
      file_path: f.path,
      file_name: String(f.name ?? "file").slice(0, 120),
      source_kind: ["upload", "photo", "text", "web", "idcard"].includes(f.source_kind) ? f.source_kind : "upload",
      page_count: pageCount,
      page_range: range.trim() || null,
      printed_pages: pages.length,
      ...settings,
      copies,
      service_id: svc.id,
      service_name: svc.name,
      qty: sides,
      unit_price: svc.price,
      amount: round2(sides * svc.price),
    });
  }

  for (const s of svcIn) {
    const svc = services.find((x) => x.id === s.id && x.category !== "print");
    const qty = Math.min(500, Math.max(1, Math.floor(Number(s.qty) || 1)));
    if (!svc) return bad("A service you picked is no longer available.");
    items.push({
      order_id: order.id,
      position: position++,
      kind: "service",
      service_id: svc.id,
      service_name: svc.name,
      qty,
      unit_price: svc.price,
      amount: round2(qty * svc.price),
    });
  }

  const total = round2(items.reduce((a, i) => a + Number(i.amount), 0));
  if ((payment === "online" || payment === "upi") && total < 1) return bad("Paying by UPI needs a total of at least ₹1.");
  // Xero's share. Online: deducted automatically. Cash orders: billed weekly on the 5% plan, nothing on ₹399/month.
  const plan = planOn(await getPlanPeriods(shop.id), istDate());
  const commission = payment === "online" || plan !== "monthly" ? round2((total * COMMISSION_PCT) / 100) : 0;
  const shopAmount = round2(total - commission);

  const { error: itemErr } = await db.from("order_items").insert(items);
  if (itemErr) return bad("Couldn't save your order. Please try again.", 500);

  let razorpayOrderId: string | null = null;
  if (payment === "online") {
    try {
      const rp = await createOrder({
        total,
        shopAmount,
        shopAccountId: payoutMode() === "route" ? shop.razorpay_account_id : null,
        receipt: order.id,
        notes: { xero_order: order.id, shop: shop.name.slice(0, 60), customer: name },
      });
      razorpayOrderId = rp.id;
    } catch (e) {
      console.error(e);
      await db.from("order_items").delete().eq("order_id", order.id);
      return bad("Online payment is having trouble. Please try again or pay at the counter.", 502);
    }
  }

  const { error: upErr } = await db
    .from("orders")
    .update({
      customer_name: name,
      customer_phone: phone || null,
      source,
      payment_method: payment,
      total,
      commission,
      shop_amount: shopAmount,
      razorpay_order_id: razorpayOrderId,
      status: payment === "online" ? "awaiting_payment" : "draft",
      note: b.note ? String(b.note).slice(0, 300) : null,
    })
    .eq("id", order.id);
  if (upErr) return bad("Couldn't save your order. Please try again.", 500);

  if (payment === "online") {
    return NextResponse.json({
      orderId: order.id,
      token: b.token,
      razorpay: {
        key: razorpayKeyId(),
        order_id: razorpayOrderId,
        amount: Math.round(total * 100),
        name: shop.name,
        prefill: { name, contact: phone || undefined },
      },
    });
  }

  const { data: queueNo, error: qErr } = await db.rpc("assign_queue_number", { p_order: order.id });
  if (qErr) return bad("Couldn't add you to the queue. Please try again.", 500);
  return NextResponse.json({ orderId: order.id, token: b.token, queueNo });
}

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}
