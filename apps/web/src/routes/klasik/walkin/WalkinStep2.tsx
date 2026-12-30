import { walkinControlClass, walkinBlueButtonClass } from "./walkinStyles";
import { plainButtonClass } from "../verification/idebkuStyles";
import {
  GENDER_OPTIONS,
  PROVINCE_CITIES,
  PROVINCE_OPTIONS,
  PURPOSE_OPTIONS,
} from "./walkinData";
import { WalkinField } from "./WalkinField";
import type { WalkinAction, WalkinState } from "./walkinState";

export function WalkinStep2({
  state,
  dispatch,
}: {
  state: WalkinState;
  dispatch: (action: WalkinAction) => void;
}) {
  const { draft, errors } = state;
  const cities = draft.provinsi ? (PROVINCE_CITIES[draft.provinsi] ?? []) : [];

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        dispatch({ type: "NEXT_STEP" });
      }}
      className="flex flex-col gap-5"
    >
      <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
        {/* Kolom kiri (sesuai susunan Layar 3 iDebKu) */}
        <div className="flex flex-col gap-4">
          <WalkinField
            id="walkin-step2-jenis-identitas"
            label="JENIS IDENTITAS DEBITUR"
            required
          >
            <input
              id="walkin-step2-jenis-identitas"
              type="text"
              value={draft.jenisIdentitas}
              disabled
              className={walkinControlClass}
            />
          </WalkinField>

          <WalkinField
            id="walkin-step2-nomor-identitas"
            label="NOMOR IDENTITAS DEBITUR"
            required
          >
            <input
              id="walkin-step2-nomor-identitas"
              type="text"
              value={draft.nomorIdentitas}
              disabled
              className={walkinControlClass}
            />
          </WalkinField>

          <WalkinField
            id="walkin-nama-lengkap"
            label="NAMA LENGKAP DEBITUR"
            required
            error={errors.namaLengkap}
          >
            <input
              id="walkin-nama-lengkap"
              type="text"
              placeholder="Nama Lengkap Sesuai Identitas"
              value={draft.namaLengkap}
              onChange={(e) =>
                dispatch({
                  type: "UPDATE_FIELD",
                  field: "namaLengkap",
                  value: e.target.value,
                })
              }
              className={walkinControlClass}
            />
          </WalkinField>

          <WalkinField
            id="walkin-jenis-kelamin"
            label="JENIS KELAMIN DEBITUR"
            required
            error={errors.jenisKelamin}
          >
            <select
              id="walkin-jenis-kelamin"
              value={draft.jenisKelamin}
              onChange={(e) =>
                dispatch({
                  type: "UPDATE_FIELD",
                  field: "jenisKelamin",
                  value: e.target.value,
                })
              }
              className={walkinControlClass}
            >
              <option value="">Pilih Jenis Kelamin</option>
              {GENDER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </WalkinField>

          <WalkinField
            id="walkin-tempat-lahir"
            label="TEMPAT LAHIR DEBITUR"
            required
            error={errors.tempatLahir}
          >
            <input
              id="walkin-tempat-lahir"
              type="text"
              placeholder="Tempat Lahir"
              value={draft.tempatLahir}
              onChange={(e) =>
                dispatch({
                  type: "UPDATE_FIELD",
                  field: "tempatLahir",
                  value: e.target.value,
                })
              }
              className={walkinControlClass}
            />
          </WalkinField>

          <WalkinField
            id="walkin-tanggal-lahir"
            label="TANGGAL LAHIR DEBITUR"
            required
            error={errors.tanggalLahir}
          >
            <input
              id="walkin-tanggal-lahir"
              type="date"
              value={draft.tanggalLahir}
              onChange={(e) =>
                dispatch({
                  type: "UPDATE_FIELD",
                  field: "tanggalLahir",
                  value: e.target.value,
                })
              }
              className={walkinControlClass}
            />
          </WalkinField>

          <WalkinField
            id="walkin-alamat"
            label="ALAMAT DEBITUR"
            required
            error={errors.alamat}
          >
            <input
              id="walkin-alamat"
              type="text"
              placeholder="Alamat Lengkap Sesuai Identitas"
              value={draft.alamat}
              onChange={(e) =>
                dispatch({
                  type: "UPDATE_FIELD",
                  field: "alamat",
                  value: e.target.value,
                })
              }
              className={walkinControlClass}
            />
          </WalkinField>
        </div>

        {/* Kolom kanan */}
        <div className="flex flex-col gap-4">
          <WalkinField
            id="walkin-provinsi"
            label="PROVINSI DEBITUR"
            required
            error={errors.provinsi}
          >
            <select
              id="walkin-provinsi"
              value={draft.provinsi}
              onChange={(e) =>
                dispatch({
                  type: "UPDATE_FIELD",
                  field: "provinsi",
                  value: e.target.value,
                })
              }
              className={walkinControlClass}
            >
              <option value="">Pilih Provinsi</option>
              {PROVINCE_OPTIONS.map((prov) => (
                <option key={prov} value={prov}>
                  {prov}
                </option>
              ))}
            </select>
          </WalkinField>

          <WalkinField
            id="walkin-kabupaten"
            label="KABUPATEN/KOTA DEBITUR"
            required
            error={errors.kabupatenKota}
          >
            <select
              id="walkin-kabupaten"
              value={draft.kabupatenKota}
              disabled={!draft.provinsi}
              onChange={(e) =>
                dispatch({
                  type: "UPDATE_FIELD",
                  field: "kabupatenKota",
                  value: e.target.value,
                })
              }
              className={walkinControlClass}
            >
              <option value="">Pilih Kabupaten/Kota</option>
              {cities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </WalkinField>

          <WalkinField id="walkin-alamat-lain" label="ALAMAT LAIN DEBITUR">
            <input
              id="walkin-alamat-lain"
              type="text"
              placeholder="Alamat Lain"
              value={draft.alamatLain}
              onChange={(e) =>
                dispatch({
                  type: "UPDATE_FIELD",
                  field: "alamatLain",
                  value: e.target.value,
                })
              }
              className={walkinControlClass}
            />
          </WalkinField>

          <WalkinField
            id="walkin-email"
            label="ALAMAT EMAIL AKTIF"
            required
            error={errors.email}
          >
            <input
              id="walkin-email"
              type="email"
              placeholder="Alamat Email Aktif"
              value={draft.email}
              onChange={(e) =>
                dispatch({
                  type: "UPDATE_FIELD",
                  field: "email",
                  value: e.target.value,
                })
              }
              className={walkinControlClass}
            />
          </WalkinField>

          <WalkinField
            id="walkin-no-hp"
            label="NOMOR HANDPHONE"
            required
            error={errors.noHandphone}
          >
            <input
              id="walkin-no-hp"
              type="tel"
              inputMode="numeric"
              placeholder="Nomor Handphone"
              value={draft.noHandphone}
              onChange={(e) =>
                dispatch({
                  type: "UPDATE_FIELD",
                  field: "noHandphone",
                  value: e.target.value,
                })
              }
              className={walkinControlClass}
            />
          </WalkinField>

          <WalkinField
            id="walkin-tujuan"
            label="TUJUAN PERMOHONAN INFORMASI DEBITUR"
            required
            error={errors.tujuanPermohonan}
          >
            <select
              id="walkin-tujuan"
              value={draft.tujuanPermohonan}
              onChange={(e) =>
                dispatch({
                  type: "UPDATE_FIELD",
                  field: "tujuanPermohonan",
                  value: e.target.value,
                })
              }
              className={walkinControlClass}
            >
              <option value="">Tujuan Permohonan Informasi Debitur</option>
              {PURPOSE_OPTIONS.map((purpose) => (
                <option key={purpose} value={purpose}>
                  {purpose}
                </option>
              ))}
            </select>
          </WalkinField>

          <WalkinField
            id="walkin-ibu-kandung"
            label="NAMA IBU KANDUNG DEBITUR"
            required
            error={errors.namaIbuKandung}
          >
            <input
              id="walkin-ibu-kandung"
              type="text"
              placeholder="Nama Ibu Kandung"
              value={draft.namaIbuKandung}
              onChange={(e) =>
                dispatch({
                  type: "UPDATE_FIELD",
                  field: "namaIbuKandung",
                  value: e.target.value,
                })
              }
              className={walkinControlClass}
            />
          </WalkinField>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => dispatch({ type: "PREV_STEP" })}
          className={plainButtonClass}
        >
          Kembali
        </button>
        <button type="submit" className={walkinBlueButtonClass}>
          Selanjutnya
        </button>
      </div>
    </form>
  );
}
