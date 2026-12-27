"use client";

// Opens Razorpay Checkout in the browser and confirms the payment with our server.

type CheckoutOpts = {
  key: string;
  order_id: string;
  amount: number;
  name: string;
  prefill?: { name?: string; contact?: string };
};

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void; on: (e: string, cb: () => void) => void };
  }
}

function loadScript() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Couldn't load the payment window. Check your internet."));
    document.body.appendChild(s);
  });
}

/** Resolves true when paid and verified, false when the customer closed the window. */
export async function payWithRazorpay(orderId: string, token: string, opts: CheckoutOpts): Promise<boolean> {
  await loadScript();
  return new Promise((resolve, reject) => {
    const rz = new window.Razorpay!({
      key: opts.key,
      order_id: opts.order_id,
      amount: opts.amount,
      currency: "INR",
      name: opts.name,
      description: "Prints via Xero",
      prefill: opts.prefill,
      theme: { color: "#16a34a" },
      config: { display: { preferences: { show_default_blocks: true } } },
      handler: async (r: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
        const res = await fetch(`/api/orders/${orderId}/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, ...r }),
        });
        if (res.ok) resolve(true);
        else reject(new Error("Payment received but not confirmed yet. It will update in a minute."));
      },
      modal: { ondismiss: () => resolve(false), confirm_close: true },
    });
    rz.open();
  });
}

/** Opens the autopay approval window. True when approved, false when the owner closed it. */
export async function approveAutopay(opts: { key: string; subscription_id: string; prefill?: { name?: string; contact?: string } }): Promise<boolean> {
  await loadScript();
  return new Promise((resolve) => {
    const rz = new window.Razorpay!({
      key: opts.key,
      subscription_id: opts.subscription_id,
      name: "Xero by Fndora",
      description: "Monthly plan",
      prefill: opts.prefill,
      theme: { color: "#16a34a" },
      handler: () => resolve(true), // our server then checks with Razorpay itself
      modal: { ondismiss: () => resolve(false), confirm_close: true },
    });
    rz.open();
  });
}
