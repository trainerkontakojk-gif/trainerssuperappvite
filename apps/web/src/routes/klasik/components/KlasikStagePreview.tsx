import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  SampleCaseTabs,
  type SampleCaseTab,
} from "../../../components/simulation/landing/SampleCaseTabs";
import {
  useSampleCaseTabs,
  type SamplePreviewLayout,
} from "../../../components/simulation/landing/useSampleCaseTabs";
import {
  samplePanelClass,
  samplePreviewClass,
} from "../../../components/simulation/landing/LandingParts";

/**
 * Contoh latihan di landing. Semua nama, data, dan percakapan statis dan
 * fiktif. Tanpa skor: aspek penilaian KLASIK belum ditentukan.
 */
interface SampleBase {
  id: string;
  title: string;
  meta: string;
  /** Hasil telaah singkat, menggantikan skor di daftar contoh. */
  result: string;
  needsWork: boolean;
  note: ReactNode;
}

interface WalkInSample extends SampleBase {
  mode: "walk-in";
  turns: readonly { who: "Pemohon" | "Petugas"; text: string; ref?: number }[];
}

interface VerificationSample extends SampleBase {
  mode: "verification";
  checks: readonly {
    label: string;
    expected: string;
    document: string;
    matches: boolean;
  }[];
  decision: "Setuju" | "Tolak";
}

type Sample = WalkInSample | VerificationSample;

function NoteLead({ children }: { children: string }) {
  return <strong className="font-semibold text-foreground">{children}</strong>;
}

const SAMPLES: readonly Sample[] = [
  {
    id: "kpr-ditolak",
    mode: "walk-in",
    title: "KPR ditolak bank",
    meta: "Walk-in · Bu Ratna",
    result: "1 catatan",
    needsWork: true,
    turns: [
      {
        who: "Pemohon",
        text: "Pengajuan KPR saya ditolak. Kata bank karena SLIK. Bisa dihapus di sini?",
      },
      {
        who: "Petugas",
        text: "Saya bantu cek riwayatnya dulu, Bu Ratna. Boleh saya lihat KTP asli Ibu?",
      },
      {
        who: "Petugas",
        text: "Kalau tunggakannya sudah lunas, datanya langsung hilang, Bu.",
        ref: 1,
      },
    ],
    note: (
      <>
        <NoteLead>Catatan 1 · ucapan 3:</NoteLead> “langsung hilang” tidak
        tepat. Jelaskan bahwa pelunasan dilaporkan oleh lembaga pemberi kredit,
        lalu statusnya diperbarui di SLIK.
      </>
    ),
  },
  {
    id: "data-berbeda",
    mode: "verification",
    title: "Nama dan foto berbeda",
    meta: "Verifikasi · Pak Dimas",
    result: "2 berbeda",
    needsWork: true,
    checks: [
      {
        label: "NIK",
        expected: "Berakhiran 0004",
        document: "Berakhiran 0004",
        matches: true,
      },
      {
        label: "Nama",
        expected: "Dimas Prasetyo",
        document: "Dimas Prasetya",
        matches: false,
      },
      {
        label: "Tanggal lahir",
        expected: "14 Mei 1991",
        document: "14 Mei 1991",
        matches: true,
      },
      {
        label: "Foto diri",
        expected: "Pose sesuai gambar",
        document: "Pose lain",
        matches: false,
      },
    ],
    decision: "Tolak",
    note: (
      <>
        <NoteLead>Alasan harus lengkap:</NoteLead> tulis perbedaan nama dan pose
        foto, supaya pemohon tahu apa yang perlu diperbaiki.
      </>
    ),
  },
  {
    id: "data-lengkap",
    mode: "verification",
    title: "Data lengkap",
    meta: "Verifikasi · Bu Sari",
    result: "Cocok",
    needsWork: false,
    checks: [
      {
        label: "NIK",
        expected: "Berakhiran 0002",
        document: "Berakhiran 0002",
        matches: true,
      },
      {
        label: "Nama",
        expected: "Sari Wulandari",
        document: "Sari Wulandari",
        matches: true,
      },
      {
        label: "Tanggal lahir",
        expected: "2 Agustus 1988",
        document: "2 Agustus 1988",
        matches: true,
      },
      {
        label: "Foto diri",
        expected: "Pose sesuai gambar",
        document: "Pose sesuai",
        matches: true,
      },
    ],
    decision: "Setuju",
    note: (
      <>
        <NoteLead>Sudah tepat:</NoteLead> semua data cocok. Sebelum mengirim
        hasil iDeb, pastikan nama dan NIK di dalamnya milik pemohon.
      </>
    ),
  },
];

