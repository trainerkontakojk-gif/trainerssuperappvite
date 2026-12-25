const ONE_DECIMAL = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Selalu satu desimal dengan koma: `84` menjadi `84,0`. */
export const formatOneDecimal = (value: number) => ONE_DECIMAL.format(value);
