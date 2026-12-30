import { useState } from "react";
import { useAuthStore } from "../../store/authStore";

interface PracticeRun {
  participantName: string | null;
  /** Kosong untuk latihan yang dibuka lagi: waktunya ikut data tersimpan. */
  startedAt: string | null;
}

function read(key: string): PracticeRun {
  let saved: Partial<Record<keyof PracticeRun, unknown>> | null = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
  } catch {
    // Tidak terbaca: diperlakukan seperti belum ada latihan.
  }
  const name = saved?.participantName;
  const start = saved?.startedAt;
  return {
    participantName: typeof name === "string" ? name : null,
    startedAt:
      typeof start === "string" && !Number.isNaN(Date.parse(start))
        ? start
        : null,
  };
}

/** Siapa yang berlatih dan kapan mulai; bertahan saat tab dimuat ulang. */
export function usePracticeRun() {
  const account = useAuthStore((state) => state.session?.user?.id);
  const key = `klasik_run_${account ?? ""}`;
  const [run, setRun] = useState(() => read(key));
  return [
    run,
    (next: PracticeRun) => {
      setRun(next);
      try {
        sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Penyimpanan tab diblokir: latihan tetap jalan sampai dimuat ulang.
      }
    },
  ] as const;
}
