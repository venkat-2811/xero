export type Shop = {
  id: string;
  owner_id?: string;
  slug: string;
  name: string;
  owner_name: string;
  phone: string;
  upi_id: string | null;
  address: string;
  area: string | null;
  city: string;
  lat: number | null;
  lng: number | null;
  hours: string | null;
  is_open: boolean;
  accepts_remote: boolean;
  accepts_counter: boolean;
  razorpay_account_id?: string | null;
};

export type PublicShop = Omit<Shop, "owner_id" | "razorpay_account_id">;

export type Service = {
  id: string;
  shop_id: string;
  key: string | null;
  name: string;
  category: "print" | "lamination" | "binding" | "photo" | "scan" | "other";
  unit: "side" | "item" | "page" | "copy";
  price: number;
  is_active: boolean;
  sort: number;
};

export type OrderStatus = "draft" | "awaiting_payment" | "queued" | "printing" | "ready" | "completed" | "cancelled";
export type PaymentStatus = "pending" | "claimed" | "paid" | "refunded";

export type Order = {
  id: string;
  shop_id: string;
  status: OrderStatus;
  queue_date: string | null;
  queue_no: number | null;
  customer_name: string | null;
  customer_phone: string | null;
  source: "walkin" | "remote";
  payment_method: "online" | "upi" | "counter";
  payment_status: PaymentStatus;
  total: number;
  commission: number;
  shop_amount: number;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  paid_at: string | null;
  refunded_at: string | null;
  payout_id?: string | null;
  payout_status?: string | null;
  payout_at?: string | null;
  note: string | null;
  created_at: string;
  submitted_at: string | null;
  printed_at: string | null;
  ready_at: string | null;
  completed_at: string | null;
  files_deleted_at: string | null;
};

export type OrderItem = {
  id: string;
  order_id: string;
  position: number;
  kind: "file" | "service";
  file_path: string | null;
  file_name: string | null;
  source_kind: "upload" | "photo" | "text" | "web" | "idcard" | null;
  page_count: number | null;
  page_range: string | null;
  printed_pages: number | null;
  color: boolean;
  duplex: boolean;
  paper: "A4" | "A3";
  copies: number;
  service_id: string | null;
  service_name: string | null;
  qty: number;
  unit_price: number;
  amount: number;
};

export type PrintSettings = {
  color: boolean;
  duplex: boolean;
  paper: "A4" | "A3";
  copies: number;
  range: string;
};