const SAMPLE_TABS: readonly SampleCaseTab[] = SAMPLES.map((sample) => ({
  id: sample.id,
  title: sample.title,
  meta: sample.meta,
  score: sample.result,
  scoreClassName: cn(
    "whitespace-nowrap",
    sample.needsWork ? "text-warning" : "text-foreground",
  ),
}));

function Conversation({ turns }: { turns: WalkInSample["turns"] }) {
  return (
    <ol className="flex flex-col gap-3 p-3.5">
      {turns.map((turn, index) => (
        <li
          key={index}
          className="grid grid-cols-[20px_minmax(0,1fr)] gap-2 text-label leading-normal"
        >
          <span className="pt-px text-caption text-fg3 tabular-nums">
            {index + 1}
          </span>
          <div>
            <p
              className={cn(
                "text-caption font-semibold",
                turn.who === "Petugas" ? "text-module-klasik" : "text-fg3",
              )}
            >
              {turn.who}
            </p>
            <p className="text-foreground">
              {turn.text}
              {turn.ref && (
                <sup className="ml-0.5 text-caption leading-none font-semibold text-module-klasik">
                  {turn.ref}
                </sup>
              )}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function DataComparison({ checks }: { checks: VerificationSample["checks"] }) {
  return (
    <table className="w-full table-fixed border-collapse text-left text-label">
      <caption className="sr-only">Perbandingan acuan dan dokumen</caption>
      <thead>
        <tr className="border-b border-border text-caption text-fg3">
          <th scope="col" className="w-[27%] py-2 pl-3.5 font-medium">
            Data
          </th>
          <th scope="col" className="px-2 py-2 font-medium">
            Acuan
          </th>
          <th scope="col" className="py-2 pr-3.5 font-medium">
            Dokumen
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {checks.map((check) => (
          <tr key={check.label} className="align-top">
            <th scope="row" className="py-2.5 pl-3.5 font-normal text-fg2">
              {check.label}
            </th>
            <td className="px-2 py-2.5 text-foreground">{check.expected}</td>
            <td className="py-2.5 pr-3.5 text-foreground">
              <span className="flex flex-wrap justify-between gap-x-3">
                <span>{check.document}</span>
                {!check.matches && (
                  <span className="font-semibold text-warning">Berbeda</span>
                )}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function KlasikStagePreview({
  layout,
}: {
  layout?: SamplePreviewLayout;
}) {
  const tabs = useSampleCaseTabs(SAMPLES.length, layout);
  const active = SAMPLES[tabs.selected];

  return (
    <section
      aria-label="Contoh telaah"
      className={samplePreviewClass(tabs.plain)}
    >
      <div
        className={cn(
          "grid",
          !tabs.plain &&
            "grid-cols-[272px_minmax(0,1fr)] overflow-hidden rounded-t-[10px] border border-b-0 border-border bg-background",
        )}
      >
        <SampleCaseTabs
          label="Contoh latihan"
          tabs={tabs}
          cases={SAMPLE_TABS}
        />
        <div {...tabs.panelProps} className={samplePanelClass(tabs.plain)}>
          <div className="flex h-[44px] items-center justify-between gap-3 border-b border-border px-3.5">
            <span className="truncate text-label font-semibold text-foreground">
              {active.meta}
            </span>
            {active.mode === "verification" && (
              <strong className="text-label font-semibold whitespace-nowrap text-foreground">
                Keputusan: {active.decision}
              </strong>
            )}
          </div>
          <div className="min-h-[204px] flex-1">
            {active.mode === "walk-in" ? (
              <Conversation turns={active.turns} />
            ) : (
              <DataComparison checks={active.checks} />
            )}
          </div>
          <p className="border-t border-border bg-surface px-3.5 py-3 text-caption text-fg2">
            {active.note}
          </p>
        </div>
      </div>
    </section>
  );
}
