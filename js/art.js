// Recipe pictures: real photos when we have one, otherwise a cute drawing made from the ingredients.
import { esc } from "./ui.js";

const ING = [
  [/blueberr|berries|berry/i, "🫐"], [/strawberr/i, "🍓"], [/banana/i, "🍌"], [/apple/i, "🍎"], [/mango/i, "🥭"], [/lemon|lime/i, "🍋"],
  [/egg/i, "🥚"], [/spinach|lettuce|greens|kale/i, "🥬"], [/broccoli/i, "🥦"], [/carrot/i, "🥕"], [/tomato|salsa/i, "🍅"], [/avocado/i, "🥑"],
  [/cucumber/i, "🥒"], [/sweet potato/i, "🍠"], [/potato/i, "🥔"], [/pepper/i, "🫑"], [/onion/i, "🧅"], [/garlic/i, "🧄"], [/mushroom/i, "🍄"],
  [/corn/i, "🌽"], [/chicken/i, "🍗"], [/turkey|beef|steak/i, "🥩"], [/salmon|tuna|fish/i, "🐟"], [/shrimp|prawn/i, "🦐"],
  [/chickpea|lentil|bean/i, "🫘"], [/tofu/i, "🧈"], [/rice/i, "🍚"], [/quinoa|oats|granola/i, "🌾"], [/pasta|noodle/i, "🍝"],
  [/tortilla|wrap|pita|flatbread/i, "🫓"], [/bread|toast/i, "🍞"], [/cheese|mozzarella/i, "🧀"], [/yogurt|milk/i, "🥛"],
  [/peanut/i, "🥜"], [/almond|nut/i, "🌰"], [/chocolate|cocoa/i, "🍫"], [/honey/i, "🍯"], [/mint|herb|parsley|basil|thyme/i, "🌿"],
  [/coconut/i, "🥥"], [/ginger/i, "🫚"], [/ice/i, "🧊"], [/olive/i, "🫒"],
];

const SCENES = {
  breakfast: ["#ffe7c2", "#ffc9a8"], lunch: ["#d7f5e6", "#a8e6cb"], dinner: ["#e6defe", "#c4b5fd"],
  snack: ["#ffe0ea", "#ffb3c8"], drink: ["#dbf0ff", "#a9d8fb"],
};

export function ingredientEmojis(r, max = 5) {
  const out = [];
  for (const line of r.ingredients || []) {
    for (const [re, em] of ING) if (re.test(line) && !out.includes(em)) { out.push(em); break; }
    if (out.length >= max) break;
  }
  return out;
}

// Large picture (modal hero) or small thumbnail. photo = a real photo URL (falls back to the drawing if it fails to load).
export function recipeArt(r, { size = "hero", photo } = {}) {
  const [c1, c2] = SCENES[r.meal] || SCENES.lunch;
  if (photo) return `<div class="rart ${size}" style="background:radial-gradient(circle at 30% 20%, ${c1}, ${c2})"><img src="${esc(photo)}" alt="${esc(r.name)}" loading="lazy" onerror="this.remove()"></div>`;
  const ems = ingredientEmojis(r, size === "hero" ? 5 : 0);
  const spots = [[14, 22, -14], [80, 18, 12], [10, 72, 10], [86, 70, -10], [50, 12, 0]];
  return `<div class="rart ${size}" style="background:radial-gradient(circle at 30% 20%, ${c1}, ${c2})" role="img" aria-label="${esc(r.name)}">
    <div class="plate"><span>${r.emoji}</span></div>
    ${ems.map((e, i) => `<span class="ing" style="left:${spots[i][0]}%;top:${spots[i][1]}%;transform:translate(-50%,-50%) rotate(${spots[i][2]}deg)">${e}</span>`).join("")}
  </div>`;
}
