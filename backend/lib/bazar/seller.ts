// The Bazar seller desk (Group 4, part 4). Server only. A seller sees and changes only their own
// listings and orders: every query is filtered by seller_id = the signed-in seller.
//   desk      → what Hatbazar owes them (S- account), what is still in escrow, COD still to collect,
//               orders to pack / send, listings
//   orders    → their orders with items and where to deliver (moving them: POST /orders/:id/advance)
//   listings  → add, edit, restock (restock_product(), one step), take down / put back on sale
import "server-only";
import { audit } from "../core/audit";
import { db } from "../core/db";
import { ApiError } from "../core/errors";
import { stockNote } from "../shop/catalogue";
import { displayName } from "../wallet/postings";

type Me = { userId: string; walletId: string; role: string };

type OrderRow = {
  id: number;
  status: string;
  method: "mfs" | "cod" | "hatpay";
  subtotal: number;
  delivery: number;
  cod_fee: number;
  commission: number;
  total: number;
  city: string;
  address: string;
  created_at: string;
  updated_at: string | null;
  buyer: { name: string; role: string } | null;
  items?: { product_id: number; name: string; price: number; qty: number }[];
};

const share = (o: { subtotal: number; commission: number }) => o.subtotal - o.commission;

/** GET /api/v1/seller/desk */
export async function sellerDesk(me: Me) {
  const [{ data: acc, error: aerr }, { data: orders, error: oerr }, { data: listings, error: lerr }] = await Promise.all([
    db().from("balances").select("balance").eq("code", `S-${me.walletId}`).maybeSingle(),
    db().from("orders").select("status, method, subtotal, commission, total").eq("seller_id", me.userId),
    db().from("products").select("stock, active").eq("seller_id", me.userId),
  ]);
  if (aerr) throw new Error(aerr.message);
  if (oerr) throw new Error(oerr.message);
  if (lerr) throw new Error(lerr.message);

  const open = (s: string) => ["paid", "packed", "out_for_delivery"].includes(s);
  const codOpen = (s: string) => ["placed", "packed", "out_for_delivery"].includes(s);
  const inEscrow = orders.filter((o) => o.method !== "cod" && open(o.status)); // MFS or HatPay: paid, waiting in escrow
  const codDue = orders.filter((o) => o.method === "cod" && codOpen(o.status));
  const count = (...s: string[]) => orders.filter((o) => s.includes(o.status)).length;

  return {
    seller_code: `S-${me.walletId}`,
    money: {
      owed_to_you: Number(acc?.balance ?? 0),
      waiting_in_escrow: { orders: inEscrow.length, your_share: inEscrow.reduce((s, o) => s + share(o), 0), buyers_paid: inEscrow.reduce((s, o) => s + o.total, 0) },
      cod_to_collect: { orders: codDue.length, your_share: codDue.reduce((s, o) => s + share(o), 0) },
      note: "Paid Bazar money waits in escrow until the buyer confirms delivery; then your share (item total minus the commission) is owed to you.",
      source: "ledger_entries for owed_to_you (S- account); orders for the rest",
    },
    orders: {
      to_pack: count("paid", "placed"),
      to_send: count("packed"),
      out_for_delivery: count("out_for_delivery"),
      delivered: count("delivered"),
      refunded_or_cancelled: count("refunded", "cancelled"),
      waiting_for_payment: count("pending_payment"),
    },
    listings: {
      on_sale: listings.filter((l) => l.active).length,
      sold_out: listings.filter((l) => l.active && l.stock === 0).length,
      taken_down: listings.filter((l) => !l.active).length,
    },
  };
}

