/**
 * Daftar `in.(...)` PostgREST dengan setiap nilai diberi tanda kutip: supabase-js
 * hanya mengutip nilai ber-`,()` dan tidak meng-escape `"` atau `\\`, sehingga
 * nama folder seperti `Tim "A"` merusak filter.
 */
export function quotedInList(values: readonly string[]): string {
  const quoted = values.map(
    (value) => `"${value.replace(/[\\"]/g, "\\$&")}"`,
  );
  return `(${quoted.join(",")})`;
}
