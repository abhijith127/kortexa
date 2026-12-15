import { GlassCard, PrimaryButton } from "./ui/Glass";
import { oauthPortalKey } from "./ui/KortexaOsBootTransition";
import { useState } from "react";
import type { Provider } from "@supabase/supabase-js";
import { isAuthConfigured, supabase } from "../auth/supabase";

const providers: Array<{ id: Provider; name: string; mark: string }> = [
  { id: "google", name: "Google", mark: "G" },
  { id: "github", name: "GitHub", mark: "GH" },
  { id: "azure", name: "Microsoft", mark: "M" },
  { id: "apple", name: "Apple", mark: "●" },
];

const enabledProviderNames = new Set(
  (import.meta.env.VITE_ENABLED_OAUTH_PROVIDERS ?? "google")
    .split(",")
    .map((name: string) => name.trim().toLowerCase())
    .filter(Boolean),
);
const enabledProviders = providers.filter(provider =>
  enabledProviderNames.has(provider.id) ||
  (provider.id === "azure" && enabledProviderNames.has("microsoft")),
);

export function SignInCard({ initialError = "" }: { initialError?: string }) {
  const [loadingProvider, setLoadingProvider] = useState<Provider | null>(null);
  const [error, setError] = useState(initialError);
  const signIn = async (provider: Provider) => {
    if (!supabase || loadingProvider) return;
    setLoadingProvider(provider);
    setError("");

    try {
      const { data, error: authError } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          skipBrowserRedirect: true,
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: { prompt: "select_account" },
        },
      });
      if (authError) throw authError;
      if (!data.url) throw new Error("Could not start sign-in.");
      try { sessionStorage.setItem(oauthPortalKey, "1"); } catch { /* Storage is optional. */ }
      window.location.assign(data.url);
    } catch (signInError) {
      console.error("OAuth sign-in failed:", signInError);
      setError(signInError instanceof Error ? signInError.message : "Could not start sign-in.");
      setLoadingProvider(null);
    }
  };

  return (
    <GlassCard className="auth-card" id="lp-signin">
          <h2>Start free</h2>
          <p className="auth-description">Sign in to open your workspace. Free forever, with 10k AI tokens a day.</p>

          <div className={`provider-list ${enabledProviders.length === 1 ? "provider-list-single" : ""}`}>
            {enabledProviders.map((provider, index) => (
              <PrimaryButton
                loading={loadingProvider === provider.id}
                key={provider.id}
                className={`provider-button provider-${provider.id}`}
                disabled={!isAuthConfigured || loadingProvider !== null}
                onClick={() => void signIn(provider.id)}
                style={{ animationDelay: `calc(${index} * var(--stagger-step))` }}
              >
                <span className={`provider-mark mark-${provider.id}`} aria-hidden="true">{provider.mark}</span>
                <span>{loadingProvider === provider.id ? "Connecting…" : `Continue with ${provider.name}`}</span>
                {loadingProvider === provider.id && <span className="auth-spinner" aria-hidden="true" />}
              </PrimaryButton>
            ))}
          </div>

          {!isAuthConfigured && (
            <p className="auth-notice" role="status">
              Sign-in setup is required. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to the frontend environment.
            </p>
          )}
          {isAuthConfigured && enabledProviders.length === 0 && (
            <p className="auth-notice" role="status">
              No sign-in providers are enabled. Set <code>VITE_ENABLED_OAUTH_PROVIDERS</code> to a provider enabled in Supabase.
            </p>
          )}
          {error && <p className="auth-error" role="alert">{error}</p>}

          <p className="auth-terms">
            By continuing, you agree to use Kortexa responsibly. Your OAuth provider handles your sign-in credentials; Kortexa never sees your provider password.
          </p>
        </GlassCard>
  );
}
