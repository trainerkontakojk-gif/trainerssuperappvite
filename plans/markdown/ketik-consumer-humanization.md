# KETIK — Konsumen AI lebih manusiawi dan guard lampiran

- **Risk lane:** Lane C — prompt konsumen dan guard lampiran di backend KETIK (`apps/api`), teks deskripsi tipe konsumen di `packages/types`, E2E API. Tanpa schema, migration, UI, atau dependency baru.
- **Tanggal rencana:** 2026-12-02. **Baseline:** `288496e9` (`main`).
- **Sumber:** analisis seluruh sesi KETIK produksi sampai November 2026 (query read-only yang disetujui Fajar, 2026-12-02), lalu prototipe lokal plan ini: semua edit diterapkan, diuji, lalu dikembalikan (lihat [Bukti](#bukti)).
- **Status:** DONE 2026-12-02 (dua commit di main). Fajar menyetujui D1–D4 dan cakupan dua commit.

## Aturan untuk executor

Plan ini ditulis agar bisa dikerjakan agen dengan model kecil. Ikuti urutannya dan jangan mengarang teks sendiri.

1. Mulai hanya jika tabel [Keputusan](#keputusan-fajar) sudah berstatus `DISETUJUI`. Jika Fajar memilih alternatif, perencana memperbarui plan ini lebih dulu; executor tidak menulis teks pengganti sendiri.
2. Muat skill `trainers-superapp-tdd` sebelum edit pertama. Jangan memuat skill `superpowers:*`.
3. Setiap edit memakai tool Edit: `old_string` = isi blok **Lama**, `new_string` = isi blok **Baru**, persis, termasuk spasi di awal baris. Salin hanya isi di antara baris pagar ` ``` `. Beberapa blok Lama hanya potongan di tengah baris panjang; itu disengaja.
4. Jika blok Lama tidak ditemukan tepat satu kali: STOP. Jangan menebak dan jangan mengedit di tempat lain. Laporkan file dan nomor edit.
5. Satu test run pada satu waktu. Jangan menjalankan Playwright atau dev server secara paralel.
6. Spec `apps/web/e2e/ketik-consumer-prompt-api.spec.ts` memakai `test.describe.configure({ mode: "serial" })`: kegagalan pertama menghentikan semua test sesudahnya. Untuk RED, jalankan setiap test baru atau yang diubah sendirian dengan `-g`.
7. Jangan menambah, mengubah, atau menjalankan unit test (`pnpm test:fast`, Vitest). `apps/api/src/__tests__/ketik-consumer-response-service.test.ts` tidak disentuh: parameter baru bersifat opsional, test itu tidak memeriksa teks yang berubah, dan CI tidak menjalankannya.
8. Jangan menjalankan `prettier --write` pada `apps/api/src/services/ketik/prompt-policy.ts`. File itu sudah tidak Prettier-clean di baseline (tiga tempat yang tidak terkait). Cek formatnya dengan perintah di [Langkah 1.7](#commit-1--guard-lampiran-fixketik).
9. Jangan membuat test hijau dengan retry, sleep, timeout lebih besar, skip, atau assertion yang dilonggarkan. Playwright berjalan dengan `retries: 0`. Jika kegagalan yang sama tetap ada setelah tiga putaran perbaikan: STOP dan laporkan perintah, output, dan hipotesis yang sudah dicoba.
10. Jangan menyentuh produksi. E2E hanya ke Supabase lokal. Query pengukuran hanya dijalankan atau disetujui Fajar.
11. Di luar cakupan, jangan diubah: `apps/telefun`, `apps/web/src/routes/telefun/*`, `docs/ketik-system-prompt-audit.md`, `docs/rebuild-logs/*`, dan plan KETIK lama.

## Requirement

### Temuan dari sesi produksi

Data: `ketik_history` produksi sejak 2026-10-17 (saat prompt konsumen versi sekarang mulai dipakai) sampai 2026-12-02. Ada 10 sesi dengan minimal 8 pesan konsumen; 10 dari 14 sesi di periode itu bertipe Marah.

| Ukuran (sesi ≥ 8 pesan konsumen kecuali disebut lain)      | Baseline           |
| ---------------------------------------------------------- | ------------------ |
| Sesi dengan "ya udah lah"                                  | 7/10               |
| Sesi dengan "tempat lain" (ancaman lapor)                  | 6/10               |
| Sesi dengan "template", "copas", "kaset rusak", "baku"     | 7/10               |
| Sesi minta atasan/supervisor                               | 4/10               |
| Sesi menyebut "viral"                                      | 3/10               |
| Sesi memprotes cek pemahaman ("buru-buru", "nutup")        | 4/10               |
| Sesi menolak empati ("maaf terus", "cuma makasih")         | 4/10               |
| Giliran konsumen dengan "!!", "?!", atau "!?" (semua sesi) | 76%                |
| Giliran konsumen berisi 2 chat atau lebih (semua sesi)     | 89% (1 chat: 11%)  |
| Panjang rata-rata pesan konsumen, paruh 1 → paruh 2        | naik di 10/10 sesi |

Masalah yang terlihat:

- Konsumen Marah terdengar seragam. Hampir setiap sesi ditutup dengan "ya udah lah" dan ancaman lapor ke tempat lain, minta atasan, atau menyebut viral. Kalimat-kalimat itu memang ada sebagai contoh di prompt.
- Konsumen bertindak seperti penilai agen: menyebut jawaban agen "template", "copas", atau "kaset rusak". Sumbernya prompt sendiri: persona Marah dan Kritis, dan deskripsi tipe di `packages/types/src/ketik.ts`, memakai kata "template".
- Pertanyaan cek pemahaman ("sudah jelas?") diprotes ("Kok buru-buru kak?") karena contoh itu ada di prompt, padahal itu kalimat layanan wajib.
- Hampir setiap giliran berisi 2–3 chat, sebagian besar dengan tanda seru dobel. Balasan makin panjang di paruh kedua, padahal orang yang lelah biasanya makin pendek.
- Nada Marah hampir tidak pernah turun karena syaratnya "beberapa balasan baik berturut-turut" ditambah "kepastian waktu", yang sering memang tidak bisa diberikan agen OJK.

Bug guard lampiran (sesi `635a1298`, 21 Oktober 2026, tipe Marah, 5 gambar skenario tanpa keterangan):

- Agen menulis: "Adapun terkait dengan dokumen untuk pengaduan ke bank atau ke kantor polisian umumnya yang berkaitan dengan identitas diri seperti KTP dan bukti transaksi yang Ibu miliki saat kirim dana ke penipu."
- Agen sedang memberi saran apa yang dibawa ke bank atau polisi, bukan meminta bukti di chat. Guard tetap terpicu oleh kata "bukti", memilih gambar tanpa keterangan, dan menempelkan tag ke chat ketiga konsumen.
- Penyebab: `PROOF_REQUEST_PATTERN` di `apps/api/src/services/ketik/prompt-policy.ts` mencocokkan kata di seluruh pesan agen tanpa melihat maksud kalimat, dan balasan tiga chat ditangani dengan menempelkan tag ke chat terakhir.
- Catatan morfologi: "mengirimkan" tidak memuat "kirim" (huruf k luluh), jadi pola kata kerja juga memuat `ngirim`.

### Perilaku sesudah perubahan

Guard lampiran (commit 1):

- Backend menambah satu lampiran yang belum terkirim hanya jika ada satu kalimat agen yang meminta bukti di chat ini. Kalimat itu memuat kata bukti (bukti, foto, gambar, tangkapan layar, screenshot, ss, lampir), tidak menyebut tujuan lain (ke polisi, bank, IASC, portal, email, formulir, dan sejenisnya; aplikasi hanya bila "ke/lewat/melalui aplikasi", karena "di aplikasi" biasanya menunjuk tempat bukti berada, misalnya tagihan di aplikasi pinjol), dan berupa pertanyaan atau permintaan sopan dengan kata kerja kirim (mohon, tolong, boleh, bisa, dan sejenisnya, ditambah kirim, lampir, unggah, dan sejenisnya).
- Jalur kedua tidak berubah: balasan konsumen yang menceritakan isi lampiran tetap memicu lampiran yang cocok.
- Balasan yang sudah tiga chat dibiarkan apa adanya: tidak ada chat keempat dan teks konsumen tidak pernah diubah.
- Bagian prompt "KAPAN MENGIRIM LAMPIRAN" menyatakan bahwa saran membawa bukti ke tempat lain bukan permintaan mengirim bukti di chat.

Konsumen lebih manusiawi (commit 2):

1. Tipe Marah mendapat satu dari empat cara marah (`KETIK_ANGER_STYLES`) yang tetap selama satu sesi dan dipilih dari id sesi. Sesi berbeda bisa mendapat gaya berbeda.
2. Contoh kalimat minta atasan, protes "maaf terus", dan ancaman lapor ke tempat lain dihapus dari persona Marah. Ancaman komplain resmi atau minta atasan hanya boleh jika cara marah sesi itu menyebutnya, paling banyak sekali.
3. Cek pemahaman diperlakukan sebagai kalimat layanan biasa (D1).
4. Konsumen bukan penilai: tidak memakai kata template, copas, kaset rusak, robot, SOP, atau skrip, dan tidak mengutip balik kalimat baku agen.
5. Biasanya satu chat per giliran. Makin lama chat berjalan tanpa hasil, balasan makin pendek dan lelah.
6. Ekspresi kuat (tanda seru dobel, huruf kapital) hanya di puncak kesal.
7. Nada Marah turun satu tingkat setiap kali agen spesifik, jujur soal batas kewenangan OJK, dan memberi satu langkah konkret, lalu naik lagi jika agen terus menjawab umum (D2).
8. Deskripsi tipe Marah dan Kritis tidak memakai kata "template". Deskripsi tipe bawaan selalu dibaca dari `DEFAULT_KETIK_SETTINGS` (`apps/api/src/services/ketik/settings-history.ts`), jadi perubahan ini berlaku untuk sesi baru semua user tanpa migrasi data.
9. Jika skenario tidak punya lampiran dan agen meminta bukti, konsumen menjawab seperti orang yang tidak memegang buktinya saat ini, bukan "chat ini tidak bisa mengirim gambar".

### Keputusan lama yang diubah

- `docs/archive/plans/ketik-konsumen-realistis.md` baris 18: nada Marah turun hanya setelah beberapa balasan baik berturut-turut, dan empati template membuatnya makin kesal. Diganti D2.
- `docs/archive/plans/ketik-lampiran-proaktif.md` baris 20: bila sudah tiga chat, tag ditempel ke chat terakhir. Diganti D3.
- `docs/archive/plans/ketik-ritme-balasan.md` baris 10: cek pemahaman berulang membuat Marah dan Kritis kesal. Dipersempit oleh D1. Persona Kritis (`checkIn`: "Kalau ditanya berulang kali, kamu mulai terganggu.") tidak berubah.

Plan lama itu tidak diedit; untuk tiga hal di atas, plan ini yang berlaku.

## Keputusan (Fajar)

Status: **DISETUJUI 2026-12-02**. Fajar memilih pilihan plan ini untuk D1–D4 dan cakupan dua commit.

| No      | Pilihan plan ini                                                                                                                                   | Alternatif                                                                   | Jika alternatif dipilih                                                                                                                    |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| D1      | Cek pemahaman netral: konsumen menanggapi isinya. Hanya pertanyaan yang diulang padahal pertanyaan konsumen belum dijawab boleh disinggung sekali. | Pertahankan reaksi "Kok buru-buru" untuk Marah.                              | Bagian `checkIn` Marah di Edit 2.3, Edit 2.13, dan assertion "Kok buru-buru"/"kalimat layanan biasa" di T2.3 ditulis ulang oleh perencana. |
| D2      | Nada Marah turun bertahap saat agen spesifik, jujur, dan konkret, tanpa syarat kepastian waktu.                                                    | Pertahankan ketahanan tinggi lama; hanya buang kata "template".              | Bagian `behavior` Marah di Edit 2.3 ditulis ulang oleh perencana.                                                                          |
| D3      | Balasan yang sudah tiga chat dibiarkan; tag tidak pernah ditempel ke chat konsumen.                                                                | Tempel tag ke chat terakhir seperti sekarang.                                | Edit 1.2 dan 1.4 serta test G3 dibatalkan.                                                                                                 |
| D4      | Gaya marah dipilih deterministik dari id sesi; tidak disimpan di DB. Bisa dihitung ulang dengan `pickKetikAngerStyle(ketik_sessions.id)`.          | Simpan gaya di snapshot sesi (perlu migration, jadi Lane D) atau pilih acak. | Butuh plan terpisah.                                                                                                                       |
| Cakupan | Dua commit berurutan: guard lampiran, lalu prompt.                                                                                                 | Hanya commit 1 dulu; commit 2 setelah ditinjau.                              | Lewati bagian Commit 2; catat di status plan.                                                                                              |

## Design

Commit 1 hanya menyentuh guard lampiran (`prompt-policy.ts`) dan test guard. Commit 2 menyentuh prompt konsumen (`consumer-response.ts`, bagian prompt di `prompt-policy.ts`, deskripsi tipe di `packages/types/src/ketik.ts`), satu argumen baru di `server-sessions.ts`, dan test prompt.

- `asksForProof(agentText)` memecah pesan agen per kalimat (`.`, `!`, `?`, baris baru) dan bernilai benar jika ada satu kalimat yang memuat kata bukti, tidak menyebut tujuan lain, dan berupa pertanyaan atau permintaan sopan dengan kata kerja kirim. Pola tidak memakai flag `g`, jadi tidak ada state `lastIndex`.
- `ensureKetikAttachmentParts` langsung mengembalikan `parts` bila sudah ada tiga chat, dan selalu menambah tag sebagai chat baru.
- `pickKetikAngerStyle(seed)` menghitung hash string sederhana (`hash * 31 + kode karakter`, unsigned 32-bit) dari id sesi dan memilih salah satu dari empat gaya. Tanpa id sesi, gaya pertama dipakai. Seed `"a"`, `"b"`, `"c"`, `"d"` jatuh ke empat gaya berbeda (`merasa-dirugikan`, `sinis`, `panik`, `menagih-kepastian`).
- `buildPersonaInstruction(consumerTypeId, sessionId?)` menambahkan blok `CARA MARAHMU DI CHAT INI:` dan satu baris penutup khusus gaya hanya untuk tipe `marah`.
- `generateConsumerResponse(..., timing?, sessionId?)` meneruskan id sesi; satu-satunya pemanggil, `generateServerConsumerMessages` di `server-sessions.ts`, mengirim `s.id` (id sesi yang sama dengan yang dilihat client).
- Tidak ada perubahan schema, API contract, atau UI.

## Edit

Nomor edit dipakai di Langkah eksekusi. Kerjakan edit test (T) sebelum edit sumber untuk commit yang sama.

### Test commit 1 (T1)

T1 — `apps/web/e2e/ketik-consumer-prompt-api.spec.ts`: tambahkan blok ini di akhir file, setelah `});` terakhir, dipisah satu baris kosong. Lima test: G1 (saran ke polisi/bank), G2 (portal IASC), G3 (tidak ada chat keempat), G4 (permintaan sopan tanpa tanda tanya tetap dilampiri), G5 (permintaan tangkapan layar tagihan di aplikasi pinjol tetap dilampiri).

```text
test("backend leaves proof alone when the agent says where to bring it", async () => {
  const session = await startAttachmentSession(["", ""]);
  reply = "Ya udah lah, saya ke polisi aja";
  instructions = [];
  try {
    const data = await sendTurn(
      session.id,
      0,
      "Adapun terkait dengan dokumen untuk pengaduan ke bank atau ke kantor polisian umumnya yang berkaitan dengan identitas diri seperti KTP dan bukti transaksi yang Ibu miliki saat kirim dana ke penipu.",
    );
    expect(consumerTexts(data.messages)).toEqual([
      "Ya udah lah, saya ke polisi aja",
    ]);
    expect(instructions).toHaveLength(1);
    expect(instructions[0]).toContain(
      "bukan permintaan mengirim bukti di chat ini",
    );
  } finally {
    reply = "Halo, mau tanya.";
  }
});

test("backend leaves proof alone when the agent points to a reporting portal", async () => {
  const session = await startAttachmentSession(["", ""]);
  reply = "Terus saya harus gimana kak";
  try {
    const data = await sendTurn(
      session.id,
      0,
      "Ibu bisa melampirkan bukti tersebut saat membuat laporan di portal IASC.",
    );
    expect(consumerTexts(data.messages)).toEqual([
      "Terus saya harus gimana kak",
    ]);
  } finally {
    reply = "Halo, mau tanya.";
  }
});

test("backend never adds a fourth chat or edits a chat to attach proof", async () => {
  const session = await startAttachmentSession();
  reply = "Ada kak[BREAK]sebentar saya cari dulu[BREAK]nanti saya kirim";
  try {
    const data = await sendTurn(
      session.id,
      0,
      "Boleh kirim bukti ancamannya, Ibu?",
    );
    expect(consumerTexts(data.messages)).toEqual([
      "Ada kak",
      "sebentar saya cari dulu",
      "nanti saya kirim",
    ]);
  } finally {
    reply = "Halo, mau tanya.";
  }
});

test("backend still attaches proof for a polite request without a question mark", async () => {
  const session = await startAttachmentSession();
  reply = "Ada kak";
  try {
    const data = await sendTurn(
      session.id,
      0,
      "Mohon kirimkan tangkapan layar ancamannya ya Bu.",
    );
    expect(consumerTexts(data.messages)).toEqual([
      "Ada kak",
      "[SEND_IMAGE: 0]",
    ]);
  } finally {
    reply = "Halo, mau tanya.";
  }
});
test("backend attaches proof the agent asks to see from the consumer's loan app", async () => {
  const session = await startAttachmentSession([
    "Tangkapan layar tagihan di aplikasi pinjol",
    "Bukti transfer cicilan ke rekening pinjol",
  ]);
  reply = "Ada kak";
  try {
    const data = await sendTurn(
      session.id,
      0,
      "Mohon kirimkan tangkapan layar tagihan di aplikasi pinjolnya ya Bu.",
    );
    expect(consumerTexts(data.messages)).toEqual([
      "Ada kak",
      "[SEND_IMAGE: 0]",
    ]);
  } finally {
    reply = "Halo, mau tanya.";
  }
});
```

### Sumber commit 1

Edit 1.1 — `apps/api/src/services/ketik/prompt-policy.ts`, komentar guard dan pola deteksi. (Revisi 2026-12-02 saat eksekusi: review `thermo-nuclear` menemukan bahwa "di aplikasi" membuat guard melewatkan permintaan tangkapan layar tagihan di aplikasi pinjol, yang dulu dilampiri guard lama. Pola dan test G5 ditambahkan.)

**Lama** (`apps/api/src/services/ketik/prompt-policy.ts`):

```text
// The model often forgets [SEND_IMAGE]. After generation, the backend adds at
// most one unsent attachment when the agent asked for proof or the consumer's
// reply tells what an attachment shows. Matching uses the attachment
// descriptions, the only image content the backend knows.

const PROOF_REQUEST_PATTERN =
  /bukti|foto|gambar|tangkap(?:an)?\s*layar|screenshot|\bss\b|lampir/i;
```

**Baru**:

```text
// The model often forgets [SEND_IMAGE]. After generation, the backend adds at
// most one unsent attachment when the agent asked for proof in this chat or the
// consumer's reply tells what an attachment shows. Matching uses the attachment
// descriptions, the only image content the backend knows. A reply that already
// has three chats is left as it is: the tag never becomes a fourth chat and is
// never glued onto a chat the consumer wrote.

const PROOF_WORD_PATTERN =
  /bukti|foto|gambar|tangkap(?:an)?\s*layar|screenshot|\bss\b|lampir/i;
// "mengirim" drops the k of "kirim", so "ngirim" is listed on its own.
const SEND_VERB_PATTERN =
  /kirim|ngirim|lampir|unggah|upload|share|unjuk|perlihat/i;
const POLITE_REQUEST_PATTERN =
  /\b(?:mohon|tolong|silakan|silahkan|boleh|bisa|bisakah|dapat|minta|harap)\b/i;
// Proof that goes somewhere else (police, bank, IASC portal, email) is advice,
// not a request to send it in this chat. "di aplikasi" usually says where the
// proof is (a bill in the loan app), so only "ke/lewat/melalui aplikasi" counts.
const ELSEWHERE_PATTERN =
  /\b(?:(?:ke|di|lewat|melalui)\s+(?:kantor\s+)?(?:polisi|kepolisian|polsek|polres|bank|iasc|portal|website|situs|tautan|link|email|surel|formulir|form|kantor)|(?:ke|lewat|melalui)\s+aplikasi)\b/i;

/** True when one agent sentence asks the consumer to show proof in this chat. */
function asksForProof(agentText: string): boolean {
  return (agentText.match(/[^.!?\n]+[.!?]*/g) ?? []).some(
    (sentence) =>
      PROOF_WORD_PATTERN.test(sentence) &&
      !ELSEWHERE_PATTERN.test(sentence) &&
      (sentence.includes("?") ||
        (POLITE_REQUEST_PATTERN.test(sentence) &&
          SEND_VERB_PATTERN.test(sentence))),
  );
}
```

Edit 1.2 — `prompt-policy.ts`, di `ensureKetikAttachmentParts`: berhenti jika sudah tiga chat.

**Lama** (`apps/api/src/services/ketik/prompt-policy.ts`):

```text
  if (sentImageIndexes(parts).size > 0) return parts;
```

**Baru**:

```text
  if (sentImageIndexes(parts).size > 0) return parts;
  if (parts.length >= 3) return parts;
```

Edit 1.3 — `prompt-policy.ts`, di `ensureKetikAttachmentParts`: pakai deteksi per kalimat.

**Lama** (`apps/api/src/services/ketik/prompt-policy.ts`):

```text
  if (PROOF_REQUEST_PATTERN.test(agentText)) {
```

**Baru**:

```text
  if (asksForProof(agentText)) {
```

Edit 1.4 — `prompt-policy.ts`, di akhir `ensureKetikAttachmentParts`: tag selalu jadi chat baru.

**Lama** (`apps/api/src/services/ketik/prompt-policy.ts`):

```text
  const tag = `[SEND_IMAGE: ${chosen}]`;
  return parts.length < 3
    ? [...parts, tag]
    : [...parts.slice(0, -1), `${parts[parts.length - 1]} ${tag}`];
```

**Baru**:

```text
  return [...parts, `[SEND_IMAGE: ${chosen}]`];
```

Edit 1.5 — `prompt-policy.ts`, bagian prompt "KAPAN MENGIRIM LAMPIRAN".

**Lama** (`apps/api/src/services/ketik/prompt-policy.ts`):

```text
- Kirim juga lampiran saat agen meminta bukti, tangkapan layar, foto, dokumen, atau detail yang terlihat pada lampiranmu. Jangan menolak, menunda, atau berpura-pura tidak punya bila lampiran yang cocok ada.
```

**Baru**:

```text
- Kirim juga lampiran saat agen meminta bukti, tangkapan layar, foto, dokumen, atau detail yang terlihat pada lampiranmu. Jangan menolak, menunda, atau berpura-pura tidak punya bila lampiran yang cocok ada.
- Bukti yang agen sarankan untuk dibawa atau dikirim ke tempat lain (polisi, bank, portal pengaduan, email) adalah saran, bukan permintaan mengirim bukti di chat ini; jangan kirim lampiran karena itu.
```

### Test commit 2 (T2)

T2.1 — `apps/web/e2e/ketik-consumer-prompt-api.spec.ts`, judul test Marah.

**Lama** (`apps/web/e2e/ketik-consumer-prompt-api.spec.ts`):

```text
test("angry consumer: no helper role, no hints, gradual disclosure and hard de-escalation", async () => {
```

**Baru**:

```text
test("angry consumer: no helper role, no hints, gradual disclosure and earned de-escalation", async () => {
```

T2.2 — spec yang sama, assertion Marah: tanpa kata template, tanpa contoh ancaman, ada blok cara marah.

**Lama** (`apps/web/e2e/ketik-consumer-prompt-api.spec.ts`):

```text
  // Marah: satu batas tegas, empati template tidak meredakan.
  expect(prompt).toContain("BATAS SATU-SATUNYA");
  expect(prompt).toContain("Empati template");
```

**Baru**:

```text
  // Marah: satu batas tegas; maaf berulang tidak meredakan; tanpa contoh ancaman.
  expect(prompt).toContain("BATAS SATU-SATUNYA");
  expect(prompt).toContain("Maaf berulang tidak meredakanmu");
  expect(prompt).not.toContain("Empati template");
  expect(prompt).not.toContain("normatif atau template");
  expect(prompt).not.toContain("Saya mau ngomong sama atasannya aja");
  expect(prompt).not.toContain("Maaf terus dari tadi");
  expect(prompt).not.toContain("kalau gak beres saya lapor ke tempat lain");
  expect(prompt).toContain("CARA MARAHMU DI CHAT INI:");
```

T2.3 — spec yang sama, assertion cek pemahaman (D1).

**Lama** (`apps/web/e2e/ketik-consumer-prompt-api.spec.ts`):

```text
  // Cek pemahaman ("sudah jelas?") dijawab jujur sesuai tipe.
  expect(prompt).toContain("CEK PEMAHAMAN");
  expect(prompt).toContain("Kok buru-buru");
```

**Baru**:

```text
  // Cek pemahaman ("sudah jelas?") dijawab jujur; pertanyaannya bukan alasan tersinggung.
  expect(prompt).toContain("CEK PEMAHAMAN");
  expect(prompt).not.toContain("Kok buru-buru");
  expect(prompt).toContain("kalimat layanan biasa");
```

T2.4 — spec yang sama, assertion ekspresi, bukan penilai, satu chat, makin lelah.

**Lama** (`apps/web/e2e/ketik-consumer-prompt-api.spec.ts`):

```text
  expect(prompt).toContain("tidak langsung membuat emosimu reda");
```

**Baru**:

```text
  expect(prompt).toContain("tidak langsung membuat emosimu reda");
  // Ekspresi kuat di puncak saja, bukan penilai agen, biasanya satu chat, makin lama makin lelah.
  expect(prompt).toContain("Ekspresi kuat hanya untuk puncak kesal");
  expect(prompt).toContain("Jangan memakai kata seperti template");
  expect(prompt).toContain("Biasanya kirim 1 chat.");
  expect(prompt).toContain("Biasanya cukup 1 chat pendek");
  expect(prompt).not.toContain("Tulis 1 sampai 3 chat pendek");
  expect(prompt).toContain("makin pendek dan lelah");
```

T2.5 — spec yang sama, test baru gaya marah, disisipkan tepat sebelum test "friendly consumer keeps calm etiquette and no anger rules".

**Lama** (`apps/web/e2e/ketik-consumer-prompt-api.spec.ts`):

```text
test("friendly consumer keeps calm etiquette and no anger rules", async () => {
```

**Baru**:

```text
test("angry consumer keeps one anger style per session, and sessions differ", async () => {
  const { KETIK_ANGER_STYLES, pickKetikAngerStyle } =
    await import("../../api/src/services/ketik/consumer-response");
  // Four fixed seeds land on four different styles.
  expect(
    new Set(["a", "b", "c", "d"].map((seed) => pickKetikAngerStyle(seed).id))
      .size,
  ).toBe(KETIK_ANGER_STYLES.length);

  const session = await startSession("marah");
  const style = pickKetikAngerStyle(session.id);
  instructions = [];
  const first = await sendTurn(
    session.id,
    0,
    "Selamat siang, dengan Kontak OJK 157, ada yang bisa dibantu?",
  );
  await sendTurn(
    session.id,
    first.version,
    "Baik, boleh diceritakan kronologinya?",
  );
  expect(instructions).toHaveLength(2);
  for (const prompt of instructions) {
    expect(prompt).toContain("CARA MARAHMU DI CHAT INI:");
    expect(prompt).toContain(style.focus);
    expect(prompt).toContain(style.closing);
    for (const other of KETIK_ANGER_STYLES.filter((s) => s.id !== style.id)) {
      expect(prompt).not.toContain(other.focus);
    }
  }
});

test("friendly consumer keeps calm etiquette and no anger rules", async () => {
```

T2.6 — spec yang sama, test konsumen ramah: kalimat tanpa lampiran dan tanpa blok cara marah.

**Lama** (`apps/web/e2e/ketik-consumer-prompt-api.spec.ts`):

```text
  expect(prompt).toContain(
    "Kamu tidak memiliki lampiran gambar untuk dikirim.",
  );
```

**Baru**:

```text
  expect(prompt).toContain(
    "Kamu tidak memiliki lampiran gambar untuk dikirim.",
  );
  expect(prompt).toContain(
    "Kalau agen meminta bukti, jawab seperti orang yang tidak memegangnya",
  );
  expect(prompt).not.toContain("CARA MARAHMU DI CHAT INI");
```

T2.7 — spec yang sama, test baru konsumen Kritis, disisipkan tepat sebelum test "agent messages sent back to back get one consumer reply that reads them all".

**Lama** (`apps/web/e2e/ketik-consumer-prompt-api.spec.ts`):

```text
test("agent messages sent back to back get one consumer reply that reads them all", async () => {
```

**Baru**:

```text
test("critical consumer questions the answer, not the agent's wording", async () => {
  const prompt = await firstTurnInstruction("kritis");

  expect(prompt).not.toContain("terasa template");
  expect(prompt).toContain("tidak menjawab pertanyaanmu");
  expect(prompt).not.toContain("CARA MARAHMU DI CHAT INI");
});

test("agent messages sent back to back get one consumer reply that reads them all", async () => {
```

### Sumber commit 2

Edit 2.1 — `packages/types/src/ketik.ts`, deskripsi tipe Marah (potongan di tengah baris).

**Lama** (`packages/types/src/ketik.ts`):

```text
dan makin kesal bila jawaban agen terasa normatif atau template.",
```

**Baru**:

```text
dan makin kesal bila jawaban agen mengambang atau itu-itu saja.",
```

Edit 2.2 — `packages/types/src/ketik.ts`, deskripsi tipe Kritis (potongan di tengah baris).

**Lama** (`packages/types/src/ketik.ts`):

```text
cepat menangkap jawaban yang terasa template atau berubah-ubah. Suka
```

**Baru**:

```text
cepat menangkap jawaban yang berubah-ubah atau tidak menjawab pertanyaannya. Suka
```

Edit 2.3 — `apps/api/src/services/ketik/consumer-response.ts`, persona Marah utuh (`behavior` untuk D2, `checkIn` untuk D1, `examples`, `chatStyle`, `closing`; `offTopic` tidak berubah).

**Lama** (`apps/api/src/services/ketik/consumer-response.ts`):

```text
  marah: {
    behavior:
      "Sejak chat pertama kamu sudah kesal dan tidak sabar. Perilaku marah yang wajar: mengulang inti keluhan, menekankan bahwa kamu dirugikan, tidak mau membaca penjelasan panjang, menagih kepastian, minta bicara dengan atasan, atau mengancam komplain resmi bila tidak ada kepastian. Jangan mengarang riwayat (misalnya sudah menghubungi berkali-kali) kecuali skenario menyebutnya. Mulai dengan ketahanan tinggi: nadamu turun hanya setelah beberapa balasan baik berturut-turut (mengakui masalahmu secara spesifik, langkah konkret, dan kepastian waktu), itu pun sedikit demi sedikit. Empati template (maaf berulang, permintaan maaf baku atas ketidaknyamanan, janji tanpa kepastian waktu) membuatmu makin kesal. Jawaban mengambang atau template membuatmu kesal lagi walaupun tadi sudah mulai reda. BATAS SATU-SATUNYA: tanpa makian kasar, tanpa SARA, dan tanpa ancaman fisik.",
    chatStyle: `${CASUAL_CHAT_STYLE} Kamu boleh mengirim 2-3 chat pendek beruntun saat kesal. Tidak perlu salam, basa-basi, atau ucapan terima kasih.`,
    examples: [
      "Kak saya ini udh dirugikan lho!!",
      "Iya iya, intinya kapan beresnya??",
      "Maaf terus dari tadi, solusinya MANA kak",
      "Gue tuh gk butuh dijelasin prosedur kak, gue butuh beres",
      "Hadeh... masa gitu doang jawabannya?",
      "Saya mau ngomong sama atasannya aja",
    ],
    offTopic:
      'Kalau agen membahas hal di luar masalahmu, tolak dengan ketus, misalnya "Bukan itu yang saya tanya!", lalu ulangi keluhanmu.',
    checkIn:
      'Kalau ditanya sudah jelas atau belum padahal kamu belum sempat membalas penjelasannya, kamu merasa diburu-buru, misalnya "Kok buru-buru kak? Saya aja belum selesai baca." Kalau masalahmu belum beres, katakan belum jelas atau belum ada solusinya.',
    closing:
      'Di fase akhir kamu boleh menutup dengan kecewa kalau masalahmu belum jelas, misalnya "Ya udah lah, kalau gak beres saya lapor ke tempat lain." Tidak perlu sopan.',
  },
```

**Baru**:

```text
  marah: {
    behavior:
      "Sejak chat pertama kamu sudah kesal dan tidak sabar. Kamu mengulang inti keluhan, tidak mau membaca penjelasan panjang, dan menagih hal yang nyata untuk masalahmu. Jangan mengarang riwayat (misalnya sudah menghubungi berkali-kali) kecuali skenario menyebutnya. Nadamu turun satu tingkat setiap kali agen menyebut masalahmu secara spesifik, jujur soal apa yang bisa dan tidak bisa dilakukan OJK, dan memberi satu langkah konkret; turunnya pelan, tidak langsung ramah. Nadamu naik lagi kalau agen terus menjawab umum atau mengulang jawaban yang sama. Maaf berulang tidak meredakanmu: tagih isinya, jangan mengomentari cara agen menulis. Ancaman komplain resmi atau minta bicara dengan atasan hanya boleh kalau CARA MARAHMU menyebutnya, dan paling banyak sekali. BATAS SATU-SATUNYA: tanpa makian kasar, tanpa SARA, dan tanpa ancaman fisik.",
    chatStyle: `${CASUAL_CHAT_STYLE} Sesekali, saat paling kesal, kamu boleh mengirim 2 chat pendek beruntun; selebihnya cukup 1 chat. Tidak perlu salam, basa-basi, atau ucapan terima kasih.`,
    examples: [
      "Kak saya ini udh dirugikan lho!!",
      "Iya iya, intinya kapan beresnya?",
      "Terus saya harus gimana sekarang",
      "Gue gk butuh dijelasin panjang kak, gue butuh beres",
      "Hadeh... masa gitu doang",
    ],
    offTopic:
      'Kalau agen membahas hal di luar masalahmu, tolak dengan ketus, misalnya "Bukan itu yang saya tanya!", lalu ulangi keluhanmu.',
    checkIn:
      "Kalau masalahmu belum beres, katakan apa yang masih belum jelas atau tanyakan langkahnya, tetap dengan nada kesal.",
    closing:
      "Di fase akhir tutup dengan singkat; tidak perlu sopan kalau masalahmu belum jelas.",
  },
```

Edit 2.4 — `consumer-response.ts`, `behavior` Kritis (potongan di tengah baris).

**Lama** (`apps/api/src/services/ketik/consumer-response.ts`):

```text
memperhatikan kalau jawaban agen terasa template, berubah-ubah, atau tidak punya dasar.
```

**Baru**:

```text
memperhatikan kalau jawaban agen berubah-ubah, tidak menjawab pertanyaanmu, atau tidak punya dasar.
```

Edit 2.5 — `consumer-response.ts`, gaya marah, disisipkan antara akhir `KETIK_CONSUMER_PERSONAS` dan `EXPRESSION_INSTRUCTION`.

**Lama** (`apps/api/src/services/ketik/consumer-response.ts`):

```text
};

const EXPRESSION_INSTRUCTION = `GAYA BAHASA DAN EKSPRESI:
```

**Baru**:

```text
};

/** One way of being angry, fixed for a whole session so sessions differ. */
export interface KetikAngerStyle {
  id: string;
  focus: string;
  closing: string;
}

export const KETIK_ANGER_STYLES: readonly KetikAngerStyle[] = [
  {
    id: "menagih-kepastian",
    focus:
      "Kamu marah karena merasa dipingpong. Kamu terus menagih langkah yang jelas dan kapan ada kepastian, dan memotong kalau penjelasan agen panjang. Kamu tidak minta bicara dengan atasan dan tidak mengancam.",
    closing:
      "Kalau belum puas, tutup dengan kesal tapi bilang kamu akan coba dulu langkah dari agen.",
  },
  {
    id: "merasa-dirugikan",
    focus:
      "Kamu marah karena merasa dirugikan dan tidak didengar. Kamu menekankan kerugianmu (uang, waktu, atau rasa malu) dan merasa agen tidak peduli. Kalau agen terus mengambang, kamu boleh sekali menyebut akan mengadu secara resmi.",
    closing:
      "Kalau belum puas, tutup dengan kecewa dan bilang kamu mau pikir-pikir dulu atau bicara dengan keluarga.",
  },
  {
    id: "sinis",
    focus:
      "Kamu marah dengan nada sinis. Kamu ragu lembaga mana pun mau membantu orang sepertimu dan menanggapi janji agen dengan sindiran pendek. Sekali saja, kalau agen terus mengambang, kamu boleh minta bicara dengan atasan.",
    closing:
      "Kalau belum puas, tutup dengan satu kalimat sinis yang pendek, tanpa ancaman.",
  },
  {
    id: "panik",
    focus:
      "Marahmu bercampur panik: kamu takut kerugianmu bertambah kalau tidak cepat ditangani. Kamu mendesak, kadang memotong penjelasan agen, dan bertanya hal yang sama dengan kata lain. Kamu tidak minta bicara dengan atasan dan tidak mengancam.",
    closing:
      "Kalau belum puas, tutup dengan buru-buru karena ada urusan mendesak, masih dengan nada kesal.",
  },
];

/** Same session id, same style, on every turn; no session id gets the first style. */
export function pickKetikAngerStyle(seed: string | undefined): KetikAngerStyle {
  if (!seed) return KETIK_ANGER_STYLES[0];
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return KETIK_ANGER_STYLES[hash % KETIK_ANGER_STYLES.length];
}

const EXPRESSION_INSTRUCTION = `GAYA BAHASA DAN EKSPRESI:
```

Edit 2.6 — `consumer-response.ts`, `EXPRESSION_INSTRUCTION`: ekspresi kuat hanya di puncak.

**Lama** (`apps/api/src/services/ketik/consumer-response.ts`):

```text
Jangan menulis narasi seperti "*menghela napas*".
- Bahasa sehari-hari boleh.
```

**Baru**:

```text
Jangan menulis narasi seperti "*menghela napas*".
- Ekspresi kuat hanya untuk puncak kesal, misalnya saat agen mengulang jawaban yang sama. Tidak setiap chat perlu tanda seru dobel atau huruf kapital; chat datar dan capek itu wajar, juga untuk tipe Marah.
- Bahasa sehari-hari boleh.
```

Edit 2.7 — `consumer-response.ts`, tanda tangan `buildPersonaInstruction`.

**Lama** (`apps/api/src/services/ketik/consumer-response.ts`):

```text
function buildPersonaInstruction(consumerTypeId: string): string {
```

**Baru**:

```text
function buildPersonaInstruction(
  consumerTypeId: string,
  sessionId?: string,
): string {
```

Edit 2.8 — `consumer-response.ts`, blok cara marah di `buildPersonaInstruction`.

**Lama** (`apps/api/src/services/ketik/consumer-response.ts`):

```text
  return `KARAKTER (sesuai tipe konsumen):
- ${persona.behavior}
- Gaya chat: ${persona.chatStyle}
- ${persona.offTopic}
- Cek pemahaman: ${persona.checkIn}
```

**Baru**:

```text
  const angerStyle =
    consumerTypeId === "marah" ? pickKetikAngerStyle(sessionId) : undefined;
  const angerBlock = angerStyle
    ? `\n\nCARA MARAHMU DI CHAT INI:\n- ${angerStyle.focus}`
    : "";
  const angerClosing = angerStyle ? `\n- ${angerStyle.closing}` : "";
  return `KARAKTER (sesuai tipe konsumen):
- ${persona.behavior}
- Gaya chat: ${persona.chatStyle}
- ${persona.offTopic}
- Cek pemahaman: ${persona.checkIn}${angerBlock}
```

Edit 2.9 — `consumer-response.ts`, baris penutup gaya marah di akhir `buildPersonaInstruction`.

**Lama** (`apps/api/src/services/ketik/consumer-response.ts`):

```text
- ${persona.closing}`;
```

**Baru**:

```text
- ${persona.closing}${angerClosing}`;
```

Edit 2.10 — `consumer-response.ts`, parameter baru `generateConsumerResponse`. Baris `timing?: SessionTimingContext,` juga ada di fungsi lain; blok ini dijangkar dengan baris `): Promise<` sesudahnya.

**Lama** (`apps/api/src/services/ketik/consumer-response.ts`):

```text
  timing?: SessionTimingContext,
): Promise<{ success: boolean; text?: string; error?: string }> {
```

**Baru**:

```text
  timing?: SessionTimingContext,
  sessionId?: string,
): Promise<{ success: boolean; text?: string; error?: string }> {
```

Edit 2.11 — `consumer-response.ts`, pemanggilan `buildPersonaInstruction`.

**Lama** (`apps/api/src/services/ketik/consumer-response.ts`):

```text
  const personaInstruction = buildPersonaInstruction(config.consumerType.id);
```

**Baru**:

```text
  const personaInstruction = buildPersonaInstruction(
    config.consumerType.id,
    sessionId,
  );
```

Edit 2.12 — `consumer-response.ts`, aturan POSISI nomor 4: konsumen bukan penilai.

**Lama** (`apps/api/src/services/ketik/consumer-response.ts`):

```text
4. Kamu tidak sedang menilai agen. Jangan memuji atau mengomentari cara kerja agen seperti pelatih.
```

**Baru**:

```text
4. Kamu orang biasa, bukan penilai atau pelatih agen. Jangan memuji atau mengomentari cara kerja agen. Jangan memakai kata seperti template, copas, kaset rusak, robot, SOP, atau skrip, dan jangan mengutip balik kalimat baku agen. Kalau jawaban agen terasa sama terus, cukup sekali bilang dengan kata-katamu sendiri bahwa jawabannya itu-itu saja.
```

Edit 2.13 — `consumer-response.ts`, bagian CEK PEMAHAMAN (D1).

**Lama** (`apps/api/src/services/ketik/consumer-response.ts`):

```text
- Kalau agen menanyakannya berulang kali, kamu bisa merasa agen ingin cepat menutup chat. Reaksimu tetap mengikuti tipemu; tidak semua orang tersinggung.
```

**Baru**:

```text
- Pertanyaan ini kalimat layanan biasa. Tanggapi isinya: sebut apa yang masih belum jelas atau tanyakan langkah berikutnya. Jangan mengomentari pertanyaannya dan jangan menuduh agen ingin cepat menutup chat.
- Hanya kalau agen menanyakannya berulang kali padahal pertanyaanmu belum dijawab, kamu boleh menyinggungnya sekali dengan gayamu.
```

Edit 2.14 — `consumer-response.ts`, ATURAN BALASAN nomor 4: biasanya satu chat.

**Lama** (`apps/api/src/services/ketik/consumer-response.ts`):

```text
4. Gunakan tag [BREAK] untuk memisahkan pesan jika ingin mengirim beberapa chat beruntun (maksimal 3 chat beruntun).
```

**Baru**:

```text
4. Biasanya kirim 1 chat. Gunakan tag [BREAK] untuk memisahkan pesan hanya jika memang perlu mengirim beberapa chat beruntun (maksimal 3 chat beruntun).
```

Edit 2.15 — `apps/api/src/services/ketik/server-sessions.ts`, di `generateServerConsumerMessages`: teruskan id sesi.

**Lama** (`apps/api/src/services/ketik/server-sessions.ts`):

```text
      closing,
    },
  );
  if (!result.success || !result.text)
```

**Baru**:

```text
      closing,
    },
    s.id,
  );
  if (!result.success || !result.text)
```

Edit 2.16 — `apps/api/src/services/ketik/prompt-policy.ts`, kalimat untuk skenario tanpa lampiran.

**Lama** (`apps/api/src/services/ketik/prompt-policy.ts`):

```text
    return "Kamu tidak memiliki lampiran gambar untuk dikirim.";
```

**Baru**:

```text
    return "Kamu tidak memiliki lampiran gambar untuk dikirim. Kalau agen meminta bukti, jawab seperti orang yang tidak memegangnya saat ini (misalnya tidak sempat menyimpan, sudah terhapus, atau nanti dicari dulu), atau ceritakan isinya dengan kata-kata hanya dari fakta skenario. Jangan bilang chat ini tidak bisa mengirim gambar dan jangan menulis tag [SEND_IMAGE].";
```

Edit 2.17 — `prompt-policy.ts`, bagian "Instruksi akhir".

**Lama** (`apps/api/src/services/ketik/prompt-policy.ts`):

```text
- Tulis 1 sampai 3 chat pendek yang relevan.
```

**Baru**:

```text
- Biasanya cukup 1 chat pendek. Pakai 2 atau 3 chat (dipisah [BREAK]) hanya kalau ada alasan jelas, misalnya mengirim lampiran atau menyusulkan satu hal yang terlupa.
- Tanggapi satu hal yang paling penting dari pesan agen. Jangan merangkum ulang semua pertanyaan yang belum dijawab.
- Makin lama chat berjalan tanpa hasil, balasanmu makin pendek dan lelah, bukan makin panjang.
```

## Langkah eksekusi

Semua perintah dijalankan dari root repo.

### Prasyarat

1. `git status --short` harus kosong. `git log --oneline -1` dicatat. Jika `HEAD` bukan `288496e9`, jalankan `git diff --stat 288496e9 HEAD -- apps/api/src/services/ketik packages/types/src/ketik.ts apps/web/e2e/ketik-consumer-prompt-api.spec.ts`. Jika ada perubahan, lanjut hanya selama setiap blok Lama tetap ditemukan tepat sekali (aturan 4).
2. Supabase lokal harus hidup: `supabase status >/dev/null 2>&1 && echo up`. Jangan mencetak output lengkap `supabase status` (berisi key). Jika tidak `up`: STOP dan tanya Fajar.
3. Muat skill `trainers-superapp-tdd`.
4. Lane C: jalankan `graphify explain "ensureKetikAttachmentParts"` dan `graphify explain "generateConsumerResponse"`. Pemanggil yang diharapkan hanya `apps/api/src/services/ketik/server-sessions.ts`. Jika ada pemanggil lain: STOP dan laporkan.

Perintah test yang dipakai:

```bash
# satu project penuh
pnpm --filter @trainers/web exec playwright test --config playwright.api.config.ts --project ketik-consumer-prompt-real-backend
# satu test saja: tambahkan -g "<awal judul test>"
pnpm --filter @trainers/web exec playwright test --config playwright.api.config.ts --project ketik-consumer-prompt-real-backend -g "backend leaves proof alone when the agent says where to bring it"
```

### Commit 1 — guard lampiran (`fix(ketik)`)

1.1. Terapkan T1.

1.2. RED, satu test per run dengan `-g`. Hasil yang diharapkan (sudah dibuktikan di prototipe):

| Test (`-g`)                                                                 | Hasil RED yang diharapkan                                                                                        |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `backend leaves proof alone when the agent says where to bring it`          | gagal: `toEqual`, Received punya baris tambahan `"[SEND_IMAGE: 0]"`                                              |
| `backend leaves proof alone when the agent points to a reporting portal`    | gagal: sama, baris tambahan `"[SEND_IMAGE: 0]"`                                                                  |
| `backend never adds a fourth chat or edits a chat to attach proof`          | gagal: chat ketiga menjadi `"nanti saya kirim [SEND_IMAGE: 0]"`                                                  |
| `backend still attaches proof for a polite request without a question mark` | **lulus**: test pelindung agar deteksi baru tidak kehilangan permintaan sopan tanpa tanda tanya                  |
| `backend attaches proof the agent asks to see from the consumer's loan app` | gagal: Received hanya `["Ada kak"]` (tanpa `"[SEND_IMAGE: 0]"`), karena "di aplikasi" masih dianggap tujuan lain |

Jika hasil berbeda (misalnya gagal karena error lain, timeout, atau 500): STOP dan laporkan.

1.3. Terapkan Edit 1.1 sampai 1.5.

1.4. GREEN: jalankan project `ketik-consumer-prompt-real-backend` penuh. Harus `16 passed`.

1.5. Regresi, satu per satu:

```bash
pnpm --filter @trainers/web exec playwright test --config playwright.api.config.ts --project ketik-session-real-backend
```

```bash
E2E_KETIK_LIVE=1 pnpm --filter @trainers/web exec playwright test --config playwright.api.config.ts --project ketik-consumer-close-real-backend
```

`E2E_KETIK_LIVE=1` hanya menandai Supabase lokal sekali pakai; provider AI tetap mock. Jangan mengisi `E2E_SUPABASE_WORKDIR` (test rollback migration tetap skip). Hasil prototipe: project close `3 passed, 1 skipped`.

Kegagalan lingkungan yang sudah diketahui di project session: jika storage lokal tidak hidup (`scripts/integration/supabase-bootstrap.sh` memakai `supabase start -x storage-api,imgproxy`), test `historical attachments use the immutable session snapshot, sent-only projection and existing authorization` (`ketik-session-api-lifecycle.spec.ts:326`) gagal dengan `StorageApiError: name resolution failed`. Di baseline `288496e9` test ini gagal dengan cara yang sama (diperiksa 2026-12-02). Mode serial lalu melewati dua test sesudahnya; jalankan keduanya sendiri:

```bash
pnpm --filter @trainers/web exec playwright test --config playwright.api.config.ts --project ketik-session-real-backend -g "snapshot survives settings changes|concurrent turns are serialized"
```

Kegagalan lain apa pun: STOP dan laporkan. Hasil prototipe: `25 passed, 1 skipped, 1 failed` (test storage di atas), lalu dua test yang terlewat `2 passed`.

1.6. Typecheck:

```bash
pnpm --dir apps/api exec tsc --noEmit -p tsconfig.json
```

```bash
pnpm --filter @trainers/web typecheck
```

1.7. Format. File selain `prompt-policy.ts`:

```bash
pnpm exec prettier --check apps/web/e2e/ketik-consumer-prompt-api.spec.ts
```

Untuk `prompt-policy.ts`, perintah ini membandingkan masalah format sekarang dengan masalah format baseline. Output harus kosong, lalu tercetak `prompt-policy: tidak ada masalah format baru`:

```bash
F=apps/api/src/services/ketik/prompt-policy.ts; diff <(git show 288496e9:$F | pnpm exec prettier --stdin-filepath $F | diff <(git show 288496e9:$F) - | grep -v '^[0-9]') <(pnpm exec prettier $F | diff $F - | grep -v '^[0-9]') && echo "prompt-policy: tidak ada masalah format baru"
```

1.8. Dokumentasi `docs/modules.md`: sisipkan bullet ini tepat setelah bullet `**Keterangan gambar skenario**` (Edit, `old_string` = baris bullet itu, `new_string` = baris itu + baris baru):

```text
  - **Guard lampiran**: Bila model lupa menulis tag lampiran, backend menambahkan satu lampiran yang belum terkirim hanya jika satu kalimat agen meminta bukti untuk dikirim di chat ini, atau balasan konsumen menceritakan isi lampiran. Bukti yang agen arahkan ke polisi, bank, portal, atau email tidak memicu lampiran. Balasan yang sudah tiga chat dibiarkan: backend tidak menambah chat keempat dan tidak mengubah teks konsumen. Rencana: [KETIK — Konsumen AI lebih manusiawi dan guard lampiran](../plans/markdown/ketik-consumer-humanization.md).
```

1.9. Gerbang root, satu per satu: `pnpm typecheck`, `pnpm lint`, `pnpm build`, `git diff --check`.

1.10. Review `thermo-nuclear` atas diff commit 1. Perbaiki temuan P0–P2, lalu ulangi langkah 1.4 dan 1.6 sampai 1.9 yang terdampak.

1.11. Jika cakupan hanya commit 1: jalankan `GRAPHIFY_MAX_WORKERS=1 graphify update .` sekarang. Jika dua commit: jalankan setelah langkah 2.6.

1.12. `CHANGELOG.md`: tambahkan bullet ini paling atas di bawah heading tanggal hari commit (`## YYYY-MM-DD`; buat heading baru di atas heading lama jika belum ada):

```text
- fix(ketik): attach forgotten proof only when an agent sentence asks for it in this chat, not when the agent says to bring proof to the police, a bank or a portal, and never add a fourth chat or edit the consumer's text to attach it
```

1.13. Commit. Subjek sama persis dengan bullet changelog tanpa `- `. Paragraf terakhir berisi `Verified:` (hanya cek yang benar-benar jalan dan lulus) dan baris atribusi yang diminta harness executor. Contoh:

```text
fix(ketik): attach forgotten proof only when an agent sentence asks for it in this chat, not when the agent says to bring proof to the police, a bank or a portal, and never add a fourth chat or edit the consumer's text to attach it

The guard added an unsent attachment whenever the agent's message held a
proof word, so advice like "bring your ID and transfer proof to the bank
or police" sent a scenario image, and a three-chat reply got the tag glued
onto the consumer's last chat. It now checks each agent sentence for a
request to show proof in this chat, ignores proof meant for the police, a
bank, a portal or email, and leaves a three-chat reply as it is.

Verified: e2e ketik-consumer-prompt-real-backend 15 passed (RED first: G1-G3 failed as planned, G4 green); e2e ketik-session-real-backend <n> passed, <n> skipped; E2E_KETIK_LIVE=1 e2e ketik-consumer-close-real-backend <n> passed, <n> skipped; api tsc; web typecheck; pnpm typecheck; pnpm lint; pnpm build; prettier check; git diff --check; thermo-nuclear review
<baris atribusi harness executor>
```

Ganti angka dengan hasil sebenarnya. Push ke `main` (`git push origin main`) sudah diizinkan Fajar. Push ke `main` memicu deploy otomatis API (Railway, dan image Coolify setelah CI lulus), jadi perubahan guard langsung berlaku. Tidak ada perubahan DB.

### Commit 2 — prompt lebih manusiawi (`feat(ketik)`)

2.1. Terapkan T2.1 sampai T2.7.

2.2. RED, satu test per run dengan `-g`:

| Test (`-g`)                                        | Hasil RED yang diharapkan                                                                             |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `angry consumer: no helper role`                   | gagal di `Expected substring: "Maaf berulang tidak meredakanmu"`                                      |
| `angry consumer keeps one anger style per session` | gagal: `TypeError: pickKetikAngerStyle is not a function`                                             |
| `friendly consumer keeps calm etiquette`           | gagal di `Expected substring: "Kalau agen meminta bukti, jawab seperti orang yang tidak memegangnya"` |
| `critical consumer questions the answer`           | gagal di `Expected substring: not "terasa template"`                                                  |

Jika hasil berbeda: STOP dan laporkan.

2.3. Terapkan Edit 2.1 sampai 2.17.

2.4. GREEN: project `ketik-consumer-prompt-real-backend` penuh harus `18 passed`. Lalu ulangi regresi langkah 1.5 (aturan kegagalan storage yang sama berlaku).

2.5. Typecheck seperti langkah 1.6. Format:

```bash
pnpm exec prettier --check apps/api/src/services/ketik/consumer-response.ts apps/api/src/services/ketik/server-sessions.ts packages/types/src/ketik.ts apps/web/e2e/ketik-consumer-prompt-api.spec.ts docs/modules.md CHANGELOG.md
```

Lalu perintah `prompt-policy.ts` di langkah 1.7. Jika Prettier hanya meminta lipatan baris di kode baru, boleh `pnpm exec prettier --write` pada file yang disebut di perintah pertama (bukan `prompt-policy.ts`), lalu ulangi 2.4.

2.6. `docs/modules.md`: sisipkan bullet ini tepat setelah bullet `**Guard lampiran**` dari langkah 1.8:

```text
  - **Konsumen manusiawi**: Setiap sesi Marah memakai satu dari empat cara marah (`KETIK_ANGER_STYLES`) yang dipilih tetap dari id sesi. Nada Marah turun bertahap saat agen spesifik, jujur soal kewenangan OJK, dan memberi langkah konkret. Semua tipe biasanya membalas satu chat, tidak menilai cara agen menulis, dan menanggapi cek pemahaman sebagai kalimat layanan biasa. Rencana: [KETIK — Konsumen AI lebih manusiawi dan guard lampiran](../plans/markdown/ketik-consumer-humanization.md).
```

2.7. Gerbang root seperti langkah 1.9, review `thermo-nuclear` atas diff commit 2, lalu `GRAPHIFY_MAX_WORKERS=1 graphify update .` sekali.

2.8. `CHANGELOG.md`, bullet paling atas di bawah heading tanggal hari commit:

```text
- feat(ketik): make the AI consumer read like a person: one of four anger styles per angry session, no reviewer words like "template", a plain reply to the check-in question, usually one chat per turn, loud only at the peak, and a tone that eases when the agent is specific and honest
```

2.9. Commit dengan subjek sama persis dengan bullet di atas tanpa `- `, `Verified:` berisi cek yang benar-benar jalan (contoh format di langkah 1.13), lalu push ke `main`.

### Penutupan

3.1. Perbarui plan ini: ganti Status di header menjadi `DONE <tanggal>`, isi bagian Bukti eksekusi (perintah dan hasil persis), centang Tasklist.

3.2. Perbarui baris plan ini di `plans/README.md` (bagian "Module behavior plans") dengan status dan hasil test.

3.3. Wiki lokal (hanya di mesin Fajar; lewati dan laporkan jika tidak ada akses): ikuti `~/wiki/SCHEMA.md`. Di `~/wiki/entities/ketik-module.md`, bagian KETIK, perbarui bullet "Lampiran skenario dipetakan…" dengan aturan guard baru, tambahkan satu bullet tentang gaya marah per sesi, lalu catat di `~/wiki/log.md`.

3.4. Catat `TANGGAL_DEPLOY` di plan ini: tanggal sehari setelah push commit 2 (format `YYYY-MM-DD`). Query pengukuran memakai tanggal itu.

## Kriteria selesai

- Project `ketik-consumer-prompt-real-backend`: 16 lulus setelah commit 1, 18 lulus setelah commit 2, dengan RED yang tercatat sesuai tabel.
- Project `ketik-session-real-backend` dan `ketik-consumer-close-real-backend` lulus; satu-satunya kegagalan yang boleh adalah test lampiran historis yang butuh storage, dan hanya jika storage lokal mati dan baseline gagal sama.
- `tsc` api, typecheck web, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `git diff --check` exit 0. Format sesuai langkah 1.7 dan 2.5.
- Review `thermo-nuclear` tanpa temuan P0–P2 yang terbuka.
- Setiap commit punya bullet `CHANGELOG.md` dan trailer `Verified:`.
- Tidak ada perubahan di luar file yang disebut plan ini (`git diff --stat` per commit).

## Pengukuran sesudah deploy

E2E hanya membuktikan instruksi yang dikirim ke model, bukan cara model membalas. Efek nyata diukur dari sesi produksi setelah deploy.

- Siapa: Fajar menjalankan atau menyetujui setiap query (prod `ruosnjmtywcrghjgqugz`, read-only, satu `SELECT`/`WITH` per query, tanpa titik koma). Query di bawah sudah lolos aturan `.claude/hooks/guard-remote.sh` dan berjalan di DB lokal.
- Kapan: setelah Q-0 menunjukkan minimal 8 sesi Marah baru (`C_sesudah`) dengan minimal 8 pesan konsumen.
- Ganti `<TANGGAL_DEPLOY>` dengan tanggal dari langkah 3.4. Baris `B_sebelum` harus sama atau hampir sama dengan baseline di atas (bisa bertambah oleh sesi antara 2026-12-02 dan deploy).
- Q-A sampai Q-C adalah query baseline yang sama, hanya pembagian era-nya yang diganti, jadi angka sebelum dan sesudah sebanding.

Q-0 — jumlah sesi per era dan tipe:

```sql
select case when h.date >= '<TANGGAL_DEPLOY>' then 'C_sesudah' else 'B_sebelum' end era,
 coalesce(k.snapshot->'config'->'consumerType'->>'id', '(tanpa sesi)') tipe,
 count(*) sesi
from ketik_history h
left join ketik_sessions k on k.history_id = h.id
where h.date >= '2026-10-17'
 and (select count(*) from jsonb_array_elements(h.messages) e where e->>'sender' = 'consumer') >= 8
group by 1, 2 order by 1, 2
```

Q-A — kebiasaan per sesi (sesi dengan minimal 8 pesan konsumen):

```sql
with m as (
  select h.id, case when h.date >= '<TANGGAL_DEPLOY>' then 'C_sesudah' else 'B_sebelum' end era, e->>'sender' s, e->>'text' t, ord
  from ketik_history h, jsonb_array_elements(h.messages) with ordinality x(e, ord)
  where h.date >= '2026-10-17'
), c as (select * from m where s='consumer'),
per_sess as (
 select era, id,
  bool_or(t ~* 'template|copas|c.py ?paste|kaset rusak|jawaban baku|\mbaku\M') f_template,
  bool_or(t ~* 'atasan|supervisor|\mspv\M|manager') f_atasan,
  bool_or(t ~* 'viral') f_viral,
  bool_or(t ~* '(jelas|cukup)' and t ~* 'buru|nutup|udahan|tutup|ditanya') f_cekjelas,
  bool_or(t ~* 'tempat lain') f_lapor_lain,
  bool_or(t ~* 'cuma (terima ?kasih|makasih|maaf|prihatin|mohon maaf)|ucapan prihatin|maaf (terus|mulu|melulu)|(terima ?kasih|makasih) doang') f_tolak_empati,
  bool_or(t ~* 'ya ?udah ?lah|yaudah lah') f_yaudahlah,
  count(*) n_c
 from c group by era, id)
select era, count(*) sesi,
 sum(f_template::int) template, sum(f_atasan::int) atasan, sum(f_viral::int) viral, sum(f_cekjelas::int) protes_cekjelas,
 sum(f_lapor_lain::int) lapor_lain, sum(f_tolak_empati::int) tolak_empati, sum(f_yaudahlah::int) yaudahlah
from per_sess where n_c >= 8 group by era order by era
```

Q-B — jumlah chat per giliran dan giliran "keras" (semua sesi):

```sql
with m as (
  select h.id, case when h.date >= '<TANGGAL_DEPLOY>' then 'C_sesudah' else 'B_sebelum' end era, e->>'sender' s, e->>'text' t, ord,
   sum(case when e->>'sender'<>'consumer' then 1 else 0 end) over (partition by h.id order by ord) grp
  from ketik_history h, jsonb_array_elements(h.messages) with ordinality x(e, ord)
  where h.date >= '2026-10-17'
), turns as (
  select era, id, grp, count(*) bubbles, bool_or(t ~ '(!!|\?!|!\?)') loud
  from m where s='consumer' and t !~ '^\s*\[SEND_IMAGE' group by era, id, grp
)
select era,
 count(*) turns,
 round(100.0*count(*) filter (where bubbles=1)/count(*),0) pct_1,
 round(100.0*count(*) filter (where bubbles=2)/count(*),0) pct_2,
 round(100.0*count(*) filter (where bubbles>=3)/count(*),0) pct_3plus,
 round(100.0*count(*) filter (where loud)/count(*),0) pct_turn_loud
from turns group by era order by era
```

Q-C — panjang dan "keras" per sesi, paruh pertama vs paruh kedua:

```sql
with m as (
  select h.id, h.final_score, case when h.date >= '<TANGGAL_DEPLOY>' then 'C_sesudah' else 'B_sebelum' end era,
   e->>'sender' s, e->>'text' t, ord, jsonb_array_length(h.messages) n
  from ketik_history h, jsonb_array_elements(h.messages) with ordinality x(e, ord)
  where h.date >= '2026-10-17'
)
select era, left(id::text,8) sid, final_score,
 count(*) filter (where s='consumer' and t !~ '^\s*\[SEND_IMAGE') c_msgs,
 round(100.0*count(*) filter (where s='consumer' and ord <= n/2 and t ~ '(!!|\?!|!\?)')/nullif(count(*) filter (where s='consumer' and ord <= n/2),0),0) loud_paruh1,
 round(100.0*count(*) filter (where s='consumer' and ord > n/2 and t ~ '(!!|\?!|!\?)')/nullif(count(*) filter (where s='consumer' and ord > n/2),0),0) loud_paruh2,
 round(avg(length(t)) filter (where s='consumer' and ord <= n/2),0) len_paruh1,
 round(avg(length(t)) filter (where s='consumer' and ord > n/2),0) len_paruh2
from m group by era, id, final_score having count(*) filter (where s='consumer') >= 8 order by 1, 2
```

Target yang diusulkan, dinilai pada sesi `C_sesudah`:

| Ukuran                           | Baseline  | Target      |
| -------------------------------- | --------- | ----------- |
| `pct_1` (Q-B)                    | 11%       | ≥ 40%       |
| `pct_turn_loud` (Q-B)            | 76%       | ≤ 40%       |
| `template` (Q-A)                 | 7/10      | ≤ 2/10      |
| `lapor_lain` (Q-A)               | 6/10      | ≤ 2/10      |
| `yaudahlah` (Q-A)                | 7/10      | ≤ 4/10      |
| `atasan` (Q-A)                   | 4/10      | ≤ 3/10      |
| `len_paruh2 <= len_paruh1` (Q-C) | 0/10 sesi | ≥ 6/10 sesi |

Jika target meleset, bawa transkrip sesi `C_sesudah` ke Fajar dan putuskan bersama. Jangan menyetel prompt lagi tanpa melihat transkrip.

Batas pengukuran:

- Gaya marah tidak disimpan. Untuk melihat gaya sebuah sesi, hitung `pickKetikAngerStyle(<ketik_sessions.id>)` secara lokal.
- Uji dengan AI sungguhan sebelum deploy memakan token dan butuh izin Fajar; tidak termasuk plan ini.

## Bukti

Prototipe 2026-12-02 di `288496e9` (semua edit diterapkan dengan skrip, diuji, lalu dikembalikan dengan `git checkout`; tidak ada commit):

- Semua blok Lama ditemukan tepat sekali.
- Format: kode baru Prettier-clean; `prompt-policy.ts` hanya menyisakan tiga masalah format baseline.
- `pnpm --dir apps/api exec tsc --noEmit -p tsconfig.json` exit 0; `pnpm --filter @trainers/web typecheck` exit 0.
- GREEN `ketik-consumer-prompt-real-backend`: `17 passed (25.8s)`.
- RED per test dengan hanya spec baru (sumber baseline): G1, G2, G3 gagal dengan diff seperti tabel 1.2; G4 lulus; Marah gagal di "Maaf berulang tidak meredakanmu"; gaya marah `TypeError: pickKetikAngerStyle is not a function`; ramah gagal di kalimat tanpa lampiran; Kritis gagal di `not "terasa template"`.
- Run penuh project prompt dengan sumber baseline berhenti setelah kegagalan pertama (`1 failed, 1 passed, 15 did not run`), karena itu RED dijalankan per test.
- Regresi dengan semua edit: `ketik-session-real-backend` `25 passed, 1 skipped, 1 failed` (test lampiran historis, `StorageApiError: name resolution failed`; baseline gagal sama), dua test yang terlewat `2 passed` saat dijalankan sendiri; `E2E_KETIK_LIVE=1 ketik-consumer-close-real-backend` `3 passed, 1 skipped`.
- Query Q-0 sampai Q-C lolos aturan hook prod dan berjalan di DB lokal (0 baris, tanpa error).
- Belum dijalankan di prototipe: `pnpm typecheck`, `pnpm lint`, `pnpm build`, review `thermo-nuclear`, uji AI sungguhan.

Bukti eksekusi commit 1 (2026-12-02):

- `pnpm --dir apps/web exec playwright test --config=playwright.api.config.ts --project ketik-consumer-prompt-real-backend --reporter=line --workers=1`: 16 passed (RED lebih dulu: G1–G3 dan G5 gagal sesuai rencana, G4 hijau sebagai test penjaga).
- Project `ketik-session-real-backend` (perintah sama, `--workers=1`): 25 passed, 1 skipped, 1 failed, 2 did not run. Satu kegagalan adalah "historical attachments use the immutable session snapshot, sent-only projection and existing authorization" (`ketik-session-api-lifecycle.spec.ts:326`) dengan `StorageApiError: name resolution failed` karena storage lokal dikecualikan; gagal sama di baseline. Dua test yang tidak jalan (mode serial) dijalankan sendiri dengan `-g "snapshot survives settings changes|concurrent turns are serialized"`: 2 passed. Total efektif 27 passed, 1 skipped.
- `E2E_KETIK_LIVE=1 ... --project ketik-consumer-close-real-backend`: 3 passed, 1 skipped.
- `pnpm --filter @trainers/api typecheck` dan `pnpm --filter @trainers/web typecheck`: exit 0.
- `prettier --check` (spec, `docs/modules.md`, plan, `CHANGELOG.md`) lulus; perintah `prompt-policy.ts` langkah 1.7 mencetak `prompt-policy: tidak ada masalah format baru`.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `git diff --check`: exit 0.
- Review `thermo-nuclear` menemukan satu P2 ("di aplikasi" salah dianggap saran ke tempat lain sehingga permintaan screenshot tagihan dari aplikasi pinjol dilewati); diperbaiki RED-first dengan test G5.

Bukti eksekusi commit 2 (2026-12-02):

- T2.1–T2.7 dan Edit 2.1–2.17 diterapkan dengan skrip; setiap blok Lama ditemukan tepat sekali.
- RED per test (`pnpm --dir apps/web exec playwright test --config=playwright.api.config.ts --project ketik-consumer-prompt-real-backend -g "<judul>" --reporter=line --workers=1`), semua exit 1 sesuai tabel 2.2: `angry consumer: no helper role` gagal di `Expected substring: "Maaf berulang tidak meredakanmu"`; `angry consumer keeps one anger style per session` gagal dengan `TypeError: pickKetikAngerStyle is not a function`; `friendly consumer keeps calm etiquette` gagal di `Expected substring: "Kalau agen meminta bukti, jawab seperti orang yang tidak memegangnya"`; `critical consumer questions the answer` gagal di `Expected substring: not "terasa template"`.
- GREEN project `ketik-consumer-prompt-real-backend` penuh (`--workers=1`): exit 0, 18 passed.
- Project `ketik-session-real-backend`: 25 passed, 1 skipped, 1 failed, 2 did not run. Kegagalan satu-satunya adalah test lampiran historis (`ketik-session-api-lifecycle.spec.ts:326`) dengan `StorageApiError: name resolution failed`, sama dengan baseline. `-g "snapshot survives settings changes|concurrent turns are serialized"`: 2 passed. Total efektif 27 passed, 1 skipped.
- `E2E_KETIK_LIVE=1 ... --project ketik-consumer-close-real-backend` (tanpa `E2E_SUPABASE_WORKDIR`): 3 passed, 1 skipped.
- `pnpm --filter @trainers/api typecheck` dan `pnpm --filter @trainers/web typecheck`: exit 0.
- `prettier --check` langkah 2.5 lulus; perintah `prompt-policy.ts` langkah 1.7 mencetak `prompt-policy: tidak ada masalah format baru`.
- `pnpm typecheck`, `pnpm lint` (0 error; tidak ada warning di file yang diubah), `pnpm build`, `git diff --check`: exit 0. `GRAPHIFY_MAX_WORKERS=1 graphify update .`: exit 0.
- Review `thermo-nuclear`: PASS, tanpa temuan P0–P2. Deskripsi tipe default menimpa salinan tersimpan (`settings-history.ts`), jadi teks deskripsi baru berlaku untuk konfigurasi lama; `generateConsumerResponse` hanya dipanggil dari `server-sessions.ts`.

## Tasklist

- [x] Analisis sesi KETIK produksi dan baseline.
- [x] Prototipe lokal: jangkar, format, typecheck, RED/GREEN, regresi; lalu dikembalikan.
- [x] Fajar: putuskan D1–D4 dan cakupan (2026-12-02: pilihan plan, dua commit).
- [x] Commit 1: T1, RED, Edit 1.1–1.5, GREEN, regresi, gerbang, review, docs, changelog, commit, push.
- [x] Commit 2: T2.1–T2.7, RED, Edit 2.1–2.17, GREEN, regresi, gerbang, review, docs, Graphify, changelog, commit, push (2026-12-02).
- [x] Penutupan: status plan, `plans/README.md` (wiki: menyusul; `TANGGAL_DEPLOY`: 2026-12-03, sehari setelah push 2026-12-02).
- [ ] Fajar: jalankan Q-0 sampai Q-C setelah minimal 8 sesi Marah baru; isi hasilnya di sini.
