/** Kode `type` di `activity_logs` → tulisan untuk admin. Kunci huruf kecil. */
const TYPE_LABELS: Record<string, string> = {
  active_until: "Masa aktif",
  add: "Tambah",
  delete: "Hapus",
  edit: "Ubah",
  link_peserta: "Tautkan peserta",
  logout_all_devices: "Keluar dari semua perangkat",
  pdkt_monitor: "Izin pantau PDKT",
  practice_override: "Batas latihan pengguna",
  practice_rules: "Aturan batas latihan",
  publish: "Terbitkan",
  reset_password: "Atur ulang kata sandi",
  session: "Sesi latihan",
  unlink_peserta: "Lepas tautan peserta",
  update: "Ubah",
  update_role: "Ubah peran",
  update_status: "Ubah status",
  upload: "Unggah",
  upload_skipped: "Unggah dilewati",
};

/** Hampir semua `action` sudah berupa kalimat; hanya kode yang perlu label. */
const ACTION_LABELS: Record<string, string> = {
  upload_sidak_batch: "Mengunggah temuan SIDAK dari Excel",
};

/** `approve_leader_access` → "Approve leader access", untuk kode tanpa label. */
function readableCode(code: string): string {
  const words = code.replace(/_/g, " ").trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function activityTypeLabel(type: string): string {
  return TYPE_LABELS[type.toLowerCase()] ?? readableCode(type);
}

export function activityActionLabel(action: string): string {
  if (!/^\w+$/.test(action)) return action;
  return ACTION_LABELS[action] ?? readableCode(action);
}
