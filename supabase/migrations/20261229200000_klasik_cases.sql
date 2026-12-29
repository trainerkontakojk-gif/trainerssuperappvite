BEGIN;

-- KLASIK practice cases (plans/markdown/klasik-pengaturan.md): one list shared
-- by everyone who manages them, and the packages they practise with. Backend-only:
-- the API checks the capability, then reads and writes with the service role.
-- Fictional data only; the API rejects a NIK or NPWP that could be real.
CREATE TABLE public.klasik_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The running number in the registration number.
  number integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 80),
  channel text NOT NULL CHECK (channel IN ('OL', 'WI')),
  debtor_type text NOT NULL CHECK (debtor_type IN ('PS', 'MD', 'BU')),
  data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
  irregularities text[] NOT NULL DEFAULT '{}',
  -- Slot to file name in the klasik-documents bucket.
  documents jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(documents) = 'object'),
  explanation text CHECK (length(explanation) <= 1000),
  is_active boolean NOT NULL DEFAULT true,
  -- Goes up on every content change; a save with an older one is refused.
  version integer NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX klasik_cases_updated_by_idx ON public.klasik_cases (updated_by);

CREATE TABLE public.klasik_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 80),
  -- In queue order. A deleted case is skipped when the package is read.
  case_ids uuid[] NOT NULL CHECK (cardinality(case_ids) BETWEEN 1 AND 50),
  version integer NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX klasik_packages_updated_by_idx ON public.klasik_packages (updated_by);

ALTER TABLE public.klasik_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.klasik_packages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klasik_cases, public.klasik_packages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.klasik_cases, public.klasik_packages TO service_role;

-- Files a trainer uploads for a case. Private, and without a storage.objects
-- policy: only the service role reads and writes, a client gets a signed URL.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'klasik-documents',
  'klasik-documents',
  false,
  5242880,
  ARRAY['image/jpeg', 'application/pdf']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Starter cases: fictional people, region code 99 does not exist.
