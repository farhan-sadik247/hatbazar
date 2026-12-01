// Groups 3 + 4, part 1: catalogue and bag (g3_catalogue_bag.sql) on PGlite, plus the filters.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { freshDb } from "../helpers/pg";

vi.mock("server-only", () => ({}));
const { stockNote } = await import("@/backend/lib/shop/catalogue");
const { bagAddBody, bagSetBody, catalogueQuery } = await import("@/backend/lib/core/schemas");
const { BAZAR_ITEMS, STORE_ITEMS } = await import("../../scripts/seed/catalogue");

let pg: PGlite;
const ids: Record<string, string> = {};

async function person(wallet: string, role: string, name = "Test " + wallet) {
  const { rows } = await pg.query<{ id: string }>(
    `select public.register_user($1, $2, $3, 'Dhaka', 'full', null, true, 'salt', 'hash', md5($1) || md5($1), 'match') as id`,
    [wallet, name, role],
  );
  ids[wallet] = rows[0].id;
  return rows[0].id;
}

async function product(store: "shop" | "market", name: string, stock: number, seller: string | null = null) {
  const { rows } = await pg.query<{ id: number }>(
    `insert into public.products (store, seller_id, name, bn, category, price, unit, stock)
     values ($1, $2, $3, 'x', 'Test', 100, 'each', $4) returning id`,
    [store, seller ? ids[seller] : null, name, stock],
  );
  return rows[0].id;
}

type R = { product_id: number; store: string | null; qty: number };
const bag = async (user: string, productId: number, qty: number, mode: "add" | "set") =>
  (await pg.query<{ r: R }>("select public.bag_set($1, $2, $3, $4) as r", [ids[user], productId, qty, mode])).rows[0].r;
const lines = async (user: string) =>
  (await pg.query<{ product_id: number; qty: number }>("select product_id, qty from public.cart_items where user_id = $1 order by product_id", [ids[user]])).rows;

let tea: number, honey: number, net: number, saree: number, lungi: number, rug: number, gone: number;

beforeAll(async () => {
  pg = await freshDb();
  await person("01711000001", "customer");
  await person("01711000002", "customer");
  await person("01611000001", "seller", "Tangail Taant Ghar");
  await person("01611000002", "seller", "Rangpur Shotoronji House");
  tea = await product("shop", "Sylhet garden tea", 60);
  honey = await product("shop", "Sundarbans honey", 3);
  net = await product("shop", "Mosquito net", 0);
  saree = await product("market", "Tangail cotton saree", 10, "01611000001");
  lungi = await product("market", "Handloom lungi", 25, "01611000001");
  rug = await product("market", "Shotoronji rug", 8, "01611000002");
  gone = await product("shop", "Taken down", 50);
  await pg.query("update public.products set active = false where id = $1", [gone]);
});

describe("products", () => {
  it("a Store item has no seller and a Bazar item must have one", async () => {
    await expect(pg.query("insert into public.products (store, seller_id, name, bn, category, price, unit, stock) values ('market', null, 'No seller', 'x', 'T', 1, 'each', 1)")).rejects.toThrow();
    await expect(
      pg.query("insert into public.products (store, seller_id, name, bn, category, price, unit, stock) values ('shop', $1, 'Has seller', 'x', 'T', 1, 'each', 1)", [ids["01611000001"]]),
    ).rejects.toThrow();
  });

  it("stock and price cannot go below zero", async () => {
    await expect(pg.query("update public.products set stock = -1 where id = $1", [tea])).rejects.toThrow();
    await expect(pg.query("update public.products set price = 0 where id = $1", [tea])).rejects.toThrow();
  });
});

