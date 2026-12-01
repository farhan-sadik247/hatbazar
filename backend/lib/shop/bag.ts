// The shopper's bags: one for the Hatbazar Store, one for the Bazar (one seller at a time).
// Changes go through bag_set() (g3_catalogue_bag.sql), which checks stock, the 20-per-line cap and
// the one-seller rule under a per-shopper lock. Prices shown here are today's catalogue prices;
// the order total (with delivery) is worked out again from the database at checkout.
import "server-only";
import { db } from "../core/db";
import { ApiError } from "../core/errors";
import { STORE_NAMES, stockNote } from "./catalogue";

type Me = { userId: string; walletId: string; role: string };
type Store = "shop" | "market";

type LineRow = {
  qty: number;
  added_at: string;
  product: {
    id: number;
    store: Store;
    name: string;
    bn: string;
    unit: string;
    price: number;
    stock: number;
    active: boolean;
    seller: { wallet_id: string; name: string } | null;
  };
};

/** Both bags (or one), each with its lines, item count, subtotal and anything to fix before checkout. */
export async function viewBags(me: Me, only?: Store) {
  const { data, error } = await db()
    .from("cart_items")
    .select("qty, added_at, product:products(id, store, name, bn, unit, price, stock, active, seller:users!products_seller_id_fkey(wallet_id, name))")
    .eq("user_id", me.userId)
    .order("added_at")
    .returns<LineRow[]>();
  if (error) throw new Error(error.message);

  const bag = (store: Store) => {
    const rows = data.filter((r) => r.product.store === store);
    const lines = rows.map((r) => {
      const p = r.product;
      const problem = !p.active
        ? "No longer on sale: remove it."
        : r.qty > p.stock
          ? p.stock === 0
            ? "Sold out since you added it: remove it."
            : `Only ${p.stock} left: lower the quantity.`
          : null;
      return {
        product_id: p.id,
        name: p.name,
        bn: p.bn,
        unit: p.unit,
        price: p.price,
        qty: r.qty,
        line_total: p.price * r.qty,
        stock_note: stockNote(p.stock),
        problem,
      };
    });
    const seller = store === "market" && rows[0]?.product.seller
      ? { seller_code: `S-${rows[0].product.seller.wallet_id}`, name: rows[0].product.seller.name }
      : null;
    return {
      store,
      store_name: STORE_NAMES[store],
      seller,
      lines,
      items: lines.reduce((s, l) => s + l.qty, 0),
      subtotal: lines.reduce((s, l) => s + l.line_total, 0),
      ready_for_checkout: lines.length > 0 && lines.every((l) => !l.problem),
      note: "Delivery and the total are worked out at checkout.",
    };
  };

  if (only) return { [only]: bag(only) };
  return { shop: bag("shop"), market: bag("market") };
}

function bagError(message: string): never {
  if (message.includes("not_found")) throw new ApiError(404, "product_not_found", "That product is not on sale.");
  if (message.includes("qty_limit")) throw new ApiError(422, "qty_limit", "At most 20 of one item in a bag.", { qty: "At most 20." });
  const stock = /out_of_stock:(\d+)/.exec(message);
  if (stock) {
    const n = Number(stock[1]);
    const msg = n === 0 ? "Sold out." : `Only ${n} left.`;
    throw new ApiError(422, "not_enough_stock", msg, { qty: msg });
  }
  const other = /other_seller:(.+)$/.exec(message);
  if (other) {
    throw new ApiError(
      409,
      "bag_other_seller",
      `Your Bazar bag holds items from ${other[1].trim()}. Check that bag out first, or empty it.`,
    );
  }
  throw new Error(message);
}

async function bagSet(me: Me, productId: number, qty: number, mode: "add" | "set") {
  const { data, error } = await db().rpc("bag_set", { p_user: me.userId, p_product: productId, p_qty: qty, p_mode: mode });
  if (error) bagError(error.message);
  const r = data as { product_id: number; store: Store | null; qty: number };
  return { changed: r, ...(r.store ? await viewBags(me, r.store) : await viewBags(me)) };
}

/** Adds qty of a product to the right bag (Store or Bazar). */
export const addToBag = (me: Me, productId: number, qty: number) => bagSet(me, productId, qty, "add");

/** Sets the quantity of a line; 0 removes it. */
export const setBagQty = (me: Me, productId: number, qty: number) => bagSet(me, productId, qty, "set");

/** Empties one bag, or both. */
export async function emptyBag(me: Me, store?: Store) {
  let ids: number[] | null = null;
  if (store) {
    const { data, error } = await db().from("products").select("id").eq("store", store);
    if (error) throw new Error(error.message);
    ids = data.map((p) => p.id);
  }
  let q = db().from("cart_items").delete().eq("user_id", me.userId);
  if (ids) q = q.in("product_id", ids.length ? ids : [-1]);
  const { error } = await q;
  if (error) throw new Error(error.message);
  return viewBags(me);
}
