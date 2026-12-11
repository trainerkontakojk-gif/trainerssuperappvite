import { createCn } from "cn/config"

/**
 * Penggabung class Tailwind untuk seluruh web app.
 *
 * Token ukuran huruf di `index.css` (`text-h1` sampai `text-caption`) harus
 * didaftarkan di sini. Tanpa itu, `cn` mengira `text-label` adalah warna teks
 * dan bisa membuang warna asli, misalnya `cn("text-muted-foreground", "text-label")`.
 */
export const TYPOGRAPHY_TOKENS = ["h1", "h2", "h3", "body", "label", "caption"] as const

export const cn = createCn({
  extend: { theme: { text: [...TYPOGRAPHY_TOKENS] } },
})
