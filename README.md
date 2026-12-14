# 🍓 Nibble

**Your gentle buddy for eating better & feeling great.**
Nibble helps you control what's bad for you — sugar, calories, salt, saturated fat, caffeine, alcohol or junk food — and helps you eat better, move more and stay healthy.

## Features
- 🔐 **Secure accounts**: log in with email + password. Your password is never stored, and all your data is encrypted with AES-256 using a key derived from your password (PBKDF2, 310,000 rounds).
- 📝 **Big get-to-know-you quiz** (50+ questions): what to control, age, body, goals, health conditions (diabetes, blood pressure…), allergies, diet style, favourite foods and cuisines, eating habits, cooking, daily routine, exercise and coaching style.
- 🎯 **Personal daily limits** worked out from your answers (energy needs, WHO and dietary guidelines, adjusted for conditions, age and pregnancy).
- 🥗 **Food info**: a built-in food list plus 3M+ packaged products from Open Food Facts (search or barcode). Every food gets a health grade (A–E) and a personal verdict: *Go for it / In moderation / Maybe skip / Avoid*, with reasons and healthier swaps.
- 📸 **Photo scanner**: snap your food and the AI lists what's in it, estimates the nutrition and tells you whether you should eat it.
- 👩‍🍳 **Recipes**: healthy recipe library filtered for your diet and allergies, plus an AI chef that makes recipes from your cravings or what's in your fridge.
- 🗓️ **Schedule**: a daily routine built from your answers (meals, school/work, workouts, sleep), fully editable.
- 🏃 **Exercise**: a weekly movement plan based on what you enjoy, a workout library, and activity logging.
- 💬 **Coach Nib**: an AI health coach that knows your goals.
- 🌗 **Day & night themes**, installable as an app (PWA), works offline.
- 💗 **Gentle mode** hides calorie numbers for anyone who wants a kinder relationship with food.

## AI
The AI features run on **free** AI services, with nothing for users to set up: **Google Gemini** (main), **Groq** (backup 1) and **OpenRouter's free models** (backup 2). If one is busy or out of free quota, Nibble switches to the next one automatically. The keys are never in this public code: the app sends AI requests to Nibble's server (a Supabase Edge Function, `supabase/functions/ai`), which adds the keys. Only signed-in users can use it, with a daily fair-use limit per person.

## Accounts on every device

Accounts live on Nibble's server (Supabase), so the same login works on any phone, iPad or computer. Everything you log is **encrypted on your device with your password** (AES-256) before it's uploaded, so the server only stores scrambled data. Changes sync between devices automatically; if two devices change things at the same time, the changes are combined. The database setup is in `supabase/schema.sql`.

## Running it
It's a static site with no build step. Open it with any static server, e.g. `python3 -m http.server`, or host it on GitHub Pages.

## Privacy
Accounts and data live in the browser on the user's device, encrypted. Use **Me → Download a backup** to move to another device.

*Nibble offers general wellness guidance, not medical advice.*

## Photo credits

