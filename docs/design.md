# Trainers SuperApp Design System Guidelines

Dokumen ini mendeskripsikan aturan desain (Design Guidelines) yang menjadi acuan utama (Source of Truth) untuk seluruh antarmuka (UI) dalam proyek Trainers SuperApp. Desain ini diadaptasi dari pembaruan UI _Landing Page_ dan _Auth Modal_ yang berfokus pada estetika minimalis, modern, dan profesional (mengacu pada gaya desain _Linear_ atau _Vercel_).

Setiap _engineer_ atau sub-agen (AI) **WAJIB** merujuk pada dokumen ini saat melakukan implementasi atau redesain modul apapun.

> **Catatan konsolidasi:** `DESIGN.md` (root) adalah pointer ke dokumen ini. Seluruh skill (ui-ux-pro-max, impeccable) wajib membaca `docs/design.md`, bukan duplikat lain.

---

## 1. Design Philosophy & "No AI Slop" Rule

- **Utility-First & Minimalist:** Desain berfokus pada konten dan fungsionalitas. Hindari dekorasi yang tidak memiliki makna semantik.
- **High Contrast & Crisp:** Gunakan garis tepi (_border_) yang tegas, kontras warna yang jelas, dan hindari bayangan (_drop-shadow_) yang terlalu lembut/berlebihan.
- **NO "AI SLOP":**
  - **Dilarang** menggunakan lencana (_badge_) dekoratif dengan ikon yang tidak berguna (misal: badge "Masuk Aman" dengan ikon tameng).
  - **Dilarang** menggunakan gradien kompleks, _floating blobs_, atau warna neon yang tidak selaras, kecuali memang diinstruksikan.
  - Hierarki informasi dibangun menggunakan **Tipografi** dan **Spasi**, bukan dengan kotak/warna-warni latar belakang yang berlebihan.

---

## 2. Warna

Semua warna lewat token CSS di `apps/web/src/index.css`; jangan menulis hex di komponen. Tema terang dan gelap memakai nama token yang sama.

| Token | Dipakai untuk |
| ----- | ------------- |
| `--bg` / `bg-background` | Latar halaman |
| `--surface` / `bg-surface`, `bg-card` | Kartu, panel, kolom isian |
| `--border` / `border-border` | Garis tepi; pemisah utama antar kartu dan baris |
| `--fg` / `text-foreground` | Teks utama (≥ 7:1) |
| `--fg2` / `text-fg2` | Deskripsi, teks kedua (≥ 4.5:1) |
| `--fg3` / `text-muted-foreground` | Meta: tanggal, label kolom, keterangan |
| `--inv-bg` / `bg-primary` | Tombol utama (hitam di terang, putih di gelap) |
| `--success` | Membaik, berhasil |
| `--warning` | Perlu perhatian, periode berjalan |
| `--destructive-text` | Memburuk, galat (teks di permukaan netral) |
| `--destructive` | Isi tombol hapus |
| `--info` | Informasi netral |
| `--module-*` | Penanda modul: titik, garis aktif navigasi. Profiler cyan `#0e7490`, SIDAK rose, KETIK biru, PDKT ungu, Telefun hijau, KLASIK hijau zaitun, TNA cokelat |
| `.idebku` | Pengecualian khusus layar latihan verifikasi KLASIK: menimpa token warna, huruf (Poppins), dan sudut agar mirip iDebKu, selalu tema terang. Jangan dipakai di layar lain |

- **Status** ditulis sebagai titik warna + kata ("Membaik", "Perlu perhatian", "Memburuk", "Belum diaudit"), bukan pil berlatar warna. Arti tidak boleh hanya lewat warna.
- **Warna modul** tidak dipakai untuk tombol utama atau latar besar.
- **Grafik** memakai `--chart-*`; satu seri utama berwarna, seri lain netral.

---

## 3. Tipografi

- **Font:** Outfit (`font-display`) untuk judul h1–h3, berat 700–800, jarak huruf −0,02em. Inter (`font-sans`) untuk isi, label, dan angka. JetBrains Mono hanya untuk kode atau ID teknis.
- **Ukuran dasar:** root `html` 14px, jadi kelas rem Tailwind lebih kecil dari namanya (`text-sm` = 12,25px, `size-10` = 35px). Untuk ukuran yang harus tepat, tulis px.
- **Tangga ukuran:** pakai token bernama, bukan `text-[13px]` atau kelas rem bawaan. Tidak ada teks yang dibaca di bawah 12px (lihat bagian 7).

| Token | px | Dipakai untuk |
| ----- | -- | ------------- |
| `text-h1` | 28 | Nama halaman (h1) |
| `text-h2` | 22 | Judul bagian (h2) |
| `text-h3` | 16 | Judul kartu (h3) |
| `text-body` | 14 | Isi dan sel tabel |
| `text-label` | 13 | Label formulir, nama di baris daftar |
| `text-caption` | 12 | Keterangan, label kolom, tanggal |

- Token hanya mengatur ukuran huruf. Tinggi baris, berat, dan jarak huruf tetap ditulis terpisah (`leading-tight`, `font-semibold`).
- Token didefinisikan di `apps/web/src/index.css` (`@theme`) dan didaftarkan di `apps/web/src/lib/utils.ts`. Selalu impor `cn` dari `@/lib/utils`, bukan dari paket `cn`, supaya `cn` tahu `text-label` adalah ukuran huruf dan tidak membuang warna teks.
- Kelas lama `.text-page-title`, `.text-section-title`, `.text-card-title` sudah dihapus (tahap 3 audit, Des 2026). Judul halaman memakai `PageHeader` / `pageTitleClass`.
- Lint `design/no-legacy-text-size` menolak `text-xs/sm/base/lg/2xl/3xl` di `apps/web/src`, dan `design/no-raw-palette-color` menolak warna palet mentah (`text-red-600`, `bg-slate-100`, dst.). Pengecualian lama tercatat di `ignores` pada `eslint.config.mjs` (slide KTP, warna identitas modul/tim/kategori, isian pekat di bawah teks putih); jangan menambah berkas ke daftar itu tanpa alasan yang sama.
- Ukuran di luar tangga (`text-[15px]`, `text-[11px]`, `text-[10px]`) masih ada di beberapa halaman dan dirapikan saat halaman itu disentuh.
- **Angka** di kolom memakai `tabular-nums` dan format Indonesia (`id-ID`: koma desimal, titik ribuan).
- **Label** ditulis huruf biasa (sentence case), tidak HURUF KAPITAL renggang.

---

## 4. Layout & Spacing

- **Container Width:** Maksimal `1400px` untuk _wrapper_ utama. `max-w-6xl`/`max-w-7xl` — jangan campur.
- **Padding/Margin:** Gunakan kelipatan `4px` atau `8px` (misal: `8px`, `16px`, `24px`, `32px`, `64px`).
- **Alignment:** Cenderung _Left-aligned_ (rata kiri) atau _Centered_ (rata tengah) untuk konten hero/fokus.
- **Flexbox** untuk 1D, **Grid** untuk 2D — jangan default Grid kalau `flex-wrap` lebih simple.
- **Responsive grids** tanpa breakpoints: `repeat(auto-fit, minmax(280px, 1fr))`.
- **Cards** jangan jadi default — pakai hanya kalau memang affordance terbaik. **Nested cards always wrong.**
- **Vary spacing untuk rhythm** — jangan semua seragam.
- **Z-index scale** semantic: dropdown → sticky → modal-backdrop → modal → toast → tooltip. Jangan `999`/`9999`.
- **Tab list:** Jaga trigger tetap selebar labelnya (`shrink-0`). Pada layar sempit, izinkan
  strip horizontal untuk di-scroll; pada layout lebar, tab boleh menjadi navigasi vertikal.
  Jangan mengecilkan label sampai bertumpuk atau terpotong.

### Spacing Scale

Pakai Tailwind spacing scale konsisten: `4` (16px), `6` (24px), `8` (32px) sebagai base unit.

| Element            | Gap/Padding        |
| ------------------ | ------------------ |
| Antar card         | `gap-6` (24px)     |
| Padding card       | `p-6` (24px)       |
| Antar section      | `space-y-8` (32px) |
| Form field spacing | `gap-4` (16px)     |
| Modal padding      | `p-6` (24px)       |

---

## 5. UI Components

### Kepala halaman

