/**
 * Quota Hook - Track daily tokens, RPM/TPM limits
 */

import { useState, useEffect, useRef } from "react";
import { apiFetch } from "../auth/supabase";

interface QuotaStatus {
  rpm_limit: number;
  rpm_used: number;
  rpm_remaining: number;
  tpm_limit: number;
  tpm_used: number;
  tpm_remaining: number;
  rpd_limit: number;
  rpd_used: number;
  rpd_remaining: number;
  tpd_limit: number;
  tpd_used: number;
  tpd_remaining: number;
  rollover_tokens?: number;
  tokens_saved_total?: number;
  locked: boolean;
  available?: boolean;
  cooldown_until?: string;
}

export function useQuotas(enabled = true, identity?: string) {
  const requestSequence = useRef(0);
  const [tokensUsed, setTokensUsed] = useState(0);
  const [tokensRemaining, setTokensRemaining] = useState(10000);
  const [status, setStatus] = useState<QuotaStatus>({
    rpm_limit: 60,
    rpm_used: 0,
    rpm_remaining: 60,
    tpm_limit: 30000,
    tpm_used: 0,
    tpm_remaining: 30000,
    rpd_limit: 100000,
    rpd_used: 0,
    rpd_remaining: 100000,
    tpd_limit: 10000,
    tpd_used: 0,
    tpd_remaining: 10000,
    locked: false,
    available: false,
  });

  const fetchQuotas = async (requestedId?: number) => {
    const requestId = requestedId ?? ++requestSequence.current;
    try {
      const response = await apiFetch("/api/quotas");
      if (!response.ok) {
        if (requestId === requestSequence.current) setStatus(current => ({ ...current, available: false }));
        return;
      }
      const { quotas } = await response.json();
      if (requestId !== requestSequence.current) return;
      const nextUsed = Number(quotas?.tpd_used ?? quotas?.tokens_used);
      const nextRemaining = Number(quotas?.tpd_remaining ?? quotas?.tokens_remaining);
      if (!Number.isFinite(nextUsed) || !Number.isFinite(nextRemaining)) {
        setStatus(current => ({ ...current, available: false }));
        return;
      }
      setTokensUsed(Math.max(0, nextUsed));
      setTokensRemaining(Math.max(0, nextRemaining));
      setStatus({ ...quotas, tpd_used: Math.max(0, nextUsed), tpd_remaining: Math.max(0, nextRemaining) });
    } catch (e) {
      if (requestId === requestSequence.current) {
        setStatus(current => ({ ...current, available: false }));
        console.error("Failed to fetch quotas:", e);
      }
    }
  };

  useEffect(() => {
    const requestId = ++requestSequence.current;
    if (enabled) {
      setTokensUsed(0);
      setTokensRemaining(10000);
      setStatus(current => ({ ...current, tpd_limit: 10000, tpd_used: 0, tpd_remaining: 10000, locked: false, available: false, cooldown_until: undefined }));
      void fetchQuotas(requestId);
    } else {
      setTokensUsed(0);
      setTokensRemaining(10000);
      setStatus(current => ({ ...current, tpd_used: 0, tpd_remaining: 10000, locked: false, cooldown_until: undefined }));
    }
    return () => {
      if (requestSequence.current === requestId) requestSequence.current += 1;
    };
  }, [enabled, identity]);

  const refreshStatus = async () => {
    await fetchQuotas();
  };

  return {
    tokensUsed,
    tokensRemaining,
    status,
    refreshStatus,
  };
}