describe("bag_set", () => {
  it("adds, adds again (the quantities add up), and sets", async () => {
    expect(await bag("01711000001", tea, 2, "add")).toEqual({ product_id: tea, store: "shop", qty: 2 });
    expect((await bag("01711000001", tea, 3, "add")).qty).toBe(5);
    expect((await bag("01711000001", tea, 1, "set")).qty).toBe(1);
  });

  it("refuses more than the stock, and a sold-out item", async () => {
    await expect(bag("01711000001", honey, 4, "add")).rejects.toThrow(/out_of_stock:3/);
    expect((await bag("01711000001", honey, 3, "add")).qty).toBe(3);
    await expect(bag("01711000001", honey, 1, "add")).rejects.toThrow(/out_of_stock:3/); // 3 + 1
    await expect(bag("01711000001", net, 1, "add")).rejects.toThrow(/out_of_stock:0/);
  });

  it("refuses more than 20 of one item", async () => {
    await expect(bag("01711000001", tea, 21, "set")).rejects.toThrow(/qty_limit/);
  });

  it("refuses a product that is not on sale or does not exist", async () => {
    await expect(bag("01711000001", gone, 1, "add")).rejects.toThrow(/not_found/);
    await expect(bag("01711000001", 99999, 1, "add")).rejects.toThrow(/not_found/);
  });

  it("set 0 removes the line (and removing a missing line is fine)", async () => {
    expect((await bag("01711000001", honey, 0, "set")).qty).toBe(0);
    expect((await lines("01711000001")).map((l) => l.product_id)).toEqual([tea]);
    expect((await bag("01711000001", gone, 0, "set")).qty).toBe(0);
  });

  it("a Bazar bag holds one seller; the Store bag is separate", async () => {
    expect((await bag("01711000001", saree, 1, "add")).store).toBe("market");
    expect((await bag("01711000001", lungi, 2, "add")).qty).toBe(2); // same seller: fine
    await expect(bag("01711000001", rug, 1, "add")).rejects.toThrow(/other_seller:Tangail Taant Ghar/);
    expect((await lines("01711000001")).map((l) => l.product_id)).toEqual([tea, saree, lungi]); // Store tea still there
  });

  it("once the Bazar bag is emptied, another seller is fine", async () => {
    await bag("01711000001", saree, 0, "set");
    await bag("01711000001", lungi, 0, "set");
    expect((await bag("01711000001", rug, 1, "add")).qty).toBe(1);
  });

  it("each shopper has their own bags", async () => {
    expect((await bag("01711000002", saree, 1, "add")).qty).toBe(1); // another shopper, another seller: fine
    expect((await lines("01711000002")).map((l) => l.product_id)).toEqual([saree]);
  });

  it("is not callable by anon or authenticated", async () => {
    const g = await pg.query(
      "select grantee from information_schema.routine_privileges where routine_name = 'bag_set' and grantee in ('anon', 'authenticated', 'PUBLIC')",
    );
    expect(g.rows).toEqual([]);
  });
});

describe("seed_reset empties the catalogue and bags", () => {
  it("and product ids start again at 1", async () => {
    await pg.query("select public.seed_reset('reset hatbazar test data')");
    expect((await pg.query("select 1 from public.products")).rows).toEqual([]);
    expect((await pg.query("select 1 from public.cart_items")).rows).toEqual([]);
    await person("01711000009", "customer");
    expect(await product("shop", "First again", 1)).toBe(1);
  });
});

describe("catalogue filters and data", () => {
  it("search accepts words in English and Bangla, refuses punctuation", () => {
    expect(catalogueQuery.parse({ q: "tea" }).q).toBe("tea");
    expect(catalogueQuery.parse({ q: "শাড়ি" }).q).toBe("শাড়ি");
    expect(catalogueQuery.safeParse({ q: 'tea",name.eq.x' }).success).toBe(false);
    expect(catalogueQuery.safeParse({ q: "a(b)" }).success).toBe(false);
  });

  it("seller takes a seller code or a wallet id", () => {
    expect(catalogueQuery.parse({ seller: "S-01611000001" }).seller).toBe("01611000001");
    expect(catalogueQuery.parse({ seller: "01611000002" }).seller).toBe("01611000002");
    expect(catalogueQuery.safeParse({ seller: "S-123" }).success).toBe(false);
    expect(catalogueQuery.safeParse({ stoer: "shop" }).success).toBe(false);
  });

  it("bag bodies: qty 1-20 to add (default 1), 0-20 to set", () => {
    expect(bagAddBody.parse({ product_id: 3 })).toEqual({ product_id: 3, qty: 1 });
    expect(bagAddBody.safeParse({ product_id: 3, qty: 0 }).success).toBe(false);
    expect(bagSetBody.parse({ qty: 0 })).toEqual({ qty: 0 });
    expect(bagSetBody.safeParse({ qty: 21 }).success).toBe(false);
  });

  it("stock notes", () => {
    expect(stockNote(0)).toBe("Sold out");
    expect(stockNote(3)).toBe("Only 3 left");
    expect(stockNote(6)).toBeNull();
  });

  it("the seed catalogue: 13 Store items, 12 Bazar items from the four test sellers, valid prices", () => {
    expect(STORE_ITEMS).toHaveLength(13);
    expect(BAZAR_ITEMS).toHaveLength(12);
    expect(new Set(BAZAR_ITEMS.map((i) => i.seller))).toEqual(new Set(["01611000001", "01611000002", "01611000003", "01611000004"]));
    for (const i of [...STORE_ITEMS, ...BAZAR_ITEMS]) {
      expect(Number.isInteger(i.price) && i.price > 0).toBe(true);
      expect(i.stock).toBeGreaterThanOrEqual(0);
    }
    expect(BAZAR_ITEMS.find((i) => i.name === "Cane armchair")?.price).toBe(6_500); // over Tk 5,000: high_cod on COD (part 5)
  });
});
