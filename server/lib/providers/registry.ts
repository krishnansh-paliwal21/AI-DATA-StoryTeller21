import { LocalCalculatedProvider } from "./local-engine.ts";
import { OptionalGeminiProvider } from "./gemini-provider.ts";
import type { InsightProvider, ProviderDescriptor } from "./types.ts";

const providers = new Map<string, InsightProvider>();

const defaultLocalProvider = new LocalCalculatedProvider();
const optionalGeminiProvider = new OptionalGeminiProvider();

providers.set(defaultLocalProvider.id, defaultLocalProvider);
providers.set(optionalGeminiProvider.id, optionalGeminiProvider);

/**
 * Register a new external or custom AI provider without rebuilding the app.
 */
export function registerProvider(provider: InsightProvider): void {
  providers.set(provider.id, provider);
}

export function listProviders(): ProviderDescriptor[] {
  return Array.from(providers.values()).map((p) => ({
    id: p.id,
    name: p.name,
    mode: p.mode,
    configured: p.isConfigured(),
    description: p.description,
  }));
}

/**
 * Resolve which provider handles a request.
 * Defaults to the zero-key Built-in Statistical Engine ("local-calculated")
 * unless AI_PROVIDER is explicitly set to another configured provider ID or
 * a caller explicitly requests a configured provider.
 */
export function resolveProvider(requestedProviderId?: string): InsightProvider {
  const requested = requestedProviderId?.trim().toLowerCase();
  if (requested) {
    const exact = providers.get(requested);
    if (exact && exact.isConfigured()) return exact;
    if (exact && !exact.isConfigured()) {
      throw new Error(
        `Requested provider "${exact.name}" is not configured. Using the Built-in Statistical Engine instead or configure the provider credentials on the server.`,
      );
    }
  }

  const envProvider = process.env["AI_PROVIDER"]?.trim().toLowerCase();
  if (envProvider && envProvider !== "local-calculated" && envProvider !== "local") {
    const configured = providers.get(envProvider);
    if (configured && configured.isConfigured()) {
      return configured;
    }
  }

  return defaultLocalProvider;
}
