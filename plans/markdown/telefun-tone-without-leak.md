# Telefun — konsumen Live sehidup varian C tanpa kebocoran arahan

Status: **Task 1 selesai (`8ca278ce`); Task 2 lolos teknis tetapi tetap datar saat didengar Fajar; 2026-12-07 Fajar memutuskan varian C dikembalikan (lihat Hasil → Keputusan 2026-12-07). Task 3 tidak dikerjakan.** Task 1 = Lane **C** (perilaku prompt konsumen di `apps/web`). Task 2 = spike lokal tanpa kode produk. Task 3 = Lane **C/D** (jalur `contextUpdate` di broker `apps/telefun` + pemicu di browser), hanya bila Task 2 lolos dan Fajar mengizinkan. Disusun 2026-12-06.

## Cara membaca plan ini (worker)

1. Baca dulu: `AGENTS.md`, `docs/AGENT_WORKFLOW.md` (§3 lane, §4 changelog, §7 verifikasi), `.claude/skills/trainers-superapp-tdd/SKILL.md`, lalu plan `telefun-tone-direction.md` (asal varian C) dan `telefun-consumer-realism.md` (alasan C dicabut).
2. Kerjakan task berurutan. Setiap titik **STOP** berarti berhenti dan laporkan bukti ke Fajar.
3. Jangan menambah atau menjalankan unit test tanpa izin Fajar. Satu test run pada satu waktu.
4. Push ke `main` = deploy produksi. Jangan pernah mencetak atau meng-commit `GEMINI_API_KEY`.

## Latar

- Spike 28 Okt (`~/Downloads/Telefun Sampel Suara/2 …` dan `3 …`): varian **C** (catatan nada per giliran) terdengar paling hidup dibanding A (prompt produksi) dan B (arahan vokal di atas prompt).
- C diimplementasikan (`a6663be7`, `toneDirector.ts`, `clientContent` dengan `turnComplete: false`) lalu **dicabut** 5 Des (`9e2733c3`) karena arahan bocor dan `clientContent` dibaca model sebagai giliran `user`.
- Dua sumber bocor:
  1. **Saluran**: prosa arahan masuk sebagai giliran pengguna.
  2. **Isi**: arahan menyebut **aksi** ("helaan napas", "decak"), lalu model menarasikannya (`(Menghela napas panjang)`, `(Decak kesal)`) alih-alih melakukannya dengan suara. Aksi nonverbal juga dobel dengan klip pra-buat.

## Requirement

- **R1 — Isi prompt tanpa kata aksi.** Arahan vokal konsumen hanya mendeskripsikan kualitas akustik (tempo, tinggi nada, volume, tekanan kata, jeda, suara basah/bergetar/sengau/tercekat). Kata aksi nonverbal (helaan napas, decak, tawa kecil sinis, terisak, menangis sebagai aksi) dihapus; bunyi nonverbal tetap dari klip pra-buat.
- **R2 — Kontras vokal pada momen struktural.** Untuk kode yang sudah ada (`HOLD_END` normal/lama, `AGENT_SILENT`, `TIME_CUE`), penjelasan kodenya memuat warna suara yang tegas sesuai tipe konsumen.
- **R3 — Tidak ada pemilih nada semantik.** Aplikasi tidak menilai apakah jawaban agen "template" atau "konkret"; penilaian itu tetap milik model lewat aturan tangga kesabaran di prompt. Aturan tetap hanya boleh memakai momen struktural: pembukaan, akhir hold pendek/lama, agen diam, tahap waktu.
- **R4 — Saluran arahan tidak boleh memicu giliran.** Arahan nada tidak dikirim lewat `realtimeInput.text` (memicu jawaban) atau `clientContent` (dibaca sebagai giliran `user`). Kandidat satu-satunya: `contextUpdate.systemInstruction`, yang harus lolos Task 2 dulu.
- **R5 — Nol bocor.** Tidak ada kode, arahan, atau aksi yang terucap di audio maupun muncul di `outputTranscription`.
- **Bukan scope:** mesin cascade/TTS (plan `telefun-cascade-tts-experiment.md`, berhenti di Task 0), mengubah klip nonverbal, model pengarah nada, perubahan skema.

## Fakta kode (diverifikasi 2026-12-06; drift-check sebelum mulai)

