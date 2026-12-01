// Group 4, part 4: restock_product() (g4_seller_listings.sql) on PGlite, and the listing bodies.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { listingCreateBody, listingUpdateBody, sellerOrdersQuery } from "@/backend/lib/core/schemas";
import { freshDb } from "../helpers/pg";

let pg: PGlite;
const ids: Record<string, string> = {};

async function person(wallet: string, role: string) {
  const { rows } = await pg.query<{ id: string }>(
    `select public.register_user($1, 'Test ' || $1, $2, 'Dhaka', 'full', null, true, 'salt', 'hash', md5($1) || md5($1), 'match') as id`,
    [wallet, role],
  );
  ids[wallet] = rows[0].id;
}
const restock = async (product: number, seller: string, add: number) =>
  (await pg.query<{ s: number }>("select public.restock_product($1, $2, $3) as s", [product, ids[seller], add])).rows[0].s;

let saree: number, tea: number;

beforeAll(async () => {
  pg = await freshDb();
  await person("01611000001", "seller");
  await person("01611000002", "seller");
  const a = await pg.query<{ id: number }>(
    "insert into public.products (store, seller_id, name, bn, category, price, unit, stock) values ('market', $1, 'Saree', 'শাড়ি', 'Textiles', 2400, 'each', 5) returning id",
    [ids["01611000001"]],
  );
  saree = a.rows[0].id;
  const b = await pg.query<{ id: number }>("insert into public.products (store, name, bn, category, price, unit, stock) values ('shop', 'Tea', 'চা', 'Grocery', 320, '400 g', 10) returning id");
  tea = b.rows[0].id;
});

describe("restock_product", () => {
  it("adds and removes stock for the listing's own seller", async () => {
    expect(await restock(saree, "01611000001", 7)).toBe(12);
    expect(await restock(saree, "01611000001", -2)).toBe(10);
  });

  it("refuses to go below zero, and changes nothing", async () => {
    await expect(restock(saree, "01611000001", -11)).rejects.toThrow(/stock_below_zero:10/);
    expect(await restock(saree, "01611000001", 0)).toBe(10);
  });

  it("another seller, or a Store item, is 'not found'", async () => {
    await expect(restock(saree, "01611000002", 5)).rejects.toThrow(/listing_not_found/);
    await expect(restock(tea, "01611000001", 5)).rejects.toThrow(/listing_not_found/);
  });

  it("is not callable by anon or authenticated", async () => {
    const g = await pg.query(
      "select grantee from information_schema.routine_privileges where routine_name = 'restock_product' and grantee in ('anon', 'authenticated', 'PUBLIC')",
    );
    expect(g.rows).toEqual([]);
  });
});

describe("listing bodies", () => {
  const good = { name: "Jamdani saree", bn: "জামদানি", category: "Textiles", price: 7_500, unit: "each", stock: 3 };

  it("a new listing needs name, Bangla word, category, price, unit and stock; blurb is optional", () => {
    expect(listingCreateBody.parse(good)).toEqual({ ...good, blurb: "" });
    expect(listingCreateBody.safeParse({ ...good, price: 0 }).success).toBe(false);
    expect(listingCreateBody.safeParse({ ...good, price: 99.5 }).success).toBe(false);
    expect(listingCreateBody.safeParse({ ...good, category: "Saree!" }).success).toBe(false);
    expect(listingCreateBody.safeParse({ ...good, stock: -1 }).success).toBe(false);
  });

  it("an update changes only what is sent; stock only through add_stock", () => {
    expect(listingUpdateBody.parse({ price: 6_900 })).toEqual({ price: 6_900 });
    expect(listingUpdateBody.parse({ add_stock: -2, active: false })).toEqual({ add_stock: -2, active: false });
    expect(listingUpdateBody.safeParse({}).success).toBe(false);
    expect(listingUpdateBody.safeParse({ stock: 50 }).success).toBe(false); // use add_stock
    expect(listingUpdateBody.safeParse({ add_stock: 0 }).success).toBe(false);
    expect(listingUpdateBody.safeParse({ seller_id: "x" }).success).toBe(false); // cannot move a listing to another seller
  });

  it("seller order filter", () => {
    expect(sellerOrdersQuery.parse({ status: "paid" })).toEqual({ status: "paid", limit: 50 });
    expect(sellerOrdersQuery.safeParse({ status: "shipped" }).success).toBe(false);
  });
});