- Semua halaman kerja memakai `PageHeader` (`components/ui/page-header.tsx`): tanpa penanda modul di atas judul (nama modul sudah ada di breadcrumb dan sidebar), `h1` 22px di HP dan 28px mulai 640px (Outfit 800, −0,02em), paling banyak satu kalimat deskripsi `text-body` `--fg2` bila judul belum cukup, baris info `text-caption` hanya untuk hal yang belum terbaca di filter, aksi di kanan (di HP turun dan selebar layar, 44px). Paling banyak satu tombol utama.
- Halaman yang kepalanya punya susunan sendiri memakai `pageTitleClass` untuk `h1`. Halaman depan KETIK/PDKT/Telefun/KLASIK dan Kegiatan tetap memakai hero, kecuali halaman depan KETIK/PDKT/Telefun/KLASIK di bawah 1024px: di sana dipakai `LandingMobile` (`components/simulation/landing/LandingMobile.tsx`), yaitu ringkasan progres, tombol alat berlabel, daftar baris yang bisa diketuk, dan "Mulai simulasi" yang menempel di atas tab bawah. Contoh telaah dibuka sebagai lembar bawah.
- Halaman 404/403 memakai `SystemPage`: kode besar abu, `h1`, satu kalimat, tombol utama hitam.

### Kerangka HP (< 1024px)

- **Tab bawah** 64px + safe area: maksimal 4 tab modul per peran (`MOBILE_TAB_IDS` di `nav-config.ts`) lalu tombol **Menu**. Tab aktif = pil `bg-foreground/10` di belakang ikon, warna label lebih gelap, `aria-current="page"`. Tebal huruf sama untuk tab aktif dan tidak aktif (juga di strip tab SIDAK dan chip Menu), supaya lebar tab tidak berubah saat berpindah. Label huruf biasa kecuali nama modul.
- **Menu** layar penuh (dialog "Menu navigasi"): cari halaman, baris akun, kisi modul 2 kolom (nama + deskripsi), chip halaman SIDAK, Administrasi 2 kolom dengan lencana, tema Terang/Gelap, Keluar. Tidak ada drawer kedua atau ikon menu di kiri header; avatar di kanan header membuka Menu yang sama.
- **Sub-halaman modul** (SIDAK) tampil sebagai strip tab yang bisa digeser di bawah header, bukan hanya di menu. Tepi strip memudar bila masih ada tab di luar layar, dan geseran berhenti di awal tab.
- **Satu batas HP untuk semua halaman:** tata letak HP berlaku di bawah 1024px (`lg`), termasuk tabel yang berubah jadi baris ringkas (Ranking) dan Beranda. Jangan memakai `md` atau 560px sebagai batas HP.
- **Beranda staff:** seluruh baris Perlu perhatian adalah satu tautan dengan label aksi bergaris bawah. Skeleton menyediakan ruang untuk isi dan label aksi. Pintasan memakai satu label per tujuan, dan aksi dari kepala halaman tidak diulang. Ringkasan layanan menampilkan jumlah dan perubahan. Judul halaman memakai `pageTitleClass`.
- **Grafik tren Beranda, Dashboard SIDAK, dan Forecast:** satu gaya. Gunakan garis lurus tanpa isian, kotak solid untuk bulan terakhir yang selesai, kotak kosong untuk periode berjalan, dan garis putus-putus untuk proyeksi. Periode berjalan memakai warna netral, tidak dibandingkan dengan periode penuh (`isRunningPeriod`), dan hanya disebut jumlah temuannya. Pada ponsel, tampilkan rentang hanya di tombol filter.
- **Baris daftar di HP diketuk utuh:** bila satu baris membuka satu halaman, seluruh barisnya jadi area ketuk (tautan dengan lapisan `::after` menutupi baris), bukan hanya teks namanya.
- Meta viewport memakai `viewport-fit=cover`, supaya `env(safe-area-inset-*)` di tab bawah, Menu, dan lembar filter terisi di HP berponi.
- Isi ketiganya selalu dari `buildNavModel`; jangan membuat daftar menu lokal.

### Gagal, kosong, memuat (komponen)

- `StatePanel` (`components/ui/state-panel.tsx`): kartu bergaris tanpa latar warna, titik status + kalimat, deskripsi, paling banyak satu aksi. Kosong bergaris putus-putus. Judul galat menyebut apa yang gagal ("Data ranking belum bisa dimuat"), deskripsi berisi pesan dari server.
- `InlineAlert`: galat aksi di tingkat halaman, satu baris bergaris atas-bawah dengan titik merah, lalu Coba lagi / Tutup.
- Tombol di kedua komponen minimal 44px; tulis `min-h-[44px]`, bukan `min-h-11` (root 14px membuatnya 38,5px). Berlaku juga untuk `h-11`, `min-w-11`, dan `size-11` pada semua kontrol yang disentuh. `SelectTrigger` dan `TabsList` punya tinggi bawaan yang mengalahkan `h-[44px]`, jadi pakai `min-h-[44px]`. Lint `design/no-short-touch-target` menolak kelas `-11` itu.

### Foto orang

Satu komponen untuk foto orang di seluruh aplikasi: `PersonPhoto` (`apps/web/src/components/ui/person-photo.tsx`), di atas `Avatar`. Jangan menulis ukuran manual (`!size-[88px]`) di halaman.

| Ukuran | px | Dipakai di |
| ------ | -- | ---------- |
| `xs` | 24 | Teks sebaris |
| `sm` | 32 | Menu, pemilih akun, popover |
| `md` | 40 | Baris Forecast, tabel peserta, daftar di dialog Statistik, daftar agen SIDAK |
| `lg` | 56 | Kartu peserta (ringkas) |
| `xl` | 80 | Kartu peserta (nyaman) |
| `2xl` | 120 | Kepala profil peserta, KTP saya, profil agen SIDAK (layar sempit) |
| `3xl` | 160 | Profil agen SIDAK (desktop) |

- Selalu bulat, termasuk di SIDAK, supaya orang yang sama terlihat sama di semua modul.
- Posisi foto (`photo_frame`) yang diatur di Profiler dipakai di semua modul; API SIDAK ikut mengirimnya.
- Tanpa foto: dua huruf inisial dari dua kata pertama nama.
- Foto di daftar `lazy` (dimuat saat terlihat); foto kepala halaman langsung dimuat.
- Bila nama sudah tertulis di sebelah foto, `alt=""`.

### Tombol

- Varian: utama (`default`, warna terbalik), `outline`, `ghost`, `destructive`. Satu tombol utama per area.
- Merah (`destructive`) hanya untuk hapus, selalu lewat dialog konfirmasi, bukan `confirm()`.
- Target sentuh minimal 44 × 44 px di perangkat dengan pointer kasar (`any-pointer-coarse:`).
- Tombol ikon saja wajib punya `aria-label`. Saat menyimpan, tombol nonaktif dengan label proses ("Menyimpan…").

### Formulir

- Label di atas kolom (`font-medium`), bantuan di bawah kolom, galat di bawah kolom dengan kalimat yang bisa diperbaiki ("NIK OJK berisi 8 angka"), dihubungkan lewat `aria-describedby`.
- Teks isian 16px di layar sentuh agar iPhone tidak memperbesar halaman. `Input` dan `Textarea` sudah mengaturnya; isian mentah memakai `any-pointer-coarse:text-[16px]`.
- Formulir panjang tampil di halaman area kerja, bukan dialog.
- Dialog Pengaturan KETIK, PDKT, dan Telefun memakai rangka `SettingsDialog`, editor `SettingsItemEditor`, dan draft `useSettingsDraft`. Pengaturan KLASIK memakai rangka dan editor yang sama tanpa draft: tiap kasus atau paket langsung tersimpan untuk semua, jadi dialognya tidak punya tombol Simpan sendiri. Pengaturan baru masuk ke tab yang ada; nama tab tidak boleh terpotong di HP.
- Dropdown di dialog Pengaturan memakai `SettingsDropdown` (`ui/select`, tinggi 44px): panah berjarak dari tepi dan daftar menempel di kolomnya. Isi `container` dengan wadah dialog supaya daftar tidak tertutup lapisan ruang kerja.
- Teks pilihan `SelectItem` turun baris bila tidak muat, tidak dipotong. Untuk pilihan panjang (nama parameter), daftar dibuka di bawah kolom (`alignItemWithTrigger={false}`) dan boleh lebih lebar dari kolomnya, paling lebar 32rem.

### Muat, kosong, gagal