- Prompt: `apps/web/src/routes/telefun/services/promptBuilder.ts`. Kata aksi masih ada di:
  - baris 29 (`ARAHAN VOKAL` marah): "sesekali helaan napas";
  - baris 35 (`ARAHAN VOKAL` pasrah): "napas tersendat sebelum kalimat";
  - baris 182 (`EMOSI` pasrah): "terisak";
  - baris 269 (`GAYA BAHASA DAN EKSPRESI`): "helaan napas, decak, tawa kecil sinis".
- Kode runtime: `liveControlCues.ts` (`LIVE_CONTROL_INSTRUCTIONS`, `AGENT_SILENT_CUE`, `TIME_CUES`, `HOLD_END_CUES`). Dikirim lewat `buildGeminiControlCueMessage()` = `{ realtimeInput: { text } }` (`liveProtocol/gemini.ts:66`), yang memicu jawaban; cocok untuk momen ketika konsumen memang harus bicara.
- `contextUpdate.systemInstruction` sudah dipakai broker di `apps/telefun/src/providers/GeminiLiveAdapter.ts` (`sendProviderMessage`), **hanya** untuk Gemini 4 Live + profil hardcomplain saat hold lama. `contextUpdate` **mengganti seluruh** system instruction, jadi broker menyusun ulang prompt lengkap + `HARDCOMPLAIN_HOLD_DIRECTION`. Di jalur itu `contextUpdate` langsung diikuti `LONG_HOLD_INPUT` (pemicu jawaban), sehingga belum terbukti apakah `contextUpdate` sendirian memicu respons, dan apakah `gemini-3.8-live` menerimanya.
- Sanitizer transkrip: `apps/telefun/src/transcript-sanitizer.ts` `CONTROL_MARKER` sudah cocok dengan varian `TONE…`, tetapi membuang **sampai akhir kalimat**, sehingga ucapan asli di kalimat yang sama ikut hilang. Sanitizer hanya membersihkan transkrip, bukan audio.
- Sejak 5 Des Gemini 3.1 Flash hanya menerima mikrofon setelah setup; Task 3 hanya untuk 3.8 Live dan 4 Live.

## Tasklist

### Task 1 — Bersihkan kata aksi dan pertajam kontras pada kode (R1, R2)

- [x] Muat `trainers-superapp-tdd`. Drift-check baris di atas.
- [x] RED E2E di `apps/web/e2e/telefun-consumer-prompt.spec.ts` (pola `mockTelefunVoiceServer`): system instruction untuk `marah`, `pasrah`, dan satu tipe lain tidak memuat daftar kata aksi (`helaan napas`, `menghela`, `decak`, `tawa`, `terisak`, `isak`, `menangis` sebagai aksi); tetap memuat deskripsi akustik inti (mis. `bergetar`, `tempo`, `tekan`). Penjelasan `HOLD_END` lama, `AGENT_SILENT`, dan `TIME_CUE` penutup memuat arahan warna suara.
- [x] GREEN: ubah teks di `promptBuilder.ts` dan `LIVE_CONTROL_INSTRUCTIONS`; selaraskan `HARDCOMPLAIN_HOLD_DIRECTION` bila memuat kata aksi. Jangan mengubah urutan blok prompt atau format kode.
- [x] Jalankan ulang spec prompt, `telefun-agent-silence.spec.ts`, dan `telefun-nonverbal.spec.ts` satu per satu.
- [x] Dengar ulang (E2E tidak bisa menilai suara): skrip lokal mengirim 3 giliran agen tetap ke `gemini-3.8-live` untuk `marah` dan `pasrah`, simpan WAV di `~/Downloads/Telefun Sampel Suara/13 Prompt tanpa kata aksi/`. Batas: ≤ 4 sesi Live, tanpa TTS (pakai ulang WAV agen dari `12 Cascade vs Live/agent/`).
- [x] **STOP:** Fajar mendengar dan memutuskan (a) cukup hidup → selesai, Task 2–3 tidak perlu; (b) kurang hidup → lanjut Task 2.
- [x] Commit `fix(telefun): …` + CHANGELOG + `Verified:`.

### Task 2 — Spike `contextUpdate` di Gemini 3.8 Live (tanpa kode produk)

- [x] Context7: konfirmasi bentuk pesan `contextUpdate`/`systemInstruction` mid-session dan dukungan per model Live.
- [x] Skrip lokal di `scripts/telefun/` (pola `cascade-ab.ts`; tidak dipanggil build/CI/runtime). Satu sesi `gemini-3.8-live` dan satu `gemini-4-live`, prompt produksi hasil Task 1.
- [x] Jawab tiga pertanyaan ya/tidak, masing-masing dengan bukti pesan server:
  1. Apakah `contextUpdate.systemInstruction` diterima (tidak menutup socket / error)?
  2. Apakah `contextUpdate` sendirian memicu jawaban konsumen (ada `modelTurn` tanpa audio agen baru dalam 3 dtk)?
  3. Apakah baris arahan di ujung instruksi bocor (terucap atau ada di `outputTranscription`)?
