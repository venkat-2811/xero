import Link from "next/link";
import { Plus } from "lucide-react";
import { ShopsTable } from "@/components/admin/ShopsTable";
import { H } from "@/components/admin/ui";
import { computeShopStats, fmtWhen, loadAdminData, loadOwnerEmails } from "@/lib/admin-data";
import { PLAN_NAME } from "@/lib/billing-shared";

export default async function AdminShops() {
  const [data, emails] = await Promise.all([loadAdminData({ since: null }), loadOwnerEmails()]);
  const stats = computeShopStats(data);
  return (
    <>
      <H title="Shops" sub={`${stats.length} shop${stats.length === 1 ? "" : "s"} · all-time numbers. Click a shop for its orders and bills.`}
        right={
          <Link href="/admin/shops/new" className="btn-primary h-10 text-sm">
            <Plus size={16} /> Add shop
          </Link>
        }
      />
      <ShopsTable
        rows={stats.map((s) => ({
          id: s.shop.id,
          name: s.shop.name,
          area: [s.shop.area, s.shop.city].filter(Boolean).join(", "),
          owner: s.shop.owner_name,
          phone: s.shop.phone,
          email: emails.get(s.shop.owner_id)?.email ?? "",
          freeLeft: s.freeLeft,
          plan: s.plan ? PLAN_NAME[s.plan] : "—",
          status: s.status,
          joined: s.shop.created_at,
          orders: s.orders,
          pages: s.pages,
          value: s.orderValue,
          active: s.activeNow,
          unbilled: s.unbilledFee,
          paid: s.paidToXero,
          pending: s.pending,
          overdue: s.overdue,
          lastOrder: fmtWhen(s.lastOrderAt),
          lastOrderTs: s.lastOrderAt ? new Date(s.lastOrderAt).getTime() : 0,
          onMap: s.shop.lat != null,
        }))}
      />
    </>
  );
}
