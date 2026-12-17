import { RangeTabs } from "@/components/admin/AdminNav";
import { AdminMap } from "@/components/admin/AdminMap";
import { ShopsTable } from "@/components/admin/ShopsTable";
import { computeShopStats, fmtWhen, loadAdminData, parseRange, rangeStart, RANGES } from "@/lib/admin-data";
import { PLAN_NAME } from "@/lib/billing-shared";

export default async function AdminShops({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const r = parseRange((await searchParams).r);
  const data = await loadAdminData({ since: rangeStart(r) });
  const stats = computeShopStats(data);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Shops</h1>
          <p className="text-sm text-muted">
            {stats.length} shops · orders, pages and value are for {RANGES.find((x) => x.key === r)!.label.toLowerCase()}; bills are
            all-time.
          </p>
        </div>
        <RangeTabs current={r} base="/admin/shops" />
      </div>
      <div className="card p-3">
        <AdminMap
          shops={stats
            .filter((s) => s.shop.lat != null && s.shop.lng != null)
            .map((s) => ({
              id: s.shop.id,
              name: s.shop.name,
              area: s.shop.area,
              lat: s.shop.lat!,
              lng: s.shop.lng!,
              status: s.status,
              orders: s.orders,
              value: s.orderValue,
            }))}
        />
      </div>
      <ShopsTable
        rows={stats.map((s) => ({
          id: s.shop.id,
          name: s.shop.name,
          area: [s.shop.area, s.shop.city].filter(Boolean).join(", "),
          owner: s.shop.owner_name,
          phone: s.shop.phone,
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
    </div>
  );
}