- [x] Uji isi: baris pendek di ujung instruksi berisi deskripsi suara saja (mis. setelah hold lama: "Suaramu sekarang tegang dan lebih cepat, tekanan pada kata tunggu."), dikirim tepat sebelum `HOLD_END` atau pada pembukaan. Bandingkan dengan tanpa baris itu untuk input agen yang sama; simpan WAV di `14 Spike contextUpdate/`.
- [x] Batas: ≤ 6 sesi Live, tanpa TTS. (Terpakai 5.)
- [ ] **STOP:** bila (1) tidak, (2) ya, atau (3) ya, laporkan dan berhenti; jangan memakai saluran lain. Bila lolos dan Fajar menilai lebih hidup → Fajar memutuskan lanjut ke Task 3.

### Task 3 — Arahan struktural via `contextUpdate` (hanya bila Task 2 lolos dan disetujui)

- [ ] Detail diturunkan dari hasil Task 2. Batasan desain yang sudah pasti:
  - Arahan = satu baris deskripsi suara di ujung system instruction lengkap, dipilih dari tabel tetap per tipe konsumen × momen struktural (R3). Tidak ada kode abstrak `T1/T2`.
  - Satu tempat transisi (aturan AGENTS.md "no new implicit state machines"): momen struktural → baris arahan aktif; baris dibersihkan kembali ke prompt dasar setelah giliran konsumen yang dituju selesai.
  - Broker menyusun ulang instruksi lengkap (seperti jalur hardcomplain sekarang); browser hanya mengirim kode momen, bukan prosa.
  - Jalur hardcomplain Gemini 4 yang ada digabung ke mekanisme ini, bukan dibiarkan sebagai jalur kedua.
- [ ] RED/GREEN E2E `-api.spec` dengan `apps/telefun` lokal + upstream Gemini palsu: `contextUpdate` terkirim pada momen yang benar, tidak ada `realtimeInput.text`/`clientContent` untuk arahan nada, model 3.1 Flash tidak menerima apa pun.
- [ ] Gate akhir: `thermo-nuclear`, typecheck/lint/build, E2E terfokus satu per satu, dengar ulang oleh Fajar.

## Risiko

- `contextUpdate` mungkin tidak didukung di 3.8 Live atau ikut memicu jawaban; Task 2 adalah gerbang murah sebelum kode.
- Menghapus kata aksi bisa membuat suara sedikit lebih datar; diimbangi kontras akustik yang lebih tegas dan klip nonverbal yang sudah ada. Diukur dengan dengar ulang di Task 1.
- Penggantian system instruction mid-session bisa memengaruhi konteks; diamati di Task 2.

## Hasil

### Task 1 — 2026-12-06

- Kata aksi dihapus dari `promptBuilder.ts` (arahan vokal marah/pasrah, emosi pasrah, gaya bahasa, contoh arahan panggung) dan dari deskripsi bawaan `pasrah` di `telefunSettings.ts` (masuk prompt lewat PROFIL LENGKAP). `LIVE_CONTROL_INSTRUCTIONS` mendapat baris "Warna suara pada kode". `HARDCOMPLAIN_HOLD_DIRECTION` sudah bersih.
- E2E: RED 3/3 gagal ("helaan napas" ada); GREEN 4/4; regresi `telefun-consumer-prompt` 27/27, `telefun-agent-silence` 3/3, `telefun-nonverbal` 4/4. Assertion teks pasrah lama di spec disesuaikan; satu assertion `"terisak"` di unit test lama `telefun-prompt-builder.test.ts` dihapus atas izin Fajar (tidak dijalankan).
- Dengar (`13 Prompt tanpa kata aksi/live/` vs `12 Cascade vs Live/live/`, 2 sesi Live × 3 giliran, tanpa TTS): tidak ada aksi yang dinarasikan di kedua versi. **Fajar: masih kurang hidup → lanjut Task 2; perubahan Task 1 tetap dipakai.**
- Catatan: tipe pasrah yang tersimpan di pengaturan DB bisa masih memuat teks deskripsi lama; belum dicek.