- **Memuat:** kerangka (skeleton) yang meniru bentuk isi aslinya, bukan pemutar saja.
- **Kosong:** satu kalimat kondisi sebenarnya ("Belum ada peserta di folder ini") dan paling banyak satu aksi.
- **Gagal:** pesan untuk manusia tanpa kode galat mentah, dan tombol `Coba lagi` yang memuat ulang bagian itu saja. Galat jaringan dari `rpcFetch`/`fetchApi` sudah ditulis ulang lewat `fetchOrNetworkError` ("Server tidak bisa dihubungi…"); teks merah di permukaan netral memakai `text-destructive-text`, bukan `text-destructive`.

### Radius dan bayangan

- Radius: 6px chip, 10px tombol dan kolom isian, 12px kartu, 16px dialog dan panel besar. Tidak lebih dari 16px; `rounded-3xl` tidak dipakai.
- Kartu cukup garis tepi. Bayangan hanya untuk elemen yang melayang: menu, popover, dialog, toast.

### Dialog atau halaman

- **Dialog:** konfirmasi, pilihan singkat, daftar kecil (mis. peserta di Statistik).
- **Halaman di area kerja:** semua yang diisi atau diedit (profil, tambah peserta, impor).
- Tidak memakai `alert()`, `confirm()`, atau `prompt()` bawaan browser.

### Entity Directory Cards (SIDAK)

Kartu per entitas diperbolehkan ketika setiap kartu adalah target navigasi yang utuh dan perbandingan antar-entitas memang menjadi pekerjaan utama user. Implementasinya wajib tetap operasional, bukan template statistik dekoratif:

- Satu kartu = satu entitas yang dapat dibuka; seluruh surface menjadi target klik dan memiliki focus state yang terlihat.
- Gunakan label domain yang eksplisit pada metrik (`Skor audit`, `Status audit`, `Periode`, `Perubahan`), bukan angka besar tanpa konteks.
- Jangan membuat nested mini-card, badge status berulang, gradient, atau shadow dekoratif di dalam kartu.
- Grid responsif harus menjaga keterbacaan: 1 kolom mobile, 2 kolom tablet, 3 kolom desktop; jangan memakai `auto-rows-fr` untuk memaksa ruang kosong.
- State tanpa data harus menyatakan kondisi sebenarnya (`Belum diaudit`), bukan angka, tren, atau placeholder yang mengarang data.
- Konten terakhir harus tetap dapat discroll melewati fixed bottom navigation dengan ruang aman yang memadai.

### Detail Agen (SIDAK)

- Navigasi `Ringkasan`, `Tren`, `Matriks` (hanya staf), `Temuan`, `Heatmap`, dan `Simulasi` harus tampak sebagai kontrol interaktif, bukan teks navigasi biasa: tampilkan state aktif yang jelas serta state hover dan focus yang terlihat. Panah kiri/kanan dan Home/End memindahkan fokus; Enter/Spasi memilih tab dan memperbarui alamat. Saat masuk kembali dengan keyboard, fokus mulai dari tab terpilih. Garis bawah tab terpilih tetap terlihat dalam forced colors.
- Pada tab Tren dan Simulasi, area gulir tabel dapat dicapai dengan Tab dan digulir dengan panah. Grafik Tren punya nama dan deskripsi total bulanan untuk pembaca layar; rincian parameter tersedia di tabel.
- Nama agen adalah `h1` (`text-h2`, `text-h1` mulai `lg`), diikuti satu paragraf dua baris: peran · tim, lalu batch · masa kerja. Judul bagian `h2` memakai `font-display` dan `text-h2`, judul kartu `h3` memakai `text-h3`. Di tab Temuan, `h2` hanya untuk pembaca layar (nama tab sudah menyebut isinya); bulan, tiket, dan temuan berturut-turut memakai `h3`, `h4`, dan `h5`. Waktu yang kosong di semua temuan satu tiket ditulis sekali di kepala tiket.
- Heatmap mengumumkan tanggal terpilih dan jumlahnya tanpa memindahkan fokus. Saat satuan berubah, tampilkan indikator muat dan tandai hasil lama sebagai belum diperbarui. Tombol `Coba lagi` di Quickview hanya memuat ulang peringkat dan forecast.
- Di dialog edit temuan, satu input berlabel per tanggal berada dalam kelompok `Tanggal temuan`. Base UI mengatur fokus dialog dan mengembalikannya ke pemicu ketika ditutup.
- Pertahankan lebar tiap tab sesuai labelnya. Strip tab bergulir horizontal dengan scrollbar native; fade melengkapi petunjuk di sisi yang masih bisa digulir. Saat tab dipilih atau dibuka lewat alamat, geser strip untuk menampilkan tab aktif tanpa menggulir halaman.
- Pada perangkat dengan pointer sentuh, target aksi profil, filter, tab, toggle satuan Heatmap, dan batang bulan minimal 44×44 CSS px. Jika batang bulan tidak muat, area grafik bisa difokuskan dan digulir dengan panah; garis target tetap sejajar dengan batang.
- Pilihan Tahun dan Layanan (tanpa label terlihat, dengan `aria-label`) berada di baris tab: di kanan strip tab pada desktop, di atas tab pada layar sempit. Baris itu menempel di atas saat halaman digulir di layar sempit. Rentang bulan ada di atas grafik tab Tren; bulan dan pencarian ada di atas daftar tab Temuan. Tab Simulasi tidak menampilkan pilihan itu.
- **Posisi agen** (`AgentPositionSummary`): dua peringkat, forecast, dan pelatihan yang diikuti, sebagai baris label–nilai bergaris tipis. Skor tidak diulang di sini karena sudah ada di blok bulan. Di desktop ia berada di sidebar profil di bawah tombol aksi. Di layar sempit skor, peringkat tim gabungan, dan forecast sudah ada di kotak tiga angka (`AgentStatStrip`), jadi awal Ringkasan hanya menambah peringkat tim leader dan pelatihan.
- Ringkasan berisi `Skor per bulan` (kalimat "n dari m bulan di bawah target", lalu grafik batang netral dengan bulan terpilih berwarna penuh dan angka berwarna status) lalu blok bulan terpilih. Gunakan divider dan jarak section untuk mengelompokkan konten; hindari badge dekoratif, ubin angka besar, atau kartu tambahan yang tidak menambah makna.
- Blok bulan terpilih (`AgentAuditDossier`, `h2` nama bulan) memuat bahan coaching: skor · status · perubahan dari bulan sebelumnya · jumlah sesi dan temuan, parameter yang paling sering muncul ("n dari m temuan"), tiket pengurang terbesar (membuka tab Temuan), dan akar masalah. Tombol `Salin bahan coaching` menyalin teks yang sama. Tanpa data backend baru.
- **Periode QA berjalan** (`isSidakRunningPeriod`) belum final, jadi tidak dinilai: tidak masuk "n dari m bulan di bawah target" (kalimatnya ditambah "Juni masih berjalan."), angkanya di grafik netral dengan titik `--warning` di samping nama bulan, dan statusnya `Berjalan, belum final` tanpa perbandingan dengan bulan sebelumnya, termasuk di bahan coaching. Di tab Tren, bulan itu titik terpisah dari garis, kolomnya bertanda "berjalan", dan tidak menentukan kolom Arah.
- Tab Temuan membuka bulan terbaru; bulan lain tertutup sampai diklik. Ikon ubah dan hapus abu-abu, dan ikon hapus memerah saat hover. Jumlah total per bulan di tab Tren hanya dibacakan untuk pembaca layar karena sudah terlihat di grafik. Riwayat Simulasi berupa daftar di bawah 640px (satu baris = satu tombol) dan tabel di atasnya. Batang durasi hanya tampil bila ada durasi yang terisi.
- Menghapus temuan di tab Temuan selalu lewat `ConfirmDialog`; berhasil dan gagal diberi tahu lewat toast. Di layar sempit, kartu "Tanggal dipilih" di tab Heatmap berada tepat di bawah kalender dan digeser ke layar bila belum terlihat.
- **Tab Matriks** (`AgentMatrixPosition`, hanya staf; tab tidak tampil untuk agen dan `?tab=matrix` dari agen jatuh ke Ringkasan): letaknya setelah Tren, memakai pemilih rentang bulan yang sama dengan Tren (`Rentang bulan matriks`), lalu `h2` "Posisi di matriks". Memakai `AgentQuadrantMatrix` dengan `focusAgentId` dan data `/sidak/ranking` (tahun dan layanan halaman, rentang bulan, folder = tim agen sekarang dari quickview `combinedTeam`, semua batch; semua tim bila tim tidak diketahui). Ranking baru diminta saat tab dibuka. Agen yang sudah pindah tim tidak ikut walau temuan lamanya masih di layanan itu. Kalimat di atasnya menyebut kuadran agen, jumlah agen pembanding, tim, layanan, dan rentang. Tanpa kontrol, ringkasan, dan daftar kuadran milik tab Matriks Ranking. Titik agen ini digambar paling atas, namanya selalu tampil, diberi cincin tipis berwarna kuadran, dan denyut `matrix-focus-pulse` 3 kali (sekitar 4,5 detik, lalu berhenti sesuai WCAG 2.2.2) yang mulai saat grafik 50% terlihat; tanpa denyut saat `prefers-reduced-motion: reduce`. Karena peringkat 1 berarti temuan terbanyak, sorotan ini netral, bukan perayaan. Nama agen lain hanya muncul saat kursor di atas titik atau titik difokus keyboard; ketuk titik (HP) membuka kartu rincian dengan `Buka detail agen`. Keadaan muat, gagal (`Coba lagi`), dan "belum punya audit di rentang ini" punya panelnya sendiri.
- Label status skor: `Memenuhi target` (95 ke atas), `Sedikit di bawah target` (85 sampai di bawah 95), `Perlu perhatian` (di bawah 85). Jangan memakai "Mendekati target": skor tiap agen mulai dari 100 di awal bulan lalu turun karena temuan, jadi skor di bawah 95 sudah melewati target ke bawah, bukan sedang mendekatinya.
- Status ditulis sebagai titik warna + kata (`SidakStatusText`), termasuk Kritikal/Non-kritikal dan sesi tanpa temuan di tab Temuan. Angka skor memakai koma desimal (`84,1%`).

