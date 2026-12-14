// Nibble's shared AI helpers: three FREE services, tried in order (main → backup 1 → backup 2).
// The keys are NOT kept in this public code (GitHub and the AI companies disable keys they find in public code).
// They live on Nibble's small server, which passes requests on to the AI services.
export const AI_PROVIDERS = [
  {
    name: "Google Gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    key: "",
    // First model that answers wins; all of these can read photos
    models: ["gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-flash-latest"],
    extra: { reasoning_effort: "low" },
  },
  {
    name: "Groq",
    url: "https://api.groq.com/openai/v1/chat/completions",
    key: "",
    models: ["qwen/qwen3.8-27b"],            // reads photos
    textModels: ["openai/gpt-oss-120b"],     // text-only questions
  },
  {
    name: "OpenRouter (free models)",
    url: "https://openrouter.ai/api/v1/chat/completions",
    key: "",
    models: ["nvidia/nemotron-3.5-super-vl:free", "openrouter/free"],
    minTokens: 2500,                          // these free models "think" first, so they need more room
    headers: { "X-Title": "Nibble" },
  },
];

// Fair-use limit per device, so one person can't use up everyone's free daily allowance
export const AI_DAILY_LIMIT = 80;
