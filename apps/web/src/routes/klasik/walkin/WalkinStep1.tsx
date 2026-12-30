import { walkinControlClass, walkinBlueButtonClass } from "./walkinStyles";
import { RefreshCw } from "lucide-react";
import { plainButtonClass } from "../verification/idebkuStyles";
import {
  CITIZENSHIP_OPTIONS,
  DEBTOR_TYPES,
  IDENTITY_TYPES,
} from "./walkinData";
import { WalkinField } from "./WalkinField";
import type { WalkinAction, WalkinState } from "./walkinState";

export function WalkinStep1({
  state,
  dispatch,
  onExit,
}: {
  state: WalkinState;
  dispatch: (action: WalkinAction) => void;
  onExit: () => void;
}) {
  const { draft, errors, captchaCode } = state;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        dispatch({ type: "NEXT_STEP" });
      }}
      className="flex flex-col gap-5"
    >
      <div className="grid gap-5 md:grid-cols-2">
        <WalkinField
          id="walkin-jenis-debitur"
          label="JENIS DEBITUR"
          required
          error={errors.jenisDebitur}
        >
          <select
            id="walkin-jenis-debitur"
            value={draft.jenisDebitur}
            onChange={(e) =>
              dispatch({
                type: "UPDATE_FIELD",
                field: "jenisDebitur",
                value: e.target.value,
              })
            }
            className={walkinControlClass}
          >
            <option value="">Pilih Jenis Pendaftaran</option>
            {DEBTOR_TYPES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </WalkinField>

        <WalkinField
          id="walkin-kewarganegaraan"
          label="KEWARGANEGARAAN DEBITUR"
          required
          error={errors.kewarganegaraan}
        >
          <select
            id="walkin-kewarganegaraan"
            value={draft.kewarganegaraan}
            onChange={(e) =>
              dispatch({
                type: "UPDATE_FIELD",
                field: "kewarganegaraan",
                value: e.target.value,
              })
            }
            className={walkinControlClass}
          >
            <option value="">Pilih Perusahaan/Kewarganegaraan</option>
            {CITIZENSHIP_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </WalkinField>

        <WalkinField
          id="walkin-jenis-identitas"
          label="JENIS IDENTITAS DEBITUR"
          required
          error={errors.jenisIdentitas}
        >
          <select
            id="walkin-jenis-identitas"
            value={draft.jenisIdentitas}
            onChange={(e) =>
              dispatch({
                type: "UPDATE_FIELD",
                field: "jenisIdentitas",
                value: e.target.value,
              })
            }
            className={walkinControlClass}
          >
            <option value="">Pilih Jenis Identitas</option>
            {IDENTITY_TYPES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </WalkinField>

        <WalkinField
          id="walkin-nomor-identitas"
          label="NOMOR IDENTITAS DEBITUR"
          required
          error={errors.nomorIdentitas}
        >
          <input
            id="walkin-nomor-identitas"
            type="text"
            inputMode="numeric"
            placeholder="Nomor Identitas Tanpa Tanda Baca"
            value={draft.nomorIdentitas}
            onChange={(e) =>
              dispatch({
                type: "UPDATE_FIELD",
                field: "nomorIdentitas",
                value: e.target.value,
              })
            }
            className={walkinControlClass}
          />
        </WalkinField>
      </div>

      <div className="md:w-[49%]">
        <WalkinField
          id="walkin-captcha"
          label="CAPTCHA KEAMANAN"
          required
          error={errors.captchaInput}
        >
          <div className="flex items-center gap-3">
            <div
              data-testid="walkin-captcha-code"
              aria-label={`Kode captcha simulasi: ${captchaCode}`}
              className="walkin-captcha flex h-12 min-w-[170px] select-none items-center justify-center rounded-[3px] border border-border bg-[#d4b9b6] px-4 font-mono text-[30px] tracking-[0.3em] text-black"
            >
              {Array.from(captchaCode, (letter, index) => (
                <span
                  key={index}
                  style={{
                    transform: `rotate(${[12, -9, -15, 8, 14, -4][index]}deg) translateY(${index % 2 ? 3 : -2}px)`,
                  }}
                >
                  {letter}
                </span>
              ))}
            </div>
            <button
              type="button"
              aria-label="Muat ulang captcha"
              onClick={() => dispatch({ type: "REFRESH_CAPTCHA" })}
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[3px] text-(--idebku-line) hover:bg-surface"
            >
              <RefreshCw aria-hidden="true" className="size-5" />
            </button>
          </div>
          <input
            id="walkin-captcha"
            type="text"
            autoComplete="off"
            placeholder="Masukkan kode captcha di atas."
            value={draft.captchaInput}
            onChange={(e) =>
              dispatch({
                type: "UPDATE_FIELD",
                field: "captchaInput",
                value: e.target.value,
              })
            }
            className={walkinControlClass}
          />
        </WalkinField>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button type="button" onClick={onExit} className={plainButtonClass}>
          Kembali
        </button>
        <button type="submit" className={walkinBlueButtonClass}>
          Selanjutnya
        </button>
      </div>
    </form>
  );
}
