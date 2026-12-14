// Nibble's shared AI helpers: three FREE services, tried in order (main → backup 1 → backup 2).
// The keys are NOT kept in this public code (GitHub and the AI companies disable keys they find in public code).
// They live on Nibble's small server, which passes requests on to the AI services.
// Nibble's server (Supabase). This "publishable" key is meant to be public: it only lets the app
// talk to the server; each person can still only reach their own (encrypted) data.
export const SUPABASE_URL = "https://vfkrewcfmoqeegirrsya.supabase.co";
export const SUPABASE_KEY = "sb_publishable_N4ws2thzhILcpRHcMC-P-A_LZ_qvo-l";
// AI requests go through Nibble's server, which adds the secret keys
export const AI_PROXY = SUPABASE_URL + "/functions/v1/ai";
// Reminders that arrive even when the app is closed (public half of the notification key pair)
export const VAPID_PUBLIC = "BC2HGZ0N9thICpTuNMsmxHFkckx8cYl2TjKu96hS7huC7RqwE00YPLceDieu0phT6z0fCyGTwMY_32yzE_laX30";
// Quick-log link for Apple Watch / Siri / widgets (Shortcuts app)
export const QUICK_URL = SUPABASE_URL + "/functions/v1/quick";

export const AI_PROVIDERS = [
  {
    id: "gemini",
    name: "Google Gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    // First model that answers wins; all of these can read photos
    models: ["gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-flash-latest"],
    extra: { reasoning_effort: "low" },
  },
  {
    id: "groq",
    name: "Groq",
    url: "https://api.groq.com/openai/v1/chat/completions",
    models: ["qwen/qwen3.8-27b"],            // reads photos
    textModels: ["openai/gpt-oss-120b"],     // text-only questions
  },
  {
    id: "openrouter",
    name: "OpenRouter (free models)",
    url: "https://openrouter.ai/api/v1/chat/completions",
    models: ["nvidia/nemotron-3.5-super-vl:free", "openrouter/free"],
    minTokens: 2500,                          // these free models "think" first, so they need more room
  },
];

// Fair-use limit per device, so one person can't use up everyone's free daily allowance
export const AI_DAILY_LIMIT = 80;