### Input temuan, Laporan data, dan Jadwal shifting (SIDAK)

- **Input temuan**: tanggal sampel, waktu, dan yang belum diisi menjadi satu baris (`Belum diisi: tanggal sampel, durasi panggilan`). Bila sama di semua temuan, baris itu ditulis sekali di kepala tiket; bila berbeda, di tiap temuan. Yang kosong selalu disebut. `Ubah` dan `Hapus` berupa ikon 44px dengan `aria-label`. `Sesi tanpa temuan` hanya tampil selama sesi belum punya temuan. Cara skor dihitung ada di balik ⓘ.
- **Laporan data**: enam pilihan (layanan atau agen, parameter, periode, tahun, dari bulan, sampai bulan) dua kolom di HP dan satu baris di desktop. Mengubah bulan atau tahun sendiri mengembalikan `Periode` ke `Rentang kustom`. `Unduh Excel` berada di samping jumlah temuan.
- **Jadwal shifting, Kalender**: cari nama dan bagian layanan sebaris di HP. Keterangan rekap ada di balik ⓘ di samping waktu pembaruan; rentang tanggal tidak ditulis karena bulannya sudah terlihat.

### Grafik tren dan forecast (SIDAK)

- Garis putus-putus proyeksi total diberi pita "Kisaran perkiraan" dari `expectedError` (rata-rata galat mutlak backtest), bukan interval kepercayaan 95%. Pita ada di seri total, dan di seri parameter hanya bila pemanggil menyalakan `parameterRange` (halaman Forecast, satu seri tampil). Pita mulai selebar nol di titik aktual terakhir dan hilang bila `expectedError` null. Titik "berjalan" berupa titik kosong terpisah dari garis aktual, berwarna `--warning` (amber). Khusus halaman Forecast, grafik memakai garis netral dan menyorot lajur periode berjalan dengan label "Belum final". Bila proyeksi untuk bulan yang sama tersedia, garis vertikal menghubungkan kedua titik dan anotasi menyebut selisih temuan berjalan dikurangi proyeksi SES; angka itu belum merupakan hasil akhir. Di wadah sempit, keterangan berpindah ke bawah plot agar tidak menutupi data.
- Halaman Forecast dibuka dengan satu kalimat kesimpulan ("Temuan {layanan} diperkirakan … sekitar {kisaran} per bulan hingga {bulan}") dan strip angka kunci (bulan selesai terakhir, periode berjalan berwarna amber berlabel bulannya saja, perkiraan berlabel bulan terakhir horizon). Grafik menampilkan satu seri lewat pemilih "Tampilkan" (Total temuan atau satu parameter). Di bawah grafik ada satu baris "Kepercayaan proyeksi {tinggi/sedang/rendah}, dihitung dari {n} bulan data." dengan metode (SES, sebelumnya regresi linear sederhana) di balik ⓘ, lalu penjelasan proyeksi AI. Daftar per parameter dari AI tidak dirender karena mengulang panel "Parameter yang bergerak".
- Panel "Parameter yang bergerak" mengelompokkan parameter menurut `summary.direction` dari API (Naik, perlu perhatian / Turun / Hampir tetap), urut |perubahan|, dengan angka bertanda dan "rata-rata {baseline} → {proyeksi}". Bawaan ringkas: maks 3 baris per kelompok naik/turun, sisanya dan yang hampir tetap ada di balik tombol "Lihat semua {n} parameter". Klik baris memilih parameter itu di grafik dan menggulir ke grafik.
- "Prioritas agen" memakai tab (Memburuk bawaan, Membaik, Stabil/stagnan, Pantauan), tiap tab bertitik warna status dan jumlah agen; jumlah hanya ada di tab. Label tab netral (warna status hanya di titik), dan baris agen di dalam tab tidak mengulang lencana statusnya. Daftar tab bergulir di dalam wadahnya sendiri di layar sempit, bukan halaman.
- Baris agen di desktop (≥ lg) memakai satu template kolom bersama header: Agen │ Temuan (terakhir → prediksi) │ vs rata-rata lama │ Skor │ Data │ Tren temuan, sehingga angka antar agen sejajar. "vs rata-rata lama" adalah selisih temuan sekarang terhadap rata-rata bulan sebelum 3 bulan terakhir, ditulis "+0,8 temuan" dengan penjelasan di `title`, dan menentukan tab Memburuk/Membaik. Tren temuan adalah grafik kecil satu seri (garis aktual bertinta teks, segmen putus-putus ke prediksi) yang dibacakan lewat `aria-label`. Di bawah lg: nama + grafik kecil, tiga angka sebaris berlabel, lalu satu baris data.

### Ranking: tab Tabel (SIDAK)

- Kepala halaman tanpa baris cakupan dan tanpa kalimat "Urutan: …": filter dan panah di judul kolom sudah menunjukkannya.
- Urutan bawaan prioritas coaching (temuan terbanyak). Laptop memilih urutan lewat judul kolom (klik lagi untuk membalik); HP (< 1024px) lewat tombol `Urutkan` yang membuka lembar bawah (`RankingSortSheet`). Jangan menambah dropdown urutan di laptop.
- Nomor, `▲ Naik n`, `▼ Turun n`, `Tetap`, dan `Baru` mengikuti urutan yang dipilih (`positions` dari API). Hijau = membaik, merah = memburuk, jadi naik di urutan temuan terbanyak berwarna merah. Urutan nama tidak menampilkan perubahan posisi.
- Temuan kritikal tidak ditampilkan dan tidak menentukan urutan.
- Foto agen `md`. Di HP judul kolom berada di dalam kartu; nama tim hanya ditulis saat Semua tim dipilih, di baris sendiri.

### Ranking: tab Matriks (SIDAK)

