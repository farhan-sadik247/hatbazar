// The catalogue, shared by the Hatbazar Store (store = "shop", Group 3) and the Bazar
// (store = "market", Group 4). Public reads: no sign-in needed to browse.
import "server-only";
import { db } from "../core/db";
import { ApiError } from "../core/errors";
import type { CatalogueQuery } from "../core/schemas";

const ROW = `id, store, name, bn, blurb, category, price, unit, stock,
  seller:users!products_seller_id_fkey(wallet_id, name, city)`;

type ProductRow = {
  id: number;
  store: "shop" | "market";
  name: string;
  bn: string;
  blurb: string;
  category: string;
  price: number;
  unit: string;
  stock: number;
  seller: { wallet_id: string; name: string; city: string } | null;
};

/** "Sold out", "Only 3 left" (5 or fewer), or null. */
export function stockNote(stock: number): string | null {
  if (stock <= 0) return "Sold out";
  if (stock <= 5) return `Only ${stock} left`;
  return null;
}

export const STORE_NAMES = { shop: "Hatbazar Store", market: "Hatbazar Bazar" } as const;

function out(p: ProductRow) {
  return {
    id: p.id,
    store: p.store,
    store_name: STORE_NAMES[p.store],
    name: p.name,
    bn: p.bn,
    blurb: p.blurb,
    category: p.category,
    price: p.price,
    unit: p.unit,
    stock: p.stock,
    stock_note: stockNote(p.stock),
    // Bazar items show who sells them; the seller code is how the Bazar filters by seller.
    seller: p.seller ? { seller_code: `S-${p.seller.wallet_id}`, name: p.seller.name, city: p.seller.city } : null,
  };
}

/** Products on sale, in catalogue order, with filters. */
export async function listProducts(f: CatalogueQuery) {
  let sellerId: string | null = null;
  if (f.seller) {
    const { data, error } = await db().from("users").select("id").eq("wallet_id", f.seller).eq("role", "seller").maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { total: 0, limit: f.limit, offset: f.offset, categories: [], rows: [] };
    sellerId = data.id;
  }

  let q = db().from("products").select(ROW, { count: "exact" }).eq("active", true);
  let cats = db().from("products").select("category").eq("active", true);
  if (f.store) {
    q = q.eq("store", f.store);
    cats = cats.eq("store", f.store);
  }
  if (sellerId) q = q.eq("seller_id", sellerId);
  if (f.category) q = q.eq("category", f.category);
  if (f.in_stock === "1") q = q.gt("stock", 0);
  // q is letters, digits, spaces and hyphens only (checked in the schema), so it is safe inside or().
  if (f.q) q = q.or(`name.ilike."*${f.q}*",bn.ilike."*${f.q}*",blurb.ilike."*${f.q}*",category.ilike."*${f.q}*"`);

  const [{ data, error, count }, { data: catRows, error: cerr }] = await Promise.all([
    q.order("id").range(f.offset, f.offset + f.limit - 1).returns<ProductRow[]>(),
    cats,
  ]);
  if (error) throw new Error(error.message);
  if (cerr) throw new Error(cerr.message);
  return {
    total: count ?? 0,
    limit: f.limit,
    offset: f.offset,
    categories: [...new Set(catRows.map((c) => c.category))].sort(),
    rows: data.map(out),
  };
}

/** One product on sale, or 404. */
export async function getProduct(id: number) {
  const { data, error } = await db().from("products").select(ROW).eq("id", id).eq("active", true).maybeSingle<ProductRow>();
  if (error) throw new Error(error.message);
  if (!data) throw new ApiError(404, "product_not_found", `No product ${id} on sale.`);
  return out(data);
}
