// The fictional catalogue (docs/REFERENCE.md 2.6): Hatbazar Store items (Group 3) and Bazar
// listings by the four test sellers (Group 4). Prices in whole taka. Used by `npm run seed:basics`
// (adds it when the catalogue is empty) and `npm run seed -- --reset`. Product ids start at 1 in
// this order after a reset, so Postman can use fixed ids (1 = tea, 14 = Tangail cotton saree).
import type { SupabaseClient } from "@supabase/supabase-js";

type Item = { name: string; bn: string; blurb: string; category: string; price: number; unit: string; stock: number };

export const STORE_ITEMS: Item[] = [
  { name: "Sylhet garden tea", bn: "চা", blurb: "Strong black tea from a Sylhet garden.", category: "Grocery", price: 320, unit: "400 g", stock: 60 },
  { name: "Mustard oil", bn: "তেল", blurb: "Cold-pressed, for cooking and bharta.", category: "Grocery", price: 290, unit: "1 l", stock: 50 },
  { name: "Chinigura rice", bn: "চাল", blurb: "Small, fragrant rice for polao.", category: "Grocery", price: 360, unit: "2 kg", stock: 40 },
  { name: "Masoor dal", bn: "ডাল", blurb: "Red lentils.", category: "Grocery", price: 150, unit: "1 kg", stock: 80 },
  { name: "Turmeric powder", bn: "হলুদ", blurb: "Ground turmeric.", category: "Grocery", price: 120, unit: "200 g", stock: 70 },
  { name: "Khejur gur", bn: "গুড়", blurb: "Date-palm jaggery, winter batch.", category: "Grocery", price: 380, unit: "500 g", stock: 3 },
  { name: "Sundarbans honey", bn: "মধু", blurb: "Wild honey from the mangrove edge.", category: "Grocery", price: 650, unit: "500 g", stock: 25 },
  { name: "Cotton gamchha", bn: "গামছা", blurb: "Checked cotton towel.", category: "Home", price: 220, unit: "each", stock: 45 },
  { name: "Jute tote bag", bn: "পাট", blurb: "Sturdy jute shopping bag.", category: "Crafts", price: 450, unit: "each", stock: 30 },
  { name: "Clay water jug", bn: "কলস", blurb: "Keeps water cool.", category: "Crafts", price: 480, unit: "each", stock: 12 },
  { name: "Bamboo basket", bn: "ঝুড়ি", blurb: "Hand-woven bamboo basket.", category: "Crafts", price: 390, unit: "each", stock: 20 },
  { name: "Nakshi kantha cushion cover", bn: "কাঁথা", blurb: "Embroidered cushion cover.", category: "Crafts", price: 650, unit: "each", stock: 15 },
  { name: "Mosquito net, double bed", bn: "মশারি", blurb: "Cotton net for a double bed.", category: "Home", price: 750, unit: "each", stock: 0 },
];

export const BAZAR_ITEMS: (Item & { seller: string })[] = [
  { seller: "01611000001", name: "Tangail cotton saree", bn: "শাড়ি", blurb: "Handloom cotton, everyday wear.", category: "Textiles", price: 2_400, unit: "each", stock: 10 },
  { seller: "01611000001", name: "Half-silk Tangail saree", bn: "শাড়ি", blurb: "Half-silk with a woven border.", category: "Textiles", price: 4_800, unit: "each", stock: 6 },
  { seller: "01611000001", name: "Handloom lungi", bn: "লুঙ্গি", blurb: "Checked handloom lungi.", category: "Textiles", price: 850, unit: "each", stock: 25 },
  { seller: "01611000002", name: "Shotoronji rug 4x6 ft", bn: "শতরঞ্জি", blurb: "Flat-woven cotton rug from Rangpur.", category: "Rugs", price: 3_200, unit: "each", stock: 8 },
  { seller: "01611000002", name: "Shotoronji runner", bn: "শতরঞ্জি", blurb: "Long, narrow runner.", category: "Rugs", price: 1_450, unit: "each", stock: 12 },
  { seller: "01611000002", name: "Shotoronji wall hanging", bn: "ঝালর", blurb: "Small woven wall piece.", category: "Rugs", price: 1_800, unit: "each", stock: 5 },
  { seller: "01611000003", name: "Himsagar mangoes", bn: "আম", blurb: "Seasonal, from a Rajshahi orchard.", category: "Fruit", price: 1_100, unit: "5 kg", stock: 30 },
  { seller: "01611000003", name: "Langra mangoes", bn: "আম", blurb: "Seasonal, from a Rajshahi orchard.", category: "Fruit", price: 2_000, unit: "10 kg", stock: 15 },
  { seller: "01611000003", name: "Green mango pickle", bn: "আচার", blurb: "Mustard-oil pickle.", category: "Fruit", price: 320, unit: "400 g", stock: 40 },
  { seller: "01611000004", name: "Cane mora stool", bn: "মোড়া", blurb: "Low cane stool.", category: "Furniture", price: 1_200, unit: "each", stock: 10 },
  { seller: "01611000004", name: "Cane armchair", bn: "চেয়ার", blurb: "Woven cane armchair.", category: "Furniture", price: 6_500, unit: "each", stock: 4 },
  { seller: "01611000004", name: "Hogla leaf mat", bn: "হোগলা", blurb: "Woven hogla-leaf floor mat.", category: "Furniture", price: 650, unit: "each", stock: 20 },
];

/** Adds the catalogue when the products table is empty. Returns how many products were added. */
export async function seedCatalogue(client: SupabaseClient): Promise<number> {
  const { count, error: cerr } = await client.from("products").select("id", { count: "exact", head: true });
  if (cerr) throw new Error(cerr.message);
  if ((count ?? 0) > 0) return 0;

  const { data: sellers, error: serr } = await client
    .from("users")
    .select("id, wallet_id")
    .in("wallet_id", [...new Set(BAZAR_ITEMS.map((i) => i.seller))]);
  if (serr) throw new Error(serr.message);
  const sellerId = new Map(sellers.map((s) => [s.wallet_id, s.id]));

  const rows = [
    ...STORE_ITEMS.map((i) => ({ store: "shop", seller_id: null, ...i })),
    ...BAZAR_ITEMS.map(({ seller, ...i }) => {
      const id = sellerId.get(seller);
      if (!id) throw new Error(`Seller ${seller} is missing: create the test people first.`);
      return { store: "market", seller_id: id, ...i };
    }),
  ];
  // One insert keeps the order, so ids are 1..25 after a reset.
  const { error } = await client.from("products").insert(rows);
  if (error) throw new Error(error.message);
  return rows.length;
}