- `/sidak/ranking` punya tab `Tabel` (bawaan) dan `Matriks` di bawah filter; keduanya memakai data dan filter yang sama.
- Ranking dan matriks hanya memuat agen (CCA, CCA Senior, CSO): peserta yang hari ini staf SIDAK (jabatan atau folder staf, mis. QA di Tim QA) tidak ikut walau punya temuan lama di layanan itu.
- Matriks: satu titik per agen. Mendatar skor QA (kiri rendah), tegak temuan (bawah sedikit). Kontrol: `Parameter` (Semua parameter atau satu parameter, kritikal diberi "(kritikal)"), `Hitung temuan` Jumlah / Per sesi audit, `Ukuran kotak` Sama besar (bawaan) / Skala asli, `Garis tengah` Target · rata-rata (target QA 95 dan rata-rata temuan agen) / Median, dan `Cari agen` yang meredupkan titik lain.
- `Sama besar`: tiap sisi garis tengah punya skala linear sendiri sehingga keempat kuadran sama luas; garis tengah selalu diberi angka di sumbu.
- Kuadran dan warnanya (titik + nama kuadran, isian kuadran hanya 6%): Skor rendah, banyak temuan `--destructive-text`, Kurangi Temuan `--info`, Tingkatkan Skor `--warning`, Pertahankan `--success`. Skor tepat di garis masuk kanan; temuan tepat di garis masuk bawah.
- Nama di samping titik hanya bila muat (kanan, kiri, atas, bawah); nama terpilih atau yang dicari dipaksa tampil. Semua nama selalu ada di daftar per kuadran di bawah grafik (1 kolom, 2 kolom mulai container `xl`). Titik adalah tombol (Enter/Spasi) dengan nama "Nama: skor 80,0, 20 temuan"; kartu rincian melayang di samping titik, dan di bawah grafik pada lebar < 520px.
- Kotak centang `Tampilkan semua nama` memaksa setiap nama tampil (boleh bertumpuk); kalimat temuan lalu berbunyi "Semua nama tampil di grafik."
- Unduhan: tombol `Unduh` di kepala halaman membuka menu Excel / PowerPoint / PDF. PowerPoint dan PDF membuka dialog "Isi file" dengan radio `Hanya matriks` (bawaan) dan `Matriks dan tabel ranking`, masing-masing menyebut jumlah slide. Slide 1 = matriks dengan pengaturan tab Matriks dan semua nama dipaksa tampil, daftar nama lengkap per kuadran di kanan; bila tidak muat, kanan hanya berisi jumlah dan nama pindah ke slide "Nama agen per kuadran" (4 kolom, mengalir). Tabel ranking 14 agen per slide.

### Dashboard SIDAK

- **Urutan:** Kesimpulan → indikator utama → Tren temuan (satu baris penuh) → Posisi agen → Parameter teratas dan Kapan temuan terjadi (sebaris di layar lebar: apa dan kapan).
- **Gaya sama dengan Beranda:** kartu `bg-surface`, judul kartu `font-display text-h3`, tautan bergaris bawah (`panelLinkClass`).
- **Periode berjalan tidak dinilai:** Kesimpulan, kartu indikator, dan Parameter teratas membandingkan dua periode terakhir yang sudah selesai. Server mengirim periode berjalan terpisah (`insights.runningPeriod`); Kesimpulan hanya menyebut jumlah temuannya sejauh ini.
- **Satu fakta sekali:** besar perubahan temuan hanya di kartu Total temuan, parameter yang naik hanya di Kesimpulan; periode pembanding satu baris per bagian ("Perubahan: Nov 26 dibanding Okt 26"), bukan "vs" di tiap angka; arti tiap indikator di balik ⓘ (`InfoTip`) di samping labelnya; jumlah temuan kritikal di keterangan Parameter teratas; perkiraan satu baris di kepala Tren temuan (`SidakForecastLine`).
- **Tren temuan** memakai pola grafik Forecast:
  - satu seri lewat pemilih "Tampilkan" di samping judul panel (`control` di `SidakDashboardPanel`) (Total temuan atau satu parameter), kembali ke total saat cakupan berubah;
  - proyeksi selalu tampil bila tersimpan;
  - anotasi periode berjalan ("Belum final", temuan berjalan, gap ke proyeksi SES).
  - tinggi grafik tetap 320px dan panelnya tidak berbagi baris, supaya tinggi grafik tidak ikut panjang daftar panel lain (dulu grafik tertarik setinggi Parameter teratas sehingga naik-turun terlihat berlebihan);
  - garis antarbulan lurus (`CURVE = "linear"` di `ParamTrendChart`, juga di Forecast dan tren agen), bukan kurva halus yang seolah punya nilai di antara bulan.
- **Posisi agen** adalah ringkasan tab Matriks Ranking:
  - garis, kuadran, dan warnanya sama dengan Ranking (target QA 95, rata-rata temuan, kotak sama besar, semua parameter);
  - data dari seluruh ranking cakupan aktif (`/sidak/ranking`), bukan `topAgents` dashboard yang dibatasi;
  - empat tombol kuadran (`aria-pressed`) berisi jumlah agen dan menyorot titik kuadran itu;
  - tiap titik adalah tombol (`role="button"`, nama agen, skor, temuan): hover atau fokus menampilkan kartu rincian yang sama dengan Ranking (`AgentQuadrantCardBody`), klik atau Enter menahan kartu supaya tautan "Buka detail agen" bisa dipakai, Esc atau klik di luar titik menutupnya; di plot sempit (< 480px) kartu tampil di bawah grafik, di plot lebar di samping titik (`.quadrant-card`);
  - panel "Peringkat agen" di sebelahnya memuat semua agen dengan urutan Ranking (kolom nomor, Agen dengan titik warna kuadrannya, Skor, Temuan; nama kuadran hanya untuk pembaca layar; "Kritikal" hanya pada agen yang punya), tiap baris menaut ke detail agen; di layar lebar daftarnya setinggi panel Posisi agen dan bergulir sendiri, saat bertumpuk maks. 420px.
- **Kapan temuan terjadi** punya tab Per hari / Per jam / Durasi panggilan menurut `SIDAK_TIME_SOURCE`:

  | Layanan | Tab |
  | --- | --- |
  | Call | Per hari, Durasi panggilan |
  | Chat, Pencatatan, SLIK | Per hari, Per jam |
  | Email, CSO, BKO | Per hari saja, dengan alasannya |
  | Semua layanan | ketiganya; baris jam per layanan memilih layanan itu |

  - Jam dan durasi memakai `SidakHeatmapTimeProfile` (`bare`, `view`) dengan filter tim dan bulan yang sama.
  - Panel tab yang tidak aktif tidak dimuat.

### Periode QA (SIDAK)

- Kalender tahunan, bukan daftar dengan form terpisah: satu bagian per tahun (terbaru dulu, tahun berjalan selalu ada) dengan `h2` tahun dan ringkasan "{n} dari 12 bulan dibuat · {total} temuan"; 12 kotak bulan Januari–Desember mengisi lebar konten, kolom lewat container query (2/3/4/6), bukan `max-w-3xl`.
- Bulan kosong = satu tombol bergaris putus "Tambah {bulan tahun}" (klik langsung membuat periode, tanpa form). Bulan berisi = kartu dengan jumlah temuan (angka mono) dan bar relatif terhadap bulan terbanyak di tahun itu (`aria-hidden`). Tombol hapus hanya muncul bila boleh dihapus; alasan terkunci ditulis sekali di catatan bawah. Periode QA berjalan (`getSidakOpenPeriod`) ditandai "Berjalan" dengan titik `module-sidak`.
- Tahun lain dibuka lewat Select "Buka tahun" di kepala halaman (rentang: tahun terlama di data − 1 s.d. tahun depan).

### Daftar agen (SIDAK)

- Satu baris per agen (`AgentList`), bukan kartu: Agen, Tim, Batch, Skor, Status, Perubahan, dengan satu kepala kolom. Seluruh baris adalah tautan ke detail agen.
- Di bawah 1024px baris menjadi ringkas: foto, nama, "Tim, Batch", lalu skor dan status di kanan; perubahan skor hanya tampil di desktop.
- Status = titik + kata berwarna; angka skor netral. Agen tanpa audit di periode acuan memakai titik kosong, "Belum ada audit {bulan}", dan "Terakhir {bulan} {skor}%" bila ada.

### Parameter QA (SIDAK)

- Riwayat versi = satu garis waktu di atas detail (`nav` "Riwayat versi"), urut periode efektif kiri ke kanan, sama di desktop dan HP (bergulir ke samping, bukan Select). Titik: draft bergaris putus amber, berlaku terisi hijau, digantikan netral; versi terpilih ditandai `aria-current` dan garis bawah.
- Kepala versi: "Efektif mulai … · dibuat … · disalin dari v{n}" + satu kalimat status. Draft yang punya versi berlaku pembanding mendapat satu baris "Dibanding v{n} yang berlaku: …" dari `diffRuleVersions`, pembanding sama dengan dialog Publish.
- Bobot kategori = satu bilah Non-kritikal | Kritikal (label di atas bilah supaya tidak terpotong di 0% atau 100%), slider native transparan di atasnya, plus kotak angka. Simpan sekali per commit.
- Tabel parameter: Parameter · Bobot · Porsi skor · N/A · Ambang. Porsi skor dihitung seperti `scoreSession` (bobot dibagi jumlah bobot kategori, dikali porsi kategori; mode flat dan tanpa kategori atas semua parameter). Baris jumlah per kategori memberi peringatan bila bukan 100%. Di draft, bobot bisa diketik langsung dan baris diberi tanda "Baru di versi ini", "Bobot a% → b%", atau "Dihapus dari v{n}" (dicoret, tanpa aksi). Istilah sistem (urutan, tautan parameter lama) tidak tampil di baris.
- Di bawah ±588px lebar tabel (container `2xl`), tiap parameter dua baris: nama + tanda (+ aksi) di atas, bobot + porsi skor di bawah; N/A dan ambang pindah ke keterangan di bawah nama.