/** GET /api/v1/seller/orders — newest first, with items and where to deliver. */
export async function sellerOrders(me: Me, status: string | undefined, limit: number) {
  let q = db()
    .from("orders")
    .select(
      "id, status, method, subtotal, delivery, cod_fee, commission, total, city, address, created_at, updated_at, buyer:users!orders_buyer_id_fkey(name, role), items:order_items(product_id, name, price, qty)",
    )
    .eq("seller_id", me.userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (status) q = q.eq("status", status);
  const { data, error } = await q.returns<OrderRow[]>();
  if (error) throw new Error(error.message);
  const next: Record<string, string | null> = { paid: "packed", placed: "packed", packed: "out_for_delivery" };
  return {
    count: data.length,
    rows: data.map((o) => ({
      order_id: o.id,
      status: o.status,
      your_next_step: next[o.status] ?? (o.status === "out_for_delivery" ? "the buyer confirms delivery" : null),
      method: o.method,
      buyer: o.buyer ? displayName(o.buyer.name, o.buyer.role) : null,
      deliver_to: { city: o.city, address: o.address },
      items: o.items ?? [],
      item_total: o.subtotal,
      commission: o.commission,
      your_share: share(o),
      buyer_paid: o.total,
      placed_at: o.created_at,
      updated_at: o.updated_at,
    })),
  };
}

type Listing = {
  id: number;
  name: string;
  bn: string;
  blurb: string;
  category: string;
  price: number;
  unit: string;
  stock: number;
  active: boolean;
  created_at: string;
};

const LISTING = "id, name, bn, blurb, category, price, unit, stock, active, created_at";
const out = (l: Listing) => ({ ...l, stock_note: stockNote(l.stock), on_sale: l.active });

/** GET /api/v1/seller/listings — all of them, including taken down. */
export async function myListings(me: Me) {
  const { data, error } = await db().from("products").select(LISTING).eq("seller_id", me.userId).order("id").returns<Listing[]>();
  if (error) throw new Error(error.message);
  return { count: data.length, rows: data.map(out) };
}

/** POST /api/v1/seller/listings */
export async function addListing(
  me: Me,
  b: { name: string; bn: string; blurb: string; category: string; price: number; unit: string; stock: number },
) {
  const { data, error } = await db()
    .from("products")
    .insert({ store: "market", seller_id: me.userId, ...b })
    .select(LISTING)
    .single<Listing>();
  if (error) throw new Error(error.message);
  await audit(me.walletId, "listing_added", { detail: `#${data.id} ${data.name}, Tk ${data.price} ${data.unit}, stock ${data.stock}` });
  return out(data);
}

async function ownListing(me: Me, id: number): Promise<Listing> {
  const { data, error } = await db().from("products").select(LISTING).eq("id", id).eq("seller_id", me.userId).maybeSingle<Listing>();
  if (error) throw new Error(error.message);
  // Same answer for "does not exist" and "another seller's".
  if (!data) throw new ApiError(404, "listing_not_found", `No listing ${id} of yours.`);
  return data;
}

/**
 * PATCH /api/v1/seller/listings/:id — change any of name, bn, blurb, category, price, unit, active,
 * and/or add_stock (negative removes). A price change applies to new checkouts; orders keep their price.
 */
export async function updateListing(
  me: Me,
  id: number,
  b: { name?: string; bn?: string; blurb?: string; category?: string; price?: number; unit?: string; active?: boolean; add_stock?: number },
) {
  const before = await ownListing(me, id);
  const { add_stock, ...fields } = b;
  const changes: string[] = [];

  if (Object.keys(fields).length) {
    const { error } = await db().from("products").update(fields).eq("id", id).eq("seller_id", me.userId);
    if (error) throw new Error(error.message);
    for (const [k, v] of Object.entries(fields)) {
      const was = before[k as keyof Listing];
      if (was !== v) changes.push(`${k} ${JSON.stringify(was)} → ${JSON.stringify(v)}`);
    }
  }
  if (add_stock !== undefined) {
    const { data, error } = await db().rpc("restock_product", { p_product: id, p_seller: me.userId, p_add: add_stock });
    if (error) {
      const below = /stock_below_zero:(\d+)/.exec(error.message);
      if (below) throw new ApiError(422, "stock_below_zero", `Only ${below[1]} in stock; you cannot remove more.`, { add_stock: `Only ${below[1]} in stock.` });
      throw new Error(error.message);
    }
    changes.push(`stock ${before.stock} → ${data}`);
  }

  const action = fields.active === false && before.active ? "listing_taken_down" : fields.active === true && !before.active ? "listing_back_on_sale" : "listing_updated";
  if (changes.length) await audit(me.walletId, action, { detail: `#${id} ${before.name}: ${changes.join(", ")}` });
  return { ...out(await ownListing(me, id)), changed: changes };
}
