/**
 * Cache Hook - Check and store cached answers (Gate 3)
 */

import { useState } from "react";
import { apiFetch, readApiError, readApiJson } from "../auth/supabase";

export function useCache() {
  const [cacheHit, setCacheHit] = useState<string | null>(null);

  const checkCache = async (key: string): Promise<string | null> => {
    const response = await apiFetch(`/api/cache/${encodeURIComponent(key)}`);
    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new Error(await readApiError(response, "Cache lookup failed"));
    }

    const data = await readApiJson<{ hit?: boolean; data?: unknown }>(response);
    if (data.hit && typeof data.data === "string") {
      setCacheHit(data.data);
      return data.data;
    }
    return null;
  };

  const storeCache = async (key: string, value: string): Promise<boolean> => {
    const response = await apiFetch(`/api/cache/${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pipe_payload: value, cache_type: "static" }),
    });
    if (!response.ok) {
      throw new Error(await readApiError(response, "Cache store failed"));
    }
    return true;
  };

  const verifyCache = async (key: string, share = false): Promise<boolean> => {
    const response = await apiFetch(`/api/cache/${encodeURIComponent(key)}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ share }),
    });
    if (!response.ok) {
      throw new Error(await readApiError(response, "Cache verification failed"));
    }
    return true;
  };

  return {
    checkCache,
    storeCache,
    verifyCache,
    cacheHit,
  };
}