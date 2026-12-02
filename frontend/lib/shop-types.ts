// Shapes the Store and Bazar endpoints return (docs/API.md steps 8–10). Screens only read these.

export type ShopStore = "shop" | "market";

export const STORE_PATH: Record<ShopStore, string> = { shop: "/store", market: "/bazar" };
export const STORE_LABEL: Record<ShopStore, string> = { shop: "Hatbazar Store", market: "Hatbazar Bazar" };

/** How an order is paid: Test MFS, the buyer's own HatPay wallet (step 9b), or cash at the door. */
export type PayMethod = "mfs" | "hatpay" | "cod";
export const METHOD_LABEL: Record<PayMethod, string> = { mfs: "Test MFS", hatpay: "HatPay wallet", cod: "Cash on delivery" };
export const methodLabel = (m: string) => METHOD_LABEL[m as PayMethod] ?? m;

/** HatPay only: the wallet before and after paying the total, from the ledger. */
export type WalletAfter = { pay_from: string; balance: number; balance_after: number; enough_balance: boolean };

/** Catalogue items include the city; the bag and checkout name the seller only. */
export type Seller = { seller_code: string; name: string; city?: string } | null;

export type Product = {
  id: number;
  store: ShopStore;
  store_name: string;
  name: string;
  bn: string;
  blurb: string;
  category: string;
  price: number;
  unit: string;
  stock: number;
  stock_note: string | null;
  seller: Seller;
};

export type Catalogue = { total: number; limit: number; offset: number; categories: string[]; rows: Product[] };

export type BagLine = { product_id: number; name: string; bn: string; unit: string; price: number; qty: number; line_total: number; stock_note: string | null; problem: string | null };
export type Bag = { store: ShopStore; store_name: string; seller: Seller; lines: BagLine[]; items: number; subtotal: number; ready_for_checkout: boolean };
export type Bags = Partial<Record<ShopStore, Bag>>;

export type Checkout = {
  store: ShopStore;
  store_name: string;
  seller: Seller;
  method: PayMethod;
  city: string;
  lines: BagLine[];
  subtotal: number;
  delivery: number;
  cod_fee: number;
  total: number;
  wallet: WalletAfter | null;
  can_place: boolean;
  problems: string[];
};

export type Order = {
  order_id: number;
  store: ShopStore;
  store_name: string;
  status: string;
  method: PayMethod;
  subtotal: number;
  delivery: number;
  cod_fee: number;
  total: number;
  city: string;
  address: string;
  txn_id: string | null;
  placed_at: string;
};

export type PayInstructions = { payment_id: string; amount: number; status: string };

export type PlaceResult = { order: Order; payment: PayInstructions | null; hatpay: { order_id: number } | null; next: string };

/** GET /api/v1/orders/:id/hatpay: the confirm screen before the PIN. */
export type HatpayConfirm = WalletAfter & { order_id: number; store: ShopStore; pay_to: string; amount: number; fee: number; status: string; payable: boolean };

/** POST /api/v1/orders/:id/hatpay: 200 paid, 202 held, 422 refused (not enough balance). */
export type HatpayResult = { status: "success" | "held" | "failed"; txn_id: string; rule: string | null; reason: string | null; order_status: string; amount: number; balance: number };

export type OrderDetail = Order & {
  items: { product_id: number; name: string; price: number; qty: number; line_total: number }[];
  history: { at: string; status: string; actor: string | null; note: string | null }[];
  payments: { id: string; amount: number; status: string; approved_amount: number | null; reason: string | null; created_at: string; decided_at: string | null; captured_at: string | null }[];
  transactions: { txn_id: string; type: string; amount: number; status: string; rule: string | null; reason: string | null; provider_ref: string | null; at: string }[];
};

export type CaptureResult = { txn_id: string | null; status: "success" | "held" | "failed"; rule: string | null; reason: string | null };