### KTP / Profiler: pindah tim dan cari nama

- Saat folder terbuka, navigasi ada di strip di atas konten, bukan panel kiri: kotak "Cari nama peserta di semua folder", lalu baris tombol tim (`nav` "Pilih tim", `aria-current`, jumlah peserta; menggeser horizontal di layar sempit dan tim aktif dibawa ke pandangan) dan chip folder tim aktif (`aria-current`; keduanya hanya mengubah `?batch=`). Ini navigasi URL, jadi bukan pola ARIA tablist.
- Mengganti tim membuka folder pertamanya (tim tanpa subfolder dibuka sebagai folder), jadi tidak ada keadaan "tim terpilih tanpa folder".
- Kotak cari global memakai `Combobox` (`@base-ui`) dengan hasil dari backend, bukan filter klien; kotak cari di tab Peserta tetap memfilter folder aktif dan diberi nama "Filter folder ini" agar tidak tertukar dengan pencarian global. Pengelolaan folder dan tahun ada di laci "Kelola folder" (penulis saja). Pilihan Status kepegawaian ("Status") di samping kotak cari global mulai 640px.
- Kepala folder hanya nama folder dan aksi; tim dan jumlah peserta sudah ada di navigasi di atasnya. Kartu peserta: foto, nama, jabatan, NIK OJK (mulai 640px), tanpa nomor urut dan tanpa nama tim.

### KTP / Profiler: beranda tahun (Varian B)

- Kepala: deret tahun (`nav` "Tahun data", tombol 44px, tahun aktif `aria-current`, "+" Tambah tahun untuk penulis), judul "Peserta {tahun}", "{n} peserta · {n} tim · {n} folder", dan "Tim baru" (penulis).
- Satu kotak cari "Cari nama, tim, atau layanan" (kotak cari atas dan strip tim hanya tampil saat folder terbuka). Nama tim/folder disaring di browser ("layanan" = nama tim); mulai 2 huruf nama peserta dicari di backend dan tampil di bagian "Peserta cocok (n)" bila ada hasil. Selama ada kata kunci, ulang tahun disembunyikan.
- Ulang tahun terdekat: strip 5 sel (5 terdekat dari seluruh data), tiap sel "{Hari ini|Besok|N hari lagi} · {tanggal bulan}", nama, "Genap {umur} tahun", "Tim › Folder"; membuka peserta. "Hari ini" hanya diberi warna modul, tanpa titik.
- Daftar tim: satu baris per tim (Tim | chip folder dengan jumlah | peserta + batang relatif ke tim terbesar | menu aksi), keterangan batang di bawah tabel. Tim tanpa subfolder adalah tautan nama tim dengan "Tanpa subfolder". Container query di bawah 760px menurunkan chip ke bawah nama tim.
- Tanpa animasi masuk (halaman dibuka berkali-kali sehari); tekan `scale 0.97`, hover hanya di perangkat ber-hover.

### KTP / Profiler: profil peserta

- Lokasi di atas (`nav` "Lokasi": tahun › tim › folder › nama), bukan tautan "Kembali". Tim berupa teks karena tim bersubfolder tidak punya satu halaman sendiri.
- Kepala: nama, "Jabatan · Tim · NIK OJK", baris masa dinas/usia; aksi sebelumnya/berikutnya, Slide, Pindah folder, "Edit profil". Data dalam satu kartu berbagian (grid 1/2/3 kolom, kosong "—"), Akun aplikasi / Kualitas (SIDAK) / Catatan di `aside` "Ringkasan".
- Data sensitif tetap terbuka di profil (keputusan Fajar 2026-12-09); jangan menambah penyamaran tanpa keputusan baru.
- Edit peserta: semua bagian di satu halaman (Profil & foto, Kontak & karier, Pribadi & latar belakang, Data sensitif, Catatan) dengan `nav` "Bagian formulir" (tautan anker, disembunyikan di bawah `lg`), bukan tab. Bilah simpan menempel di bawah formulir dan menghitung perubahan ("n perubahan belum disimpan", `role="status"`). Folder tampil "Tim › Folder" dengan "Pindah folder" (nonaktif selama ada perubahan belum disimpan). NIK OJK ganda di tahun yang sama hanya diperingatkan (folder leader dan tim bisa memuat orang yang sama); gagal cek ditulis sebagai gagal. Hapus ada di kotak terpisah dan memakai dialog konfirmasi (bukan `confirm()`), dengan galat di dalam dialog.
- Tambah peserta satu halaman (`?view=tambah`): lokasi "… › folder › Tambah peserta", judul "Tambah peserta ke {folder}", lalu `radiogroup` "Cara menambah" (Isi manual, Impor dari Excel, Pilih dari folder lain). "Pilih dari folder lain" (`&cara=salin`) tampil di halaman, bukan dialog: cari nama/NIK OJK/folder, saring tahun (default tahun folder tujuan, "Semua tahun" untuk tahun lalu), hitungan di `role="status"`, peserta yang sudah ada di folder tujuan (NIK OJK sama, atau nama sama bila NIK kosong) tampil nonaktif "Sudah ada di {folder}", dan tombol "Salin N peserta ke {folder}". Salin dan Impor butuh folder tujuan; tanpa folder hanya Isi manual.
- Impor (`?view=impor`): lokasi "… › folder › Tambah peserta › Impor dari Excel", judul "Impor peserta ke {folder}". Langkah Periksa: "File: … · N baris terbaca", tiga angka (`list` "Ringkasan pemeriksaan": siap diimpor, perlu diperbaiki di Excel, sudah ada di folder (dilewati)), saringan `group` "Saring baris" (Semua/Bermasalah, mulai di Semua), alasan per baris, dan "Impor N peserta". Duplikat dikenali dari NIK OJK bila kedua pihak punya, selain itu dari nama, baik terhadap folder maupun baris sebelumnya di file; tanggal harus TTTT-BB-HH dan ada di kalender. Tidak ada yang tersimpan sebelum "Impor N peserta".
- Statistik: "Dihitung dari N peserta di folder ini", kartu Jabatan, Jenis kelamin, Pendidikan, Masa kerja di 157 (< 1 tahun, 1–3 tahun, > 3 tahun, Belum diisi), Tim; tiap kartu `section` berjudul h2 dan tiap baris tombol yang membuka daftar pesertanya. Kartu "Kelengkapan data" (keputusan Fajar 2026-12-09): jumlah yang belum punya foto, NIK OJK, tanggal bergabung (tombol ke daftarnya) dan "Akun tertaut: x dari N".
- Slide: kolom "Pilih peserta" di kiri (cari nama di folder ini, peserta aktif `aria-current`), pratinjau di kanan dengan "Slide X dari N", Slide sebelumnya/berikutnya, orientasi Landscape/Portrait, "Layar penuh" (bagian pratinjau masuk fullscreen dan slide diperbesar memenuhi layar), "Simpan gambar", dan "Simpan PDF" (utama). Data sensitif tetap tampil di slide (keputusan Fajar 2026-12-09).
- Ekspor: kolom kiri "Siapa yang diekspor" (Folder ini · N peserta, Seluruh {tim} · N peserta, K folder bila folder punya tim bersubfolder, Peserta terpilih dari Pilih banyak di tab Peserta; pilihan disimpan di workspace per folder) dan "Kolom yang ikut" untuk Excel/CSV (Identitas & pekerjaan selalu ikut; Data pribadi & latar belakang, Kontak darurat, Data sensitif tercentang default sesuai keputusan Fajar 2026-12-09); kanan "Format file" dengan orientasi slide dan tombol "Unduh .xlsx/.csv/.pptx/.pdf"; nama file `KTP_{tahun}_{Tim}_{Folder}` (seluruh tim `KTP_{tahun}_{Tim}`, terpilih diberi akhiran `_terpilih`); ekspor seluruh tim menambah kolom Folder.
- KTP saya (`/profiler/saya`): kepala dengan foto bulat 120px (`2xl`), "KTP saya · {folder}" bertitik warna tim, nama, dan "Jabatan · Tim · bergabung {bulan tahun}"; bilah "Data ini hanya bisa dilihat. Jika ada yang salah, hubungi admin atau trainer Anda." dengan tab "Tampilan" (Profil / Slide saya); profil memakai kartu yang sama dengan profil peserta dan data sensitif tetap terbuka (mockup menyamarkannya; tidak diikuti sesuai keputusan); "Slide saya" memakai `SlideStage` yang sama dengan tab Slide.
- Hapus folder: folder (atau tim yang subfoldernya) masih berisi peserta membuka dialog "Folder belum bisa dihapus" tanpa tombol hapus, dengan jumlah peserta aktif dan alasannya (peserta yang punya temuan QA tidak bisa dihapus). Folder kosong memakai konfirmasi "Hapus folder?"; penolakan backend tampil di dialog (`role="alert"`), bukan `alert()`.