### Task 2 — 2026-12-06: lolos teknis, menunggu dengar

Skrip: `pnpm exec tsx scripts/telefun/context-update-spike.ts` (helper dipakai ulang dari `cascade-ab.ts`). Konsumen `marah`/pinjol, suara Orus, prompt produksi hasil Task 1 dengan cue runtime menyala. Urutan per sesi: sapaan agen → "mohon ditunggu" → hening hold 5 dtk → [perlakuan: `contextUpdate.systemInstruction` = prompt lengkap + `VOCAL_LINE`, lalu diamati 4 dtk] → `HOLD_END LAMA` → agen meminta data. Data dan WAV: `~/Downloads/Telefun Sampel Suara/14 Spike contextUpdate/` (`<model>-<control|treatment>-<giliran>.wav`, `results-*.json`).

- **Context7:** dokumentasi Live API tidak memuat `contextUpdate` dan menyatakan konfigurasi sesi tidak bisa diubah selama koneksi terbuka. Perilaku hanya terbukti empiris; bisa berubah tanpa pemberitahuan.
- **(1) Diterima?** Ya di `gemini-3.8-live` dan `gemini-4-live`: socket tetap terbuka, tidak ada pesan error.
- **(2) Memicu jawaban sendiri?** Tidak di keduanya: 0 pesan server dalam 4 dtk setelah `contextUpdate`.
- **(3) Bocor?** Tidak: tidak ada kata dari baris arahan (`arahan`, `suaramu`, `tempo`, `ditekan`, `nada naik`) di `outputTranscription`, 4 sesi.
- **Efek pada teks jawaban `HOLD_END LAMA`** (suara hanya bisa dinilai dengan mendengar):
  - 3.8 kontrol: "Gimana, Mas? Udah ada kejelasan belum soal penagihan liar ini?"; perlakuan: "Halo? Gimana kelanjutannya, Mas Andi?" — tidak lebih tajam dari teksnya.
  - 4 kontrol: "Lama banget! Gimana ini, sudah ada kepastian belum…"; perlakuan: "Gimana Mas Andi? Kepastiannya gimana? Saya sudah resah sekali ini!" — setara.
  - Belum terbukti bahwa `contextUpdate` benar-benar diterapkan; "tidak error" bukan bukti pengaruh.
- **Catatan run:** sesi kontrol `gemini-4-live` pertama macet di giliran "mohon ditunggu" (tidak ada jawaban dalam 60 dtk); dijalankan ulang sekali dan lengkap. Sesi yang macet tidak dipakai sebagai data.
- **STOP:** Fajar mendengar pasangan `*-control-3-hold-end-lama.wav` vs `*-treatment-3-hold-end-lama.wav` (dan giliran 4) lalu memutuskan Task 3.

### Keputusan 2026-12-07 — varian C dikembalikan

- Fajar mendengar hasil Task 2: masih datar. Penyebabnya, C mengirim catatan nada di setiap momen (pembukaan, setiap giliran, akhir hold, agen diam) sebagai giliran `user` tepat sebelum model menjawab. Spike Task 2 hanya mengirim satu baris di ujung system instruction, satu kali.
- Kebocoran C tidak pernah diukur. Pencabutan `9e2733c3` diverifikasi dengan WebSocket tiruan; satu-satunya pengukuran di Gemini asli (spike 10) 0/3 bocor. Fajar: belum terbukti, kembalikan C.
- Yang dikembalikan hanya catatan nada (`toneNotes.ts`, `clientContent` + `turnComplete: false`) untuk tipe marah dan pasrah, plus satu baris instruksi TONE di prompt. Isi catatan dibersihkan dari kata aksi (Task 1). Perbaikan lain dari `9e2733c3` tetap: kode kontrol, klip nonverbal lokal, dan Flash 3.1 tanpa isyarat runtime (catatan juga tidak dikirim ke Flash).
- Bukti: RED 4 gagal/2 lulus → GREEN 6 lulus; regresi `telefun-consumer-prompt`, `telefun-agent-silence`, `telefun-nonverbal` 34 lulus. Probe sesi nyata (skrip scratch, tidak di-commit): `gemini-3.8-live` dan `gemini-4-live` menerima tiga catatan di tengah sesi, menjawab audio agen 1,2–2,2 dtk, koneksi tetap terbuka, isi catatan tidak terucap.
- Pantau: bila catatan terdengar terucap di sesi nyata, laporkan dengan rekaman sesinya; itu data bocor pertama yang terukur.
