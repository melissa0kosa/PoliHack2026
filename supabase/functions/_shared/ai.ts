// Shared AI provider adapter for all edge functions (issue #4).
//
// One function, `completeFromEnv()`, returns a `Complete` that sends chat messages
// (text and images) to whichever provider the AI_PROVIDER secret names:
//   openrouter (default) | github | groq  -> OpenAI-compatible chat completions
//   claude                                -> Anthropic Messages API
// Switching provider is one secret; feature code never changes.

export type ContentPart =
  | { type: "text"; text: string }
  /** `url` is an https URL or a data URL (data:image/jpeg;base64,...). */
  | { type: "image_url"; image_url: { url: string } };

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | ContentPart[];
}

export interface CompleteOptions {
  maxTokens?: number;
  temperature?: number;
}

/** Sends messages to the AI provider and returns the text of its reply. */
export type Complete = (messages: ChatMessage[], options?: CompleteOptions) => Promise<string>;

export type Provider = "openrouter" | "github" | "groq" | "claude";

export interface ProviderConfig {
  provider: Provider;
  apiKey: string;
  model: string;
}

/** Thrown when the provider call fails (network, HTTP error, empty reply). */
export class AiProviderError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "AiProviderError";
  }
}

const OPENAI_COMPATIBLE: Record<Exclude<Provider, "claude">, { url: string; keyVar: string; model: string }> = {
  openrouter: {
    url: "https://openrouter.ai/api/v1/chat/completions",
    keyVar: "OPENROUTER_API_KEY",
    model: "nvidia/nemotron-3.5-super-vl:free",
  },
  github: {
    url: "https://models.github.ai/inference/chat/completions",
    keyVar: "GITHUB_MODELS_TOKEN",
    model: "openai/gpt-4.1-mini",
  },
  groq: {
    url: "https://api.groq.com/openai/v1/chat/completions",
    keyVar: "GROQ_API_KEY",
    model: "meta-llama/llama-4-scout-17b-16e-instruct",
  },
};

const CLAUDE = {
  url: "https://api.anthropic.com/v1/messages",
  keyVar: "ANTHROPIC_API_KEY",
  model: "claude-haiku-5-5",
};

const DEFAULTS: Required<CompleteOptions> = { maxTokens: 2000, temperature: 0.2 };

/** Reads AI_PROVIDER, AI_MODEL and the provider's key from the environment. */
export function configFromEnv(env: (name: string) => string | undefined = (n) => Deno.env.get(n)): ProviderConfig {
  const provider = (env("AI_PROVIDER") ?? "openrouter").trim() as Provider;
  if (provider !== "claude" && !(provider in OPENAI_COMPATIBLE)) {
    throw new AiProviderError(`unknown AI_PROVIDER "${provider}" (use openrouter, github, groq or claude)`);
  }
  const spec = provider === "claude" ? CLAUDE : OPENAI_COMPATIBLE[provider];
  const apiKey = env(spec.keyVar)?.trim();
  if (!apiKey) throw new AiProviderError(`${spec.keyVar} is not set for AI_PROVIDER=${provider}`);
  const model = env("AI_MODEL")?.trim() || spec.model;
  return { provider, apiKey, model };
}

/** True when DEMO_MODE=true: functions return saved fixture responses instead of calling the AI. */
export function isDemoMode(env: (name: string) => string | undefined = (n) => Deno.env.get(n)): boolean {
  return (env("DEMO_MODE") ?? "").trim().toLowerCase() === "true";
}

/** Builds a `Complete` for the configured provider. `fetchFn` is injectable for tests. */
export function createComplete(config: ProviderConfig, fetchFn: typeof fetch = fetch): Complete {
  return config.provider === "claude"
    ? (messages, options) => callClaude(config, messages, { ...DEFAULTS, ...options }, fetchFn)
    : (messages, options) => callOpenAiCompatible(config, messages, { ...DEFAULTS, ...options }, fetchFn);
}

/** Convenience: `createComplete(configFromEnv())`. */
export function completeFromEnv(): Complete {
  return createComplete(configFromEnv());
}

async function callOpenAiCompatible(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: Required<CompleteOptions>,
  fetchFn: typeof fetch,
): Promise<string> {
  const spec = OPENAI_COMPATIBLE[config.provider as Exclude<Provider, "claude">];
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    max_tokens: options.maxTokens,
    temperature: options.temperature,
  };
  // Free reasoning models on OpenRouter otherwise spend the whole budget thinking
  // and return empty content.
  if (config.provider === "openrouter") body.reasoning = { enabled: false };

  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    "Content-Type": "application/json",
  };
  if (config.provider === "openrouter") headers["X-Title"] = "Smart Fridge";

  const data = await postJson(fetchFn, spec.url, headers, body);
  const content = data?.choices?.[0]?.message?.content;
  const text = typeof content === "string"
    ? content
    : Array.isArray(content)
    ? content.map((p: { text?: string }) => p?.text ?? "").join("")
    : "";
  if (!text.trim()) throw new AiProviderError("AI provider returned an empty reply");
  return text;
}

async function callClaude(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: Required<CompleteOptions>,
  fetchFn: typeof fetch,
): Promise<string> {
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => (typeof m.content === "string" ? m.content : textOf(m.content)))
    .join("\n\n");
  const body: Record<string, unknown> = {
    model: config.model,
    max_tokens: options.maxTokens,
    temperature: options.temperature,
    messages: messages.filter((m) => m.role !== "system").map((m) => ({
      role: m.role,
      content: typeof m.content === "string" ? m.content : m.content.map(toClaudePart),
    })),
  };
  if (system) body.system = system;

  const data = await postJson(fetchFn, CLAUDE.url, {
    "x-api-key": config.apiKey,
    "anthropic-version": "2023-06-01",
    "Content-Type": "application/json",
  }, body);
  const text = Array.isArray(data?.content)
    ? data.content.filter((b: { type?: string }) => b?.type === "text").map((b: { text: string }) => b.text).join("")
    : "";
  if (!text.trim()) throw new AiProviderError("AI provider returned an empty reply");
  return text;
}

function textOf(parts: ContentPart[]): string {
  return parts.map((p) => (p.type === "text" ? p.text : "")).join("");
}

function toClaudePart(part: ContentPart): Record<string, unknown> {
  if (part.type === "text") return { type: "text", text: part.text };
  const url = part.image_url.url;
  const match = url.match(/^data:([^;]+);base64,(.*)$/s);
  return match
    ? { type: "image", source: { type: "base64", media_type: match[1], data: match[2] } }
    : { type: "image", source: { type: "url", url } };
}

// deno-lint-ignore no-explicit-any
async function postJson(fetchFn: typeof fetch, url: string, headers: Record<string, string>, body: unknown): Promise<any> {
  let res: Response;
  try {
    res = await fetchFn(url, { method: "POST", headers, body: JSON.stringify(body) });
  } catch (e) {
    throw new AiProviderError(`could not reach AI provider: ${(e as Error).message}`);
  }
  const text = await res.text();
  if (!res.ok) throw new AiProviderError(`AI provider error ${res.status}: ${text.slice(0, 300)}`, res.status);
  try {
    return JSON.parse(text);
  } catch {
    throw new AiProviderError(`AI provider returned non-JSON: ${text.slice(0, 100)}`, res.status);
  }
}

/** Takes the JSON object out of a reply that may be wrapped in a ```json fence or prose. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new SyntaxError("reply contains no JSON object");
  return JSON.parse(body.slice(start, end + 1));
}
