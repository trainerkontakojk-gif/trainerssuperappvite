# Urutan, naik turun, dan foto di Ranking SIDAK

Lane C. Mockup disetujui Fajar 25 Des 2026 ("Oke kerjakan").

## Requirement

- HP (< 1024px) mendapat tombol `Urutkan` dengan lima pilihan. Laptop tetap memakai judul kolom.
- Bawaan tetap prioritas coaching (temuan terbanyak).
- Nomor dan naik/turun mengikuti urutan yang dipilih. Urutan nama tidak punya naik/turun.
- Temuan kritikal tidak tampil di tabel dan tidak menentukan urutan.
- Foto agen 40px dari Profiler, inisial bila kosong.
- Judul Temuan/Skor di HP masuk ke dalam kartu; nama tim tidak terpotong.

## Design

- API menghitung posisi keempat urutan angka (`rankPositions` di `agent-rank-order.ts`), termasuk pembandingnya, dan mengirimnya sebagai `positions`. Browser hanya memilih urutan, jadi aturan seri ada di satu tempat.
- `rank`/`rankChange` tetap sama dengan `positions.most_findings` untuk Dashboard dan pemakai lain.
- Foto diambil dari cache peserta yang sudah ada (tanpa query tambahan) dan ditandatangani di route.

## Tasklist

- [x] Tes RED
- [x] API dan tipe
- [x] Tampilan, unduhan
- [x] Tes GREEN, tangkapan layar HP dan laptop
