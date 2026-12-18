// Onboarding quiz. Each question: id, section, q, type, options, hint, when(profile) -> bool
// types: text, number, single, multi, time, height, weight, textarea, scale
const yesNo = [["yes", "Yes"], ["no", "No"]];

export const QUIZ = [
  // ---- About you
  { id: "nickname", section: "About you", q: "What should we call you?", type: "text", placeholder: "Your name or nickname" },
  { id: "age", section: "About you", q: "How old are you?", type: "number", min: 8, max: 110, unit: "years" },
  { id: "sex", section: "About you", q: "What's your sex?", hint: "This helps us estimate how much energy your body needs.", type: "single",
    options: [["female", "Female"], ["male", "Male"], ["other", "Prefer not to say"]] },
  { id: "units", section: "About you", q: "Which units do you use?", type: "single",
    options: [["metric", "Metric (kg, cm)"], ["imperial", "Imperial (lb, ft/in)"]] },
  { id: "height", section: "About you", q: "How tall are you?", type: "height" },
  { id: "weight", section: "About you", q: "How much do you weigh?", hint: "Totally private — only you can see this.", type: "weight" },
  { id: "pregnant", section: "About you", q: "Are you pregnant or breastfeeding?", type: "single",
    options: [["no", "No"], ["pregnant", "Pregnant"], ["breastfeeding", "Breastfeeding"]], when: (p) => p.sex === "female" && p.age >= 14 },

  // ---- What to control
  { id: "control", section: "Your goals", q: "What do you want to keep an eye on?", hint: "Pick as many as you like — you can change this anytime.", type: "multi",
    options: [["sugar", "🍬 Sugar"], ["kcal", "🔥 Calories"], ["carbs", "🍞 Carbs"], ["sodium", "🧂 Salt / sodium"], ["satFat", "🧈 Saturated fat"],
      ["fat", "🥓 Total fat"], ["caffeine", "☕ Caffeine"], ["alcohol", "🍷 Alcohol"], ["treats", "🍩 Junk food / treats"]] },
  { id: "goal", section: "Your goals", q: "What are your goals?", hint: "Pick as many as you like! (For your weight, pick just one: lose, stay or gain.)", type: "multi",
    exclusive: [["lose", "maintain", "gain"]],
    options: [["lose", "⚖️ Lose some weight"], ["maintain", "🙂 Stay where I am, just healthier"], ["gain", "📈 Gain weight"],
      ["muscle", "💪 Build muscle"], ["energy", "⚡ Have more energy"], ["lessSugar", "🍬 Eat less sugar"], ["lessJunk", "🍟 Eat less junk food"],
      ["veggies", "🥦 Eat more fruit & veggies"], ["water", "💧 Drink more water"], ["cook", "🍳 Cook more at home"], ["sleep", "😴 Sleep better"],
      ["mood", "😊 Feel happier & less stressed"], ["sport", "🏅 Do better at sports"], ["skin", "✨ Clearer skin"], ["gut", "🫶 Better digestion"],
      ["condition", "🩺 Manage a health condition"], ["habits", "🌱 Build better habits"]] },
  { id: "pace", section: "Your goals", q: "How fast do you want to change?", type: "single",
    options: [["gentle", "🐢 Slow & gentle"], ["steady", "🚶 Steady"], ["fast", "🏃 A bit faster"]], when: (p) => hasGoal(p, "lose") || hasGoal(p, "gain") },
  { id: "goalWeight", section: "Your goals", q: "Do you have a goal weight?", hint: "Optional — leave blank if not.", type: "weight", optional: true,
    when: (p) => hasGoal(p, "lose") || hasGoal(p, "gain") },
  { id: "why", section: "Your goals", q: "Why does this matter to you?", hint: "We'll remind you of this on tough days 💛", type: "textarea", optional: true,
    placeholder: "e.g. I want more energy to play with my kids" },

  // ---- Health
  { id: "conditions", section: "Your health", q: "Do you have any of these?", type: "multi", none: "none",
    options: [["none", "None of these"], ["t1d", "Type 1 diabetes"], ["t2d", "Type 2 diabetes"], ["prediabetes", "Prediabetes"],
      ["hypertension", "High blood pressure"], ["cholesterol", "High cholesterol"], ["heart", "Heart disease"], ["kidney", "Kidney disease"],
      ["pcos", "PCOS"], ["thyroid", "Thyroid condition"], ["ibs", "IBS (irritable bowel)"], ["gerd", "Acid reflux"], ["anemia", "Anemia"],
      ["gout", "Gout"], ["fattyliver", "Fatty liver"], ["migraine", "Migraines"], ["adhd", "ADHD"], ["anxiety", "Anxiety"], ["depression", "Depression"]] },
  { id: "diabetesMeds", section: "Your health", q: "Do you take insulin or diabetes medicine?", type: "single", options: yesNo,
    when: (p) => (p.conditions || []).some((c) => ["t1d", "t2d", "prediabetes"].includes(c)) },
  { id: "carbLimit", section: "Your health", q: "Did your doctor give you a daily carb target?", hint: "Leave blank if not — we'll use a sensible default.", type: "number", unit: "g carbs / day", optional: true,
    when: (p) => (p.conditions || []).some((c) => ["t1d", "t2d", "prediabetes"].includes(c)) },
  { id: "allergies", section: "Your health", q: "Any food allergies or intolerances?", type: "multi", none: "none",
    options: [["none", "None"], ["dairy", "🥛 Milk allergy"], ["lactose", "🥛 Lactose intolerance"], ["celiac", "🌾 Celiac disease"], ["gluten", "🌾 Gluten intolerance"],
      ["egg", "🥚 Eggs"], ["peanut", "🥜 Peanuts"],
      ["nuts", "🌰 Tree nuts"], ["soy", "🫘 Soy"], ["fish", "🐟 Fish"], ["shellfish", "🦐 Shellfish"], ["sesame", "⚪ Sesame"]] },
  { id: "meds", section: "Your health", q: "Do you take any regular medication?", hint: "Optional. Some medicines interact with caffeine, alcohol or grapefruit.", type: "text", optional: true, placeholder: "e.g. none, or the name" },
  { id: "edHistory", section: "Your health", q: "Have you ever struggled with an eating disorder or a hard relationship with food?",
    hint: "If yes, Nibble will hide calorie numbers and focus on gentle, positive habits instead.", type: "single",
    options: [["no", "No"], ["yes", "Yes"], ["skip", "I'd rather not say"]] },
  { id: "sleep", section: "Your health", q: "How many hours do you usually sleep?", type: "single",
    options: [["<5", "Less than 5"], ["5-6", "5–6"], ["7-8", "7–8"], ["9+", "9 or more"]] },
  { id: "stress", section: "Your health", q: "How stressed do you feel most days?", type: "scale", min: 1, max: 5, labels: ["Chill 😌", "Super stressed 😵"] },

  // ---- Eating habits
  { id: "meals", section: "How you eat", q: "How many meals do you eat a day?", type: "single", options: [["1", "1"], ["2", "2"], ["3", "3"], ["4", "4+"]] },
  { id: "snacks", section: "How you eat", q: "How many snacks a day?", type: "single", options: [["0", "None"], ["1", "1"], ["2", "2"], ["3", "3+"]] },
  { id: "breakfast", section: "How you eat", q: "Do you usually eat breakfast?", type: "single", options: [["yes", "Yes, most days"], ["sometimes", "Sometimes"], ["no", "Rarely"]] },
  { id: "portion", section: "How you eat", q: "How big are your portions usually?", type: "single",
    options: [["small", "Small"], ["medium", "Medium"], ["large", "Large"], ["seconds", "I often go back for seconds"]] },
  { id: "eatPerDay", section: "How you eat", q: "Roughly how much do you eat per day right now?", hint: "Best guess is fine!", type: "single",
    options: [["light", "Light — I often skip meals"], ["normal", "Normal"], ["lots", "Quite a lot"], ["unsure", "No idea"]] },
  { id: "sodas", section: "How you eat", q: "How many sugary drinks (soda, juice, energy drinks, sweet coffee) a day?", type: "single",
    options: [["0", "None"], ["1", "1"], ["2", "2"], ["3", "3 or more"]] },
  { id: "sweets", section: "How you eat", q: "How often do you eat sweets or desserts?", type: "single",
    options: [["rarely", "Rarely"], ["weekly", "A few times a week"], ["daily", "Every day"], ["multi", "Several times a day"]] },
  { id: "coffee", section: "How you eat", q: "How many caffeinated drinks a day?", type: "single", options: [["0", "None"], ["1", "1"], ["2", "2"], ["3", "3+"]] },
  { id: "drinks", section: "How you eat", q: "How often do you drink alcohol?", type: "single",
    options: [["never", "Never"], ["monthly", "Once in a while"], ["weekly", "Weekly"], ["daily", "Most days"]], when: (p) => p.age >= 18 },
  { id: "water", section: "How you eat", q: "How many glasses of water a day?", type: "single", options: [["1", "0–2"], ["4", "3–5"], ["7", "6–8"], ["9", "8+"]] },
  { id: "fastFood", section: "How you eat", q: "How often do you eat fast food or takeout?", type: "single",
    options: [["rarely", "Rarely"], ["weekly", "Once a week"], ["often", "2–4 times a week"], ["daily", "Almost daily"]] },
  { id: "lateEating", section: "How you eat", q: "Do you snack late at night?", type: "single", options: [["no", "Not really"], ["sometimes", "Sometimes"], ["often", "Often"]] },
  { id: "emotional", section: "How you eat", q: "Do you eat when you're bored, stressed or sad?", type: "single", options: [["no", "Rarely"], ["sometimes", "Sometimes"], ["often", "Often"]] },
  { id: "cravings", section: "How you eat", q: "What do you crave most?", type: "multi",
    options: [["sweet", "🍫 Sweet"], ["salty", "🥨 Salty"], ["fried", "🍟 Fried"], ["carbs", "🍝 Bread & pasta"], ["soda", "🥤 Fizzy drinks"], ["cheese", "🧀 Cheesy"], ["none", "Not much"]] },

  // ---- Food likes
  { id: "dietStyle", section: "Food you love", q: "Do you follow a diet style?", hint: "Pick all that apply.", type: "multi", none: "none",
    exclusive: [["vegetarian", "vegan", "pescatarian"]],
    options: [["none", "No, I eat everything"], ["vegetarian", "Vegetarian"], ["vegan", "Vegan"], ["pescatarian", "Pescatarian"],
      ["halal", "Halal"], ["kosher", "Kosher"], ["keto", "Low-carb / keto"], ["mediterranean", "Mediterranean"]] },
  { id: "cuisines", section: "Food you love", q: "Which cuisines do you love?", type: "multi",
    options: [["american", "🍔 American"], ["mexican", "🌮 Mexican"], ["italian", "🍝 Italian"], ["chinese", "🥡 Chinese"], ["japanese", "🍣 Japanese"],
      ["korean", "🍜 Korean"], ["indian", "🍛 Indian"], ["thai", "🍲 Thai"], ["mediterranean", "🫒 Mediterranean"], ["middleeastern", "🧆 Middle Eastern"],
      ["brazilian", "🇧🇷 Brazilian"], ["french", "🥐 French"]] },
  { id: "favFoods", section: "Food you love", q: "What are your all-time favourite foods?", hint: "We'll find healthier versions you'll actually enjoy.", type: "text", placeholder: "e.g. pizza, mangoes, pasta, chicken" },
  { id: "dislikes", section: "Food you love", q: "Any foods you really don't like?", type: "text", optional: true, placeholder: "e.g. mushrooms, olives" },
  { id: "proteins", section: "Food you love", q: "Which proteins do you enjoy?", type: "multi",
    options: [["chicken", "🍗 Chicken"], ["beef", "🥩 Beef"], ["pork", "🥓 Pork"], ["fish", "🐟 Fish"], ["seafood", "🦐 Seafood"], ["eggs", "🥚 Eggs"],
      ["tofu", "🧈 Tofu"], ["beans", "🫘 Beans & lentils"], ["dairy", "🧀 Dairy"]] },
  { id: "veggies", section: "Food you love", q: "How do you feel about vegetables?", type: "single",
    options: [["love", "Love them 🥦"], ["some", "Some are okay"], ["hate", "Not a fan 😅"]] },
  { id: "fruit", section: "Food you love", q: "How much fruit do you eat?", type: "single", options: [["none", "Rarely"], ["some", "A piece or two a week"], ["daily", "Daily"]] },

  // ---- Cooking & life
  { id: "cookSkill", section: "Cooking & life", q: "How comfy are you in the kitchen?", type: "single",
    options: [["none", "I can barely boil water"], ["basic", "Basic stuff"], ["good", "Pretty good"], ["chef", "Chef mode 👩‍🍳"]] },
  { id: "cookTime", section: "Cooking & life", q: "How much time can you spend cooking a meal?", type: "single",
    options: [["10", "Under 10 min"], ["20", "About 20 min"], ["40", "30–45 min"], ["60", "An hour+ is fine"]] },
  { id: "budget", section: "Cooking & life", q: "What's your food budget like?", type: "single", options: [["tight", "Tight"], ["moderate", "Moderate"], ["flexible", "Flexible"]] },
  { id: "whoCooks", section: "Cooking & life", q: "Who usually makes your food?", hint: "Pick all that apply.", type: "multi",
    options: [["me", "Me"], ["family", "Family / partner"], ["school", "School / work cafeteria"], ["takeout", "Mostly takeout"]] },
  { id: "occupation", section: "Cooking & life", q: "What does a normal day look like?", hint: "Pick all that apply.", type: "multi",
    options: [["student", "📚 Student"], ["desk", "💻 Desk job"], ["active", "🧱 On my feet at work"], ["home", "🏠 At home / caregiving"], ["mixed", "🔀 It varies"]] },
  { id: "wake", section: "Cooking & life", q: "What time do you usually wake up?", type: "time", def: "07:00" },
  { id: "bed", section: "Cooking & life", q: "What time do you usually go to bed?", type: "time", def: "23:00" },
  { id: "busyStart", section: "Cooking & life", q: "When does school/work usually start?", type: "time", def: "08:30", optional: true, when: (p) => !homeOnly(p) },
  { id: "busyEnd", section: "Cooking & life", q: "And when does it end?", type: "time", def: "16:30", optional: true, when: (p) => !homeOnly(p) },
  { id: "busyDays", section: "Cooking & life", q: "Which days are school/work days?", type: "multi", when: (p) => !homeOnly(p),
    options: [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]] },

  // ---- Movement
  { id: "activity", section: "Movement", q: "How active are you right now?", type: "single",
    options: [["sedentary", "Mostly sitting"], ["light", "Lightly active (walks, light chores)"], ["moderate", "Exercise 3–4×/week"],
      ["active", "Exercise 5–6×/week"], ["athlete", "Very active / athlete"]] },
  { id: "fitness", section: "Movement", q: "How would you rate your fitness level?", type: "single",
    options: [["beginner", "Beginner"], ["intermediate", "Intermediate"], ["advanced", "Advanced"]] },
  { id: "exerciseLikes", section: "Movement", q: "What kinds of movement do you enjoy (or want to try)?", type: "multi",
    options: [["walking", "🚶 Walking"], ["running", "🏃 Running"], ["strength", "🏋️ Strength"], ["yoga", "🧘 Yoga"], ["dance", "💃 Dancing"],
      ["cycling", "🚲 Cycling"], ["swimming", "🏊 Swimming"], ["hiit", "🔥 HIIT"], ["sports", "⚽ Sports"]] },
  { id: "exerciseDays", section: "Movement", q: "How many days a week do you want to move?", type: "single",
    options: [["2", "2 days"], ["3", "3 days"], ["4", "4 days"], ["5", "5 days"], ["6", "6+ days"]] },
  { id: "exerciseTime", section: "Movement", q: "When do you prefer to work out?", hint: "Pick all that apply.", type: "multi", none: "any",
    options: [["morning", "🌅 Morning"], ["afternoon", "☀️ Afternoon"], ["evening", "🌙 Evening"], ["any", "Whenever"]] },
  { id: "equipment", section: "Movement", q: "What can you use?", type: "multi",
    options: [["none", "Nothing — just me"], ["dumbbells", "Dumbbells"], ["gym", "A gym"], ["bike", "A bike"], ["pool", "A pool"], ["outdoors", "Safe outdoor space"]] },
  { id: "injuries", section: "Movement", q: "Any injuries or pain we should work around?", type: "text", optional: true, placeholder: "e.g. bad knee, lower back" },

  // ---- Coaching style
  { id: "tone", section: "Your coach", q: "How should Nibble talk to you?", hint: "Pick all that apply — like gentle AND funny.", type: "multi",
    options: [["gentle", "💗 Gentle & encouraging"], ["cheer", "📣 Hype me up!"], ["direct", "🎯 Straight to the point"], ["funny", "😄 Make me laugh"]] },
  { id: "customTargets", section: "Your daily numbers", q: "Your daily numbers", hint: "We worked these out from your age, size, activity and goal. Keep them, or type your own — like how much protein you want, or the most carbs or sugar you want to eat.", type: "targets", optional: true },
  { id: "reminders", section: "Your coach", q: "Which reminders would help?", type: "multi",
    options: [["water", "💧 Drink water"], ["meals", "🍽️ Log my meals"], ["move", "🏃 Move"], ["sleep", "😴 Wind down for bed"], ["none", "No reminders"]] },
];

export function visibleQuestions(p) {
  return QUIZ.filter((q) => !q.when || q.when(p));
}

export const LABELS = Object.fromEntries(QUIZ.map((q) => [q.id, q]));
export const optLabel = (id, val) => Array.isArray(val) ? val.map((v) => optLabel(id, v)).join(", ") : (LABELS[id]?.options || []).find((o) => o[0] === val)?.[1] ?? val;
// Goals used to be a single choice; now a list (old answers are a word)
export const goalsOf = (p) => (Array.isArray(p.goal) ? p.goal : p.goal ? [p.goal] : []);
export const hasGoal = (p, g) => goalsOf(p).includes(g);
// Answers that used to be one choice and are now a list
export const MADE_MULTI = ["goal", "dietStyle", "whoCooks", "occupation", "exerciseTime", "tone"];
export const ansList = (p, id) => [].concat(p[id] ?? []);
export const hasAns = (p, id, v) => ansList(p, id).includes(v);
export const homeOnly = (p) => { const o = ansList(p, "occupation"); return o.length > 0 && o.every((x) => x === "home"); };
