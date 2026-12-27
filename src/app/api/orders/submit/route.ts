import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { cleanPhone } from "@/lib/phone";
import { shopTag } from "@/lib/data";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadOrderForCustomer, paymentMethodsFor } from "@/lib/server-utils";
import { createOrder, payoutMode, razorpayKeyId } from "@/lib/razorpay";
import { findPrintService, finishQty, isFinishing, round2, splitByColor } from "@/lib/pricing";
import { COMMISSION_PCT, type PaymentMethod } from "@/lib/config";
import { getPlanPeriods, istDate, isShopPaused, planOn } from "@/lib/billing";
import type { Paper, Service } from "@/lib/types";

export const maxDuration = 60;

type FileIn = {
  path: string;
  name: string;
  pages: number; // pages in the uploaded PDF
  source_kind: "upload" | "photo" | "text" | "web" | "idcard";
  range: string;
  color: boolean;
  color_range?: string; // "some pages in colour": these pages, the rest in B/W
  duplex: boolean;
  paper: Paper;
  copies: number;
  per_side?: number; // pages the customer's browser already placed on each side
  finish?: string[]; // binding / lamination for this document
};

// Step 2: verify the uploaded files and work out the price on the server.
// Pay-at-counter / direct UPI orders join the queue straight away. Online orders join once paid.
export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return bad("Invalid request");

  const order = await loadOrderForCustomer(String(b.orderId ?? ""), String(b.token ?? ""));
  // The first try went through but the phone lost its connection before hearing back: don't order twice.
  if (order && order.queue_no && order.status !== "cancelled") {
    return NextResponse.json({ orderId: order.id, token: b.token, queueNo: order.queue_no });
  }
  if (!order || order.status !== "draft") return bad("This order has expired. Please try again.", 410);

  const db = supabaseAdmin();
  const [{ data: shop }, { data: svcRows }, paused, periods] = await Promise.all([
    db.from("shops").select("*").eq("id", order.shop_id).single(),
    db.from("services").select("*").eq("shop_id", order.shop_id).eq("is_active", true),
    isShopPaused(order.shop_id),
    getPlanPeriods(order.shop_id),
  ]);
  const services = ((svcRows ?? []) as Service[]).map((s) => ({ ...s, price: Number(s.price) }));
  if (!shop) return bad("Shop not found", 404);
  if (paused) return bad("This shop isn't taking orders on Xero right now. Please ask at the counter.", 403);

  const source: "walkin" | "remote" = b.source === "walkin" ? "walkin" : "remote";
  if (source === "remote" && !shop.accepts_remote) return bad("This shop only takes orders inside the shop.");

  const name = String(b.customer?.name ?? "").trim().slice(0, 60);
  const phone = cleanPhone(String(b.customer?.phone ?? ""));
  if (name.length < 2) return bad("Please enter your name.");
  if (source === "remote" && !phone) return bad("Please enter a 10-digit mobile number.");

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
  const svcIn: { id: string; qty: number; all?: boolean }[] = Array.isArray(b.services) ? b.services.slice(0, 30) : [];
  if (!files.length && !svcIn.length) return bad("Add at least one file or service.");

  const prefix = `${order.shop_id}/${order.id}/`;
  const items: Record<string, unknown>[] = [];
  const finishing: Record<string, unknown>[] = [];
  let position = 0;

  if (files.some((f) => typeof f.path !== "string" || !f.path.startsWith(prefix) || f.path.includes(".."))) return bad("Invalid file.");
  // Files stay in storage: we only check that each one arrived. The page count comes from the customer's browser,
  // which is safe because the shop's PRINT button prints exactly the pages that were paid for, and no others.
  const arrived = new Map<string, number>();
  if (files.length) {
    const { data: list, error } = await db.storage.from("jobs").list(prefix.slice(0, -1), { limit: 100 });
    if (error) return bad("Couldn't check your files. Please try again.", 502);
    for (const f of list ?? []) arrived.set(prefix + f.name, Number(f.metadata?.size ?? 0));
  }

  for (const f of files) {
    if (!(arrived.get(f.path)! > 0)) return bad(`“${f.name}” didn't finish uploading. Please try again.`);
    const pageCount = Number(f.pages);
    if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > 5000) return bad("Please refresh this page and add your files again.");
    const paper: Paper = f.paper === "A3" || f.paper === "Legal" ? f.paper : "A4";
    const colorRange = String(f.color_range ?? "").slice(0, 2000);
    // a sheet can't be half on the colour printer and half on the B/W one
    const duplex = !!f.duplex && !colorRange.trim();
    const copies = Math.min(500, Math.max(1, Math.floor(Number(f.copies) || 1)));
    const range = String(f.range ?? "").slice(0, 2000);
    const parts = splitByColor({ color: !!f.color, colorRange, range }, pageCount);
    if (!parts) return bad(`Page numbers for “${f.name}” are invalid (it has ${pageCount} pages).`);
    const fileName = String(f.name ?? "file").slice(0, 120);
    const perSide = f.per_side === 2 || f.per_side === 4 ? f.per_side : 1;

    // B/W and colour pages of the same document become two lines with the same position
    for (const part of parts) {
      const svc = findPrintService(services, { color: part.color, duplex, paper });
      if (!svc) return bad(`The shop doesn't offer ${part.color ? "colour" : "B/W"} ${paper} printing.`);
      const sides = part.pages.length * copies;
      items.push({
        order_id: order.id,
        position,
        kind: "file",
        file_path: f.path,
        file_name: fileName,
        source_kind: ["upload", "photo", "text", "web", "idcard"].includes(f.source_kind) ? f.source_kind : "upload",
        page_count: pageCount,
        page_range: part.range || null,
        printed_pages: part.pages.length,
        color: part.color,
        duplex,
        paper,
        copies,
        service_id: svc.id,
        service_name: svc.name,
        qty: sides,
        unit_price: svc.price,
        amount: round2(sides * svc.price),
        detail: perSide > 1 ? `${perSide} pages on each side` : null,
      });
    }
    position++;

    const printed = parts.reduce((a, p) => a + p.pages.length, 0);
    for (const id of Array.isArray(f.finish) ? [...new Set(f.finish)].slice(0, 10) : []) {
      const svc = services.find((x) => x.id === id && isFinishing(x));
      if (!svc) return bad("A service you picked is no longer available.");
      const qty = finishQty(svc, printed, duplex, copies);
      finishing.push({
        order_id: order.id,
        kind: "service",
        service_id: svc.id,
        service_name: svc.name,
        qty,
        unit_price: svc.price,
        amount: round2(qty * svc.price),
        detail: `for ${fileName}`,
      });
    }
  }
  for (const f of finishing) items.push({ ...f, position: position++ });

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
      detail: s.all ? "all files together, in this order" : null,
    });
  }

  const total = round2(items.reduce((a, i) => a + Number(i.amount), 0));
  // The customer agreed to the total on their screen. If the owner raised a price since then, ask again.
  if (typeof b.total === "number" && total > b.total + 0.5) {
    revalidateTag(shopTag(shop.slug));
    return NextResponse.json({ error: "The shop just changed its prices. Please check the new total and order again.", changed: true }, { status: 409 });
  }
  if ((payment === "online" || payment === "upi") && total < 1) return bad("Paying by UPI needs a total of at least ₹1. Pick a paid service, or order at the counter.");
  // Xero's share. Online: deducted automatically. Cash orders: billed weekly on the 5% plan, nothing on ₹1,999/month.
  const plan = planOn(periods, istDate());
  // Nothing at all during the shop's free days.
  const onFree = shop.billing_starts_on > istDate();
  const commission = !onFree && (payment === "online" || plan === "commission") ? round2((total * COMMISSION_PCT) / 100) : 0;
  const shopAmount = round2(total - commission);

  // if a later step fails, take these lines out again so a second try doesn't list everything twice
  const undoItems = () => db.from("order_items").delete().eq("order_id", order.id);
  const { error: itemErr } = await db.from("order_items").insert(items, { defaultToNull: false }); // file and service rows have different columns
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
      await undoItems();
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
  if (upErr) {
    await undoItems();
    return bad("Couldn't save your order. Please try again.", 500);
  }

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
  if (qErr) await undoItems();
  if (qErr) return bad("Couldn't add you to the queue. Please try again.", 500);
  return NextResponse.json({ orderId: order.id, token: b.token, queueNo });
}

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}
