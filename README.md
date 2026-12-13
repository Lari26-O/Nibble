# 🍑 Nibble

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
The AI features run on **[Pollinations](https://pollinations.ai)**, an independent AI service that runs OpenAI GPT models. Each user connects their own free Pollinations account with one click ("Connect AI helper"), so no secret API key lives in this website.

## Running it
It's a static site with no build step. Open it with any static server, e.g. `python3 -m http.server`, or host it on GitHub Pages.

## Privacy
Accounts and data live in the browser on the user's device, encrypted. Use **Me → Download a backup** to move to another device.

*Nibble offers general wellness guidance, not medical advice.*