### Heatmap (SIDAK)

- Satu kalimat terlihat menyatakan dasar tanggal dan bahwa angka adalah volume temuan, bukan tingkat kesalahan; penjelasan lanjutan ada di tombol ⓘ (`InfoTip`, popover yang bisa dibuka sentuh dan keyboard). Jangan mengulang peringatan itu di setiap bagian.
- Ringkasan angka berupa satu strip tanpa kartu (`SidakHeatmapStats`): total, hari dengan temuan, puncak (tombol yang memilih tanggalnya), rata-rata per hari aktif, dan tanpa tanggal. Tidak ada narasi atau kartu insight yang mengulang angka yang sudah terbaca di kalender dan bar.
- Bar hari horizontal Senin–Minggu; hari puncak ditebalkan dan bertanda `data-peak`, bukan hanya warna.
- Per jam: satu layanan berjam = matriks hari×jam + bar horizontal per kategori (Pagi/Siang/Sore/Luar jam, rentang, jumlah, porsi); semua layanan = satu bar bertumpuk per layanan (tidak digabung, karena arti jam berbeda) dengan angka tiap kategori tertulis di bawahnya. Durasi hanya untuk Call (layanan lain tanpa durasi; Call tanpa jam): selalu terbuka sebagai empat bar kategori, juga di semua layanan, dengan "< 1 menit perlu dicek" dan "Belum diisi". Segmen bar bertumpuk memakai warna netral bertingkat dengan garis tepi tipis, bukan skala merah kalender. "Belum diisi" selalu terlihat; di baris per layanan hanya ditulis bila lebih dari 0.
- Bagan bar ditulis sebagai daftar (`role="list"`) dengan angka terlihat; bar visual `aria-hidden`, tanpa atribut `title`. Bagian di dalam halaman (Per hari, Profil waktu temuan) adalah grup berlabel, bukan landmark region; filter tetap region seperti Ranking dan Laporan data. Tabel memberi nama lewat `<caption>`. Tombol ⓘ adalah toggletip: buka saat diklik, juga saat hover/fokus.

### Tabel (Data-heavy)

- **Fixed header** — kolom header sticky.
- **Striped rows** — `even:bg-muted/50` buat readability.
- **Sortable columns** — indikator sort arrow.
- **Pagination** — 10–25 rows/page, dengan page size selector.
- **Loading state** — skeleton rows (bukan spinner doang).
- **Empty state** — pesan jelas + CTA action.

### Monitoring: tab Model

- Dua tabel (`Model AI per tugas`, `Tingkat berpikir AI per tugas`) tanpa kolom Sumber: asal nilai ditulis di bawahnya, "Bawaan sistem" atau "Diubah <tanggal> · bawaan <nilai>". Di bawah 640px tiap baris bertumpuk sehingga tombol 44px terlihat tanpa geser samping.
- Tingkat yang didukung tiap model dan riwayat tingkat berpikir dilipat (`details`). Riwayat menulis nama tugas, bukan kodenya.

### TNA dan EFEK

- Kerangka halaman `Surface` (`routes/tna/shared.tsx`): judul, satu kalimat deskripsi, meta abu-abu, aksi di kanan. Halaman detail punya satu tautan kembali di atas judul bernama halaman induknya (`back`, mis. "‹ Prioritas agen", kotak 44px) yang membawa filter; jejak lengkap sudah ada di kepala aplikasi.
- Cara membaca angka, cara hitung, dan proper input di EFEK ada di balik ⓘ (`InfoTip` dengan `touchTipClass`: 44px di HP). Rata-rata agen ditulis sekali, di bawah namanya.
- Ringkasan ditulis sebagai kalimat dengan angka tebal tabular, bukan kartu angka besar.
- Status: `StatusDot` (titik 8px + teks). Nada `good`, `warn`, `bad`, `neutral`, `hollow` (menunggu). Tanpa chip warna dan tanpa garis tepi samping.
- Tabel: `DataTable` dengan `<caption>` tersembunyi; di bawah 1024px baris ditumpuk memakai `data-label` (di Prioritas agen seluruh baris itu membuka detail agen). Angka rata kanan (`.num`).
- Formulir: `Field` membungkus input dengan bantuan di dalam label; `StickyBar` di bawah menyebut jumlah perubahan yang belum disimpan; pilihan pendek pakai `ChoiceGroup` bersegmen.
- Prioritas agen (`/tna`): lima tombol kategori berisi `StatusDot` dan jumlah sekaligus menjadi filter. Skor di bawah target ditebalkan dengan `--destructive-text` dan tidak pernah dibulatkan naik menjadi 95,0. Di detail agen, Proper Input selalu di baris terpisah paling bawah; mengetuk parameter atau pola menyaring tiket.
- Tindakan yang mengubah banyak hal (nonaktifkan program, hapus sesi) dikonfirmasi lewat dialog yang menyebut dampaknya.

### PDKT — rincian skor Telaah

- Tampilkan label "Perlu perbaikan" untuk aspek <75; alasan dan saran tidak dibatasi ambang skor.
- Pisahkan "Alasan penilaian" beserta kutipan "Di balasan Anda" dari "Saran latihan". Alasan hanya memakai `edu.dimensionExplanations` yang diterima backend; angka skor tidak menjadi diagnosis tersendiri.
- Bila alasan dengan kutipan belum tersedia, nyatakan kondisi itu. Arahkan ke telaah ulang hanya bila pembaca punya tombolnya untuk telaah itu. Histori lama tetap dapat dibaca tanpa membuat bukti pengganti.

## 6. Motion & Animation

- **CSS Transitions:** Gunakan transisi cepat dan halus, sekitar `0.15s`, dan sebut properti yang berubah (mis. `transition: color 0.15s, background-color 0.15s;`). Hindari `transition: all`, karena ikut menganimasikan properti tata letak yang tidak dimaksud.
- **Lembar dan panel dari tepi layar** (Menu HP, lembar filter): `transform` sekitar `0.32s` dengan token `--ease-sheet` (`cubic-bezier(0.32, 0.72, 0, 1)`, utility `ease-sheet`).
- **Umpan balik tekan (HP):** kontrol sentuh mengecil ke `scale(0.97)` saat `:active` dan memakai `-webkit-tap-highlight-color: transparent`; dimatikan saat `prefers-reduced-motion: reduce`.
- **Beranda, Ranking, dan Dashboard SIDAK tanpa Framer Motion:** halaman yang dibuka pertama kali (Beranda) dan Ranking memakai CSS saja (`index.css`, keyframes `motion-rise`, `motion-fade`) plus `CountUp` (`components/motion/CountUp.tsx`, diimpor langsung dari file itu), supaya tidak memuat library animasi. Baris muncul berurutan lewat `style="--i: <urutan>"` dengan jeda dibatasi (`min(var(--i), 8)`), fill `backwards` saja. Angka hitungan naik dalam `0.6s` (easeOutQuart). Penanda tab yang bergeser memakai `TabsIndicator` (opt-in, `0.28s` `--ease-sheet`). Ranking urut dari temuan terbanyak, jadi tidak ada efek yang terkesan merayakan peringkat. Dashboard SIDAK memakai pola yang sama:
  - tab "Kapan temuan terjadi": penanda bergeser dan isi memudar;
  - titik kuadran (`matrix-dot`) dan baris agen (`dashboard-agent-row`) muncul berurutan;
  - tombol kuadran (`quadrant-pick`) mengecil ke `scale(0.97)` saat ditekan.
