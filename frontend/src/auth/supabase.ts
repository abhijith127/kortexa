import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

export const isAuthConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        flowType: "pkce",
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
      },
    })
  : null;

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  if (!supabase) {
    throw new Error("Sign-in is not configured. Set the Supabase URL and public anon key.");
  }

  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error("Your session has expired. Sign in again.");

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${data.session.access_token}`);
  const response = await fetch(input, { ...init, headers });
  if (response.status === 402) {
    // Plan limits open the upgrade dialog wherever they happen.
    void response.clone().json().then(payload => import("../billing/usePlan").then(({ handlePlanError }) => handlePlanError(payload))).catch(() => undefined);
  }
  return response;
}

export async function readApiJson<T>(response: Response): Promise<T> {
  const body = await response.text();
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new Error(
      `The server returned an invalid response (HTTP ${response.status}). Check that the API service is available.`,
    );
  }
}

export async function readApiError(response: Response, fallback: string): Promise<string> {
  const body = (await response.text()).trim();
  let detail = "";

  try {
    const payload: unknown = JSON.parse(body);
    if (typeof payload === "string") {
      detail = payload;
    } else if (payload && typeof payload === "object") {
      const fields = payload as { error?: unknown; message?: unknown; diagnostics?: { message?: unknown } };
      const error = typeof fields.error === "string" ? fields.error : "";
      const message = typeof fields.message === "string"
        ? fields.message
        : typeof fields.diagnostics?.message === "string"
          ? fields.diagnostics.message
          : "";
      detail = error && message && error !== message ? `${error}: ${message}` : message || error;
    }
  } catch {
    if (body && !body.startsWith("<")) detail = body.slice(0, 240);
  }

  return detail
    ? `${fallback}: ${detail}`
    : `${fallback} (HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""})`;
}