INSERT INTO public.klasik_cases
  (id, title, channel, debtor_type, data, irregularities, explanation) VALUES
  ('5a1c0000-0000-4000-8000-000000000001', 'Data lengkap, alamat ditulis lengkap', 'OL', 'PS', '{"name": "Sari Wulandari", "nik": "9901014208880002", "gender": "PEREMPUAN", "birthPlace": "Yogyakarta", "birthDate": "1988-08-02", "motherName": "Lestari", "purpose": "Dokumentasi Pribadi", "street": "Jl. Melati No. 8", "rtRw": "003/001", "village": "Baciro", "district": "Gondokusuman", "province": "DI Yogyakarta", "regency": "Kota Yogyakarta", "phone": "080000000000", "email": "sari@example.com", "requestedFingers": 4, "addressStyle": "lengkap"}',
    '{}', NULL),
  ('5a1c0000-0000-4000-8000-000000000002', 'Foto KTP buram', 'OL', 'PS', '{"name": "Bagas Nugroho", "nik": "9901011703930003", "gender": "LAKI-LAKI", "birthPlace": "Sleman", "birthDate": "1993-03-17", "motherName": "Sulastri", "purpose": "Pengecekan Pengkinian/Update Data Kredit/Pembiayaan", "street": "Jl. Kenanga No. 21", "rtRw": "002/004", "village": "Caturtunggal", "district": "Depok", "province": "DI Yogyakarta", "regency": "Kab. Sleman", "phone": "080000000000", "email": "bagas@example.com", "requestedFingers": 5, "addressStyle": "ktp"}',
    '{ktp-buram}', 'Tulisan di foto KTP buram, jadi data pemohon tidak bisa dicocokkan dengan dokumennya walaupun hasil Dukcapil sesuai.'),
  ('5a1c0000-0000-4000-8000-000000000003', 'Peragaan jari salah', 'OL', 'PS', '{"name": "Dewi Anggraini", "nik": "9902026511950001", "gender": "PEREMPUAN", "birthPlace": "Bantul", "birthDate": "1995-11-25", "motherName": "Marni", "purpose": "Dokumentasi Pribadi", "street": "Dusun Tengah", "rtRw": "001/002", "village": "Panggungharjo", "district": "Sewon", "province": "DI Yogyakarta", "regency": "Kab. Bantul", "phone": "080000000000", "email": "dewi@example.com", "requestedFingers": 4, "addressStyle": "ktp"}',
    '{jari-salah}', 'Pemohon memperagakan angka 2, padahal diminta angka 4 di samping wajah.'),
  ('5a1c0000-0000-4000-8000-000000000004', 'Nama berbeda di KTP', 'OL', 'PS', '{"name": "Dimas Prasetyo", "nik": "9902021405910004", "gender": "LAKI-LAKI", "birthPlace": "Badung", "birthDate": "1991-05-14", "motherName": "Hartini", "purpose": "Dokumentasi Pribadi", "street": "Jl. Cempaka No. 5", "rtRw": "004/002", "village": "Kerobokan", "district": "Kuta Utara", "province": "Bali", "regency": "Kab. Badung", "phone": "080000000000", "email": "dimas@example.com", "requestedFingers": 5, "addressStyle": "ktp"}',
    '{nama-beda}', NULL),
  ('5a1c0000-0000-4000-8000-000000000005', 'Ahli waris, dokumen lengkap', 'OL', 'MD', '{"name": "Harun Santoso", "nik": "9901010907580001", "gender": "LAKI-LAKI", "birthPlace": "Bantul", "birthDate": "1958-07-09", "motherName": "Aminah", "deathDate": "2026-10-03", "heirName": "Rina Santoso", "heirNik": "9901015204860002", "heirGender": "PEREMPUAN", "heirBirthPlace": "Bantul", "heirBirthDate": "1986-04-12", "relationship": "Anak", "purpose": "Dokumentasi Pribadi", "street": "Jl. Flamboyan No. 12", "rtRw": "005/003", "village": "Bantul", "district": "Bantul", "province": "DI Yogyakarta", "regency": "Kab. Bantul", "phone": "080000000000", "email": "rina@example.com", "requestedFingers": 4}',
    '{}', 'Dukcapil menyatakan debitur sudah meninggal. Identitas ahli waris, hubungan keluarga, dan akta kematiannya lengkap dan saling cocok.'),
  ('5a1c0000-0000-4000-8000-000000000006', 'PT dengan akta lengkap', 'OL', 'BU', '{"name": "PT Contoh Maju Bersama", "npwp": "99.000.000.0-000.000", "directorName": "Yusuf Hidayat", "directorNik": "9901012101750005", "directorGender": "LAKI-LAKI", "directorBirthPlace": "Sleman", "directorBirthDate": "1975-01-21", "deedNumber": "35", "amendmentNumber": "16", "purpose": "Pengecekan Pengkinian/Update Data Kredit/Pembiayaan", "street": "Jl. Industri Contoh No. 1", "rtRw": "001/001", "village": "Karawaci", "district": "Karawaci", "province": "Banten", "regency": "Kota Tangerang", "phone": "080000000000", "email": "pt.contoh@example.com", "requestedFingers": 5}',
    '{}', 'NPWP, kedua akta, dan identitas direktur cocok dengan data pendaftaran. Foto direktur juga sesuai permintaan.');

INSERT INTO public.klasik_packages (id, title, case_ids) VALUES
  ('5a1c0000-0000-4000-8000-000000000001', 'Dasar verifikasi', ARRAY['5a1c0000-0000-4000-8000-000000000001', '5a1c0000-0000-4000-8000-000000000002', '5a1c0000-0000-4000-8000-000000000003']::uuid[]),
  ('5a1c0000-0000-4000-8000-000000000002', 'Lengkap semua jenis', ARRAY['5a1c0000-0000-4000-8000-000000000001', '5a1c0000-0000-4000-8000-000000000002', '5a1c0000-0000-4000-8000-000000000003', '5a1c0000-0000-4000-8000-000000000004', '5a1c0000-0000-4000-8000-000000000005', '5a1c0000-0000-4000-8000-000000000006']::uuid[]);

NOTIFY pgrst, 'reload schema';
COMMIT;
