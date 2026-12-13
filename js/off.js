// Open Food Facts — free, open food database with millions of packaged products (no key needed).
const BASE = "https://world.openfoodfacts.org";

function toFood(p) {
  const nm = p.nutriments || {};
  const hasServing = nm["energy-kcal_serving"] != null;
  const sfx = hasServing ? "_serving" : "_100g";
  const g = (k) => +nm[k + sfx] || 0;
  const tags = [];
  if (+p.nova_group === 4) tags.push("upf");
  const cats = (p.categories_tags || []).join(" ");
  if (/beverage|drink/.test(cats)) tags.push("drink");
  if (/sweet|candy|confection|chocolate|biscuit|dessert/.test(cats)) tags.push("sweet");
  const map = { "en:milk": "dairy", "en:gluten": "gluten", "en:eggs": "egg", "en:peanuts": "peanut", "en:nuts": "nuts", "en:soybeans": "soy", "en:fish": "fish", "en:crustaceans": "shellfish", "en:molluscs": "shellfish", "en:sesame-seeds": "sesame" };
  for (const a of p.allergens_tags || []) if (map[a]) tags.push("a:" + map[a]);
  if (/meat|chicken|beef|pork|ham|sausage/.test(cats)) tags.push("meat", "animal");
  return {
    id: "off" + (p.code || Math.random()),
    name: [p.product_name, p.brands?.split(",")[0]].filter(Boolean).join(" · ") || "Unnamed product",
    emoji: "🛒",
    serving: hasServing ? p.serving_size || "1 serving" : "100 g",
    image: p.image_small_url,
    n: {
      kcal: g("energy-kcal"), sugar: g("sugars"), carbs: g("carbohydrates"), fat: g("fat"), satFat: g("saturated-fat"),
      protein: g("proteins"), fiber: g("fiber"), sodium: g("sodium") * 1000, caffeine: g("caffeine") * 1000, alcohol: g("alcohol"),
    },
    tags, source: "off",
  };
}

const FIELDS = "code,product_name,brands,nutriments,serving_size,image_small_url,allergens_tags,nova_group,categories_tags";

export async function searchOFF(term) {
  const url = `${BASE}/cgi/search.pl?search_terms=${encodeURIComponent(term)}&search_simple=1&action=process&json=1&page_size=12&fields=${FIELDS}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Food database is busy — try again.");
  const j = await res.json();
  return (j.products || []).filter((p) => p.product_name && p.nutriments && p.nutriments["energy-kcal_100g"] != null).map(toFood);
}

export async function barcodeOFF(code) {
  const res = await fetch(`${BASE}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`);
  const j = await res.json();
  if (j.status !== 1) return null;
  return toFood({ ...j.product, code });
}
