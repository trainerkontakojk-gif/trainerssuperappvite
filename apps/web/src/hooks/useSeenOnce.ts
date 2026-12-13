import { useEffect, useRef, useState } from "react";

/**
 * `true` setelah elemen pertama kali terlihat di layar (sekali saja), untuk
 * memulai animasi batang. Tanpa `IntersectionObserver` langsung `true`, jadi
 * batang tidak pernah tertahan tersembunyi. Dipakai Beranda dan SIDAK.
 */
export function useSeenOnce<T extends Element>(enabled: boolean) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  useEffect(() => {
    const element = ref.current;
    if (seen || !enabled || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [seen, enabled]);
  return [ref, seen] as const;
}