Recipe photos are real photos from [Wikimedia Commons](https://commons.wikimedia.org), shown under their free licenses:

- Berry Overnight Oats: [Kolforn](https://commons.wikimedia.org/wiki/File:-2019-02-07_Overnight_Oats,_Cromer.JPG) · CC BY-SA 4.0
- Banana Pancakes (2 ingredients+): [PallaviKhale](https://commons.wikimedia.org/wiki/File:Banana_Pancakes_Pk021.jpg) · CC BY-SA 4.0
- Rainbow Chicken Bowl: [Sharon Chen from Austin, United States](https://commons.wikimedia.org/wiki/File:Our_favorite_quinoa_bowl_with_beef_and_lamb_plus_a_spicy_chicken_wrap!_SO_GOOD!_-TasteVERTS_(29322059930).jpg) · CC BY 2.0
- Crunchy Chickpea Wraps: [Jennifer from Vancouver, Canada](https://commons.wikimedia.org/wiki/File:Vegetable_and_Basil-Garlic_Hummus_Wrap_(4800115998).jpg) · CC BY 2.0
- Tuna & White Bean Salad: [JIP](https://commons.wikimedia.org/wiki/File:Salad_with_beans_and_tuna.jpg) · CC BY-SA 4.0
- Sheet-Pan Salmon & Veggies: [naotakem](https://commons.wikimedia.org/wiki/File:Pan_roasted_salmon,_lemon_roasted_Brussels_sprouts,_rice_with_vegetables,_and_tomatoes_%E3%82%B5%E3%83%BC%E3%83%A2%E3%83%B3%E3%81%AE%E3%83%AD%E3%83%BC%E3%82%B9%E3%83%88%E3%80%81%E8%8A%BD%E3%82%AD%E3%83%A3%E3%83%99%E3%83%84%E3%81%AE%E3%83%AC%E3%83%A2%E3%83%B3%E9%A2%A8%E5%91%B3%E3%83%AD%E3%83%BC%E3%82%B9%E3%83%88%E3%80%81%E3%81%B2%E3%81%98%E3%81%8D%E5%85%A5%E3%82%8A%E6%B7%B7%E3%81%9C%E5%BE%A1%E9%A3%AF(%E5%B8%82%E8%B2%A9%E5%93%81)%E3%80%81%E3%83%88%E3%83%9E%E3%83%88.jpg) · CC BY 2.0
- Turkey Taco Lettuce Cups: [A Healthier Michigan from Detroit, United States](https://commons.wikimedia.org/wiki/File:Slow_Cooker_Asian_Chicken_Lettuce_Wraps_(36167537862).jpg) · CC BY-SA 2.0
- Lentil & Veggie Curry: [Miansari66](https://commons.wikimedia.org/wiki/File:Lal_Masoor_Dal_and_Palak.JPG) · CC0
- Better Homemade Pizza: [jeffreyw](https://commons.wikimedia.org/wiki/File:Pita_bread_pizza.jpg) · CC BY 2.0
- Tofu Veggie Stir-Fry: [Andy Li](https://commons.wikimedia.org/wiki/File:Crispy_Tofu_-_Stir_Fry_by_CK_2025-04-06.jpg) · CC0
- Frozen Yogurt Bark: [Oatmealover](https://commons.wikimedia.org/wiki/File:Yogurt_Bark.jpg) · CC BY-SA 4.0
- Apple Peanut-Butter Sandwiches: [cogdogblog (Alan Levine)](https://commons.wikimedia.org/wiki/File:Apple_slices,_2013_(01).jpg) · CC BY 2.0
- Crispy Chickpea Snack: [Physicistjedi](https://commons.wikimedia.org/wiki/File:Leblebi.jpg) · Public domain
- Sparkling Fruit Soda: [Jon Sullivan](https://commons.wikimedia.org/wiki/File:Ice_water_with_lemon.jpg) · Public domain
- Green Power Smoothie: [Joanna Slodownik from secaucus, nj, USA](https://commons.wikimedia.org/wiki/File:Green_smoothie.jpg) · CC BY 2.0
- Baked Sweet Potato Fries: [JamesTheLaptop](https://commons.wikimedia.org/wiki/File:A_tray_of_sweet_potato_fries.jpg) · CC0
- Chicken & Veggie Soup: [Cajsa Lilliehook from Portland](https://commons.wikimedia.org/wiki/File:Chicken_Vegetable_Soup_(8731954951).jpg) · CC BY-SA 2.0

## Third-party code

- Barcode reading on iPhone and other browsers without a built-in reader: [barcode-detector](https://github.com/Sec-ant/barcode-detector) and [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT), served from `js/vendor/`.

## Apple Watch, Siri & widgets

- **Reminders as real notifications**: Reminders → "Turn on notifications". Nibble's server (`supabase/functions/push`, run every 5 minutes by the database scheduler) sends each reminder at its time, even when the app is closed. On iPhone this needs Nibble added to the Home Screen and iOS 16.4+. Notifications also show on a paired Apple Watch.
- **Quick log with Shortcuts**: Me → "Apple Watch, Siri & widgets" makes personal links (`supabase/functions/quick`). A Shortcut that opens a link can log water or food from the Apple Watch, by voice with Siri, or from a Shortcuts widget on the Home Screen. Items wait in a server inbox and move into the encrypted diary when the app opens. The server stores only a hash of the link's code.