- **Transisi antar halaman (shell):** isi halaman baru memudar masuk (`0.18s`, naik 6px, `cubic-bezier(0.22, 1, 0.36, 1)`) lewat `PageEnter` di `components/layout/PageTransition.tsx`, memakai `Element.animate` pada elemen teratas halaman di `#konten-halaman`, dan baru jalan setelah isi baru benar-benar tampil (bukan saat `useLocation` berganti di awal navigasi). Jangan memberi `key` pada `<Outlet />` atau pembungkus tambahan untuk animasi: halaman akan di-mount ulang atau tata letak `h-full`/`sticky` rusak. Pergantian query saja tidak dianimasikan. Garis tipis `.page-load-bar` (selama halaman baru dimuat) dan kerangka `PageSkeleton` (lewat `defaultPendingComponent: RoutePending` di router, `role="status"`) baru tampil setelah `0.15s`. Tab bawah HP memakai satu pil `.mobile-tab-indicator` yang bergeser (`0.28s` `--ease-sheet`); ikon tab tidak punya latar sendiri. Menu samping desktop memakai satu kotak `.sidebar-active-indicator` (`SidebarActiveIndicator`) yang bergeser ke item aktif dengan durasi dan easing yang sama. Dengan reduced motion: tanpa animasi masuk, pil pindah tanpa transisi, garis dan kerangka tampil diam.
- **Tanda simpan berhasil:** pesan berhasil (`StatePanel` type `success`) memakai centang hijau di lingkaran (`data-slot="success-check"`) sebagai ganti titik status; teks di bawahnya menjorok `pl-6`. Panel masuk `0.2s` (memudar, turun 4px), lingkaran membesar dari 0.6, garis centang tergambar `0.3s`. Pemanggil yang menutup pesan lewat timer memberi `leaving` (`data-leaving`) dulu, panel memudar keluar `0.2s`, lalu baru dilepas (lihat `setSuccessMsg` di `routes/sidak/input.tsx`). Blok tiket di Input temuan yang baru disimpan atau diubah diberi `data-just-saved="a|b"`: sorot hijau `color-mix(--success 10%)` dengan garis dalam yang memudar `1.8s`. Dengan reduced motion: centang utuh, panel dan blok tanpa animasi, pesan dilepas langsung.
- **Dashboard dan Heatmap SIDAK:** angka KPI (`KpiCard`), total tab Per hari di "Kapan temuan terjadi", serta "Total temuan" dan "Hari dengan temuan" di Heatmap menghitung naik lewat `useCountUp` (dari nilai lama saat filter berganti). Batang per hari di Dashboard: tinggi di `.sidak-weekday-col` (transisi `0.4s`), isinya `.sidak-weekday-fill` tumbuh dari bawah `0.5s` berurutan 40 ms, jadi angka di atas batang tidak ikut ditarik. Batang horizontal (`.sidak-bar-list` > `.sidak-bar-fill`: Parameter teratas, Per hari) tumbuh dari kiri `0.6s` setelah daftar terlihat (`useSeenOnce`, `data-shown`), lebar bertransisi `0.4s`. Kotak kalender muncul `0.2s` dengan jeda 6 ms per kolom minggu (`--col`), cincin tanggal terpilih muncul `0.15s`, keterangan tanggal memudar masuk `0.18s` (`key` tanggal supaya diputar ulang tiap pilihan). Dengan reduced motion: tanpa gerak, angka langsung di nilai akhir.
- **Monitoring, Kegiatan dan Riwayat latihan:** garis bawah tab Monitoring bergeser ke tab terpilih (`TabsIndicator` `bg-primary`, trigger `after:hidden`). Ringkasan Biaya AI (`UsageSummary`) dan Pemakaian akun menghitung naik lewat `CountUp`; rupiah nol tetap `-` tanpa menghitung. Baris tabel dan daftar HP (Riwayat sesi, Biaya per pengguna, Pemakaian per akun, riwayat KETIK, PDKT, Telefun, dan Admin & Trainer) memakai `.motion-row` + `rowMotion(index)` (`components/motion/rowMotion.ts`): `motion-rise` 0.3s, 40 ms per baris, maks. 8 baris. Kartu Kegiatan muncul berurutan 50 ms lintas program dan dipasang ulang saat tahun atau program berganti; fotonya memudar masuk 0.3s setelah dimuat (`data-loaded`, juga saat gagal dimuat). Pilihan cakupan Riwayat latihan memakai satu `.scope-pill` yang diukur dari link terpilih dan bergeser 0.28s `--ease-sheet`; geraknya baru menyala setelah ukuran pertama (`data-ready`). Semua mati dengan `prefers-reduced-motion: reduce`.
- **Framer Motion (React):**
  - Untuk elemen yang muncul (_Entrance animation_), gunakan efek _staggered fade-up_ (muncul perlahan dari bawah).
  - Parameter standar: `initial={{ opacity: 0, y: 15 }}`, `animate={{ opacity: 1, y: 0 }}`, `transition={{ duration: 0.4, ease: "easeOut" }}`.
  - Hindari animasi yang melompat-lompat, berputar, atau memakan waktu lebih dari `0.6s`.
- **Motion harus intentional** — jangan asal animasi; jangan animate CSS layout properties kalau tidak perlu.
- **Ease out** pakai exponential curves (`ease-out` quart/quint/expo). **No bounce, no elastic.**
- **Reduced motion WAJIB** — setiap animasi butuh `@media (prefers-reduced-motion: reduce)`.
- **Stagger items** dalam satu list itu legitimate — yang jadi tell adalah uniform reflex (setiap section masuk dengan animasi identik).
- **Reveal animations** harus enhance yang sudah visible — jangan gate content visibility di belakang class-triggered transition.
- **Ilustrasi berulang di halaman modul** boleh berputar lebih dari 5 detik hanya bila bersifat dekoratif (`aria-hidden`, penjelasan di `figcaption` `sr-only`), punya tombol jeda/putar yang terlihat (WCAG 2.2.2), dan saat dijeda atau `prefers-reduced-motion: reduce` menampilkan keadaan akhir yang utuh, bukan bingkai setengah jadi.

---

## 7. Contrast & Readability Rules

Untuk memastikan antarmuka mudah dibaca oleh semua pengguna (aksesibilitas tinggi):

- **Contrast Ratio:** Teks utama (`var(--fg)`) harus memiliki kontras minimal 7:1 terhadap latar belakang. Teks sekunder/deskripsi (`var(--fg2)`) harus memiliki kontras minimal 4.5:1.
- **Muted Text:** Gunakan `var(--fg3)` hanya untuk informasi non-kritis/meta-info. Jangan gunakan `opacity` di bawah `0.8` pada teks yang bertumpuk dengan latar belakang terang.
- **Font Size Minimum:** Teks yang dibaca minimal `12px`. `text-xs` sudah 12px lewat token `--text-xs` (root 14px membuat `text-xs` bawaan hanya 10,5px); jangan pakai ukuran manual di bawahnya (`text-[11px]`, `text-[0.8rem]`, `fontSize: 11`). Label formulir memakai berat sedang (`font-medium`). E2E menegakkannya lewat `MIN_TEXT_PX` di `apps/web/e2e/helpers/typographyFloor.ts`. Pengecualian: mockup dekoratif `*MotionFrame` dan kanvas ekspor Profiler (slide/PPTX).

---

## 8. Anti-Patterns (Absolute Bans)

❌ Side-stripe borders (`border-left` >1px sebagai accent di cards)
❌ Gradient text (`background-clip: text`)
❌ Glassmorphism as default
❌ Hero-metric template (big number + small label + gradient accent)
❌ Identical card grids (icon + heading + text, repeated)
❌ Tiny uppercase tracked eyebrow ("ABOUT" "PROCESS" "PRICING") di atas setiap section
❌ Numbered section markers as default scaffolding (01/02/03)
❌ Text overflow container — test heading copy di setiap breakpoint
❌ `border: 1px solid X` + `box-shadow` dengan blur ≥16px pada elemen yang sama
❌ `border-radius: 32px+` pada cards/sections/inputs
❌ Hand-drawn / sketchy SVG illustrations
❌ `repeating-linear-gradient` stripe backgrounds

---

## Kesimpulan

Jika Anda ragu dalam mendesain, pilih jalur yang paling sederhana dan paling bersih. Hapus garis, latar belakang, atau dekorasi yang tidak penting. Biarkan tipografi, jarak (_whitespace_), dan kontras mengambil alih hierarki visual.

---
