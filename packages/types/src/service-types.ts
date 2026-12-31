/*
 * Tanpa zod, sengaja: daftar ini dipakai kerangka aplikasi web (router dan
 * navigasi) yang diunduh di setiap kunjungan pertama. Kalau file ini memuat
 * zod, seluruh pustaka zod (sekitar 90 KB) ikut terunduh di awal.
 */
const SERVICE_TYPES = [
  "call",
  "chat",
  "email",
  "cso",
  "pencatatan",
  "bko",
  "slik",
] as const;

export type ServiceType = (typeof SERVICE_TYPES)[number];
export const VALID_SERVICE_TYPES: ServiceType[] = [...SERVICE_TYPES];
