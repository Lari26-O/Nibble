// Nibble's shared AI helpers: three FREE services, tried in order (main → backup 1 → backup 2).
// These are free-tier keys with NO payment card attached, so nobody can ever be charged for them.
// A website can't hide a key from people who read its code, which is why only free, card-less keys go here.
// To change a key: paste it between the quotes and save. Leave "" to skip that service.
export const AI_PROVIDERS = [
  {
    name: "Google Gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    key: "",
    // First model that answers wins; all of these can read photos
    models: ["gemini-flash-latest", "gemini-flash-lite-latest", "gemma-3-27b-it"],
    extra: { reasoning_effort: "low" },
  },
  {
    name: "Groq",
    url: "https://api.groq.com/openai/v1/chat/completions",
    key: "",
    models: ["meta-llama/llama-4-scout-17b-16e-instruct", "qwen/qwen3.6-27b"],
    textModels: ["llama-3.3-70b-versatile", "openai/gpt-oss-20b"],
  },
  {
    name: "OpenRouter (free models)",
    url: "https://openrouter.ai/api/v1/chat/completions",
    key: "",
    models: ["openrouter/free"],
    headers: { "X-Title": "Nibble" },
  },
];

// Fair-use limit per device, so one person can't use up everyone's free daily allowance
export const AI_DAILY_LIMIT = 80;
