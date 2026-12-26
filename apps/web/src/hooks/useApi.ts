import { useState, useEffect, useCallback, useRef } from "react";
import {
  fetchOrNetworkError,
  SERVER_UNAVAILABLE_MESSAGE,
} from "../lib/api/network-error";
import { readRecentData, saveRecentData } from "../lib/api/recent-data";

const API_BASE = (import.meta as any).env?.VITE_API_URL || "/api/v1";

export async function fetchApi<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const token = localStorage.getItem("auth_token");
  const res = await fetchOrNetworkError(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "XMLHttpRequest",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options?.headers,
    },
  });

  if (res.status === 401) {
    localStorage.removeItem("auth_token");
    localStorage.removeItem("auth_profile");
    localStorage.removeItem("trainers_login_time");
    localStorage.removeItem("trainers_last_activity");
    window.location.href = "/";
    throw new Error("Sesi Anda berakhir. Silakan masuk lagi.");
  }

  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("text/html")) {
    // Penyebab umum: VITE_API_URL salah atau ALLOWED_ORIGINS belum memuat web ini.
    console.error("[api] HTML response, check VITE_API_URL:", path);
    throw new Error(SERVER_UNAVAILABLE_MESSAGE);
  }

  const json = await res.json();
  if (!json.success) throw new Error(json.error?.message || "Terjadi kesalahan di server. Coba lagi.");
  return json.data;
}

export type UseApiOptions = {
  /**
   * Show the data this account loaded for the same path in the last
   * 10 minutes at once, then refresh it in the background
   * (`plans/markdown/pindah-halaman-cepat.md`). Only for pages that display
   * data: a form that copies the data into its fields must not start from an
   * older copy.
   */
  reuseRecent?: boolean;
};

export function useApi<T>(path: string | null, options: UseApiOptions = {}) {
  const reuseRecent = options.reuseRecent === true;
  const [result, setResult] = useState<{ path: string; data: T } | null>(() => {
    if (!reuseRecent || !path) return null;
    const recent = readRecentData<T>(path);
    return recent === undefined ? null : { path, data: recent };
  });
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{
    path: string;
    message: string;
  } | null>(null);
  const requestGenerationRef = useRef(0);

  const refetch = useCallback(async () => {
    const requestGeneration = ++requestGenerationRef.current;
    if (!path) {
      setResult(null);
      setFailure(null);
      setLoading(false);
      return;
    }
    const recent = reuseRecent ? readRecentData<T>(path) : undefined;
    if (recent === undefined) {
      setLoading(true);
    } else {
      // Shown at once; the request below replaces it when it arrives.
      setResult({ path, data: recent });
      setLoading(false);
    }
    setFailure(null);
    try {
      const data = await fetchApi<T>(path);
      saveRecentData(path, data);
      if (requestGeneration === requestGenerationRef.current) {
        setResult({ path, data });
      }
    } catch (e: any) {
      if (requestGeneration === requestGenerationRef.current) {
        setFailure({ path, message: e.message });
      }
    } finally {
      if (requestGeneration === requestGenerationRef.current) {
        setLoading(false);
      }
    }
  }, [path, reuseRecent]);

  useEffect(() => {
    refetch();
    return () => {
      requestGenerationRef.current += 1;
    };
  }, [refetch]);

  return {
    data: result ? result.data : null,
    dataPath: result?.path ?? null,
    loading,
    error: failure?.message ?? null,
    errorPath: failure?.path ?? null,
    refetch,
  };
}
