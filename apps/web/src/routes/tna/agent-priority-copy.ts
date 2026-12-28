import {
  SIDAK_QA_TARGET,
  type ServiceType,
  type TnaAgentCategory,
  type TnaAgentPriority,
  type TnaAgentPriorityDetail,
  type TnaAgentPriorityList,
  type TnaMonth,
} from "@trainers/types";
import { SERVICE_LABELS } from "../../lib/scoring";
import { writeFlatExcel } from "../../lib/excel-utils";
import { downloadHtml, esc, fileSlug } from "./html-export";
import type { StatusTone } from "./shared";
import { calendarDate, periodLabel } from "./utils";

/** Words and downloads shared by the agent priority list and detail pages. */

export const categoryLabels: Record<TnaAgentCategory, string> = {
  coaching: "Coaching",
  pantau: "Pantau",
  perbaiki: "Perbaiki satu hal",
  pertahankan: "Pertahankan",
  data_kurang: "Data belum cukup",
};
export const categoryTone: Record<TnaAgentCategory, StatusTone> = {
  coaching: "bad",
  pantau: "warn",
  perbaiki: "neutral",
  pertahankan: "good",
  data_kurang: "hollow",
};
export const categoryHelp: Record<TnaAgentCategory, string> = {
  coaching:
    `Rata-rata di bawah ${SIDAK_QA_TARGET} dan minimal dua dari tiga bulan di bawah ${SIDAK_QA_TARGET}. Yang paling mendesak di atas.`,
  pantau:
    `Ada bulan di bawah ${SIDAK_QA_TARGET}, atau rata-rata turun minimal 2 poin dari 12 bulan sebelumnya. Cek lagi saat periode berikutnya ditutup.`,
  perbaiki:
    "Skor aman, tetapi parameter yang sama selain Proper Input salah tiga bulan berturut-turut.",
  pertahankan:
    "Skor sesuai target tanpa temuan berulang selain Proper Input. Tidak perlu tindakan.",
  data_kurang: "Belum punya skor tiga bulan berturut-turut di layanan ini.",
};

/** One decimal; a score below target never rounds up to look on target. */
export function scoreText(score: number | null): string {
  if (score === null) return "–";
  const shown = Math.round(score * 10) / 10;
  return (
    score < SIDAK_QA_TARGET && shown >= SIDAK_QA_TARGET
      ? SIDAK_QA_TARGET - 0.1
      : shown
  ).toLocaleString("id-ID", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

const monthName = (m: TnaMonth) =>
  new Date(m.year, m.month - 1).toLocaleDateString("id-ID", { month: "long" });
export const monthAbbr = (m: TnaMonth) => monthName(m).slice(0, 3);

/** "Oktober–Desember 2026", with both years when they differ. */
export function monthRange(first: TnaMonth, last: TnaMonth): string {
  const start =
    first.year === last.year
      ? monthName(first)
      : periodLabel(first.year, first.month);
  return `${start}–${periodLabel(last.year, last.month)}`;
}

const patternLabels = {
  berulang: "Berulang",
  baru_turun: "Baru turun",
  riwayat_pendek: "Riwayat pendek",
} as const;

/** Short notes next to the category. */
export const agentTags = (a: TnaAgentPriority): string[] => [
  ...(a.pattern ? [patternLabels[a.pattern]] : []),
  ...(a.proper_input_driven ? ["Karena Proper Input"] : []),
  ...(a.recently_improved ? ["Baru membaik"] : []),
];

const lowMonths = (a: TnaAgentPriority) =>
  a.months.filter((m) => m.score !== null && m.score < SIDAK_QA_TARGET).length;

/** Why the agent is in this category, one sentence each. */
/** `withMean: false` untuk tempat yang sudah menulis rata-ratanya sendiri. */
export function agentReasons(
  a: TnaAgentPriority,
  { withMean = true } = {},
): string[] {
  if (a.category === "data_kurang") return [categoryHelp.data_kurang];
  const low = lowMonths(a);
  const reasons = [
    low
      ? `${low} dari 3 bulan terakhir di bawah ${SIDAK_QA_TARGET}.`
      : `Tiga bulan terakhir semuanya mencapai ${SIDAK_QA_TARGET}.`,
    a.history_mean === null
      ? "Riwayat sebelumnya belum cukup untuk dibandingkan."
      : `${withMean ? `Rata-rata ${scoreText(a.mean)}, sebelumnya ${scoreText(a.history_mean)}. ` : ""}Pada ${a.history_months} bulan sebelumnya, ${a.history_low_months} bulan di bawah ${SIDAK_QA_TARGET}.`,
  ];
  if (a.proper_input_driven)
    reasons.push("Tanpa Proper Input, agen ini tidak masuk Coaching.");
  return reasons;
}

const practiceApp: Partial<Record<ServiceType, string>> = {
  call: "Telefun",
  chat: "KETIK",
  email: "PDKT",
};

export function agentAdvice(a: TnaAgentPriority): string {
  const focus = a.focus?.name;
  const app = practiceApp[a.service_type];
  switch (a.category) {
    case "coaching":
      if (a.proper_input_driven)
        return `Mulai dari daftar cek pengisian data${focus ? `, lalu bahas ${focus}` : ""}.`;
      return `Coaching satu per satu${focus ? ` tentang ${focus}` : ""}.${app ? ` Lanjutkan dengan latihan di ${app}.` : ""}`;
    case "pantau":
      return "Cek lagi saat periode berikutnya ditutup. Belum perlu sesi coaching.";
    case "perbaiki":
      return app
        ? `Latihan mandiri di ${app} untuk ${focus}.`
        : `Pengingat singkat tentang ${focus}.`;
    case "pertahankan":
      return "Tidak perlu tindakan.";
    case "data_kurang":
      return "Tunggu sampai tiga periode terisi.";
  }
}

const fileMonth = (m: TnaMonth) =>
  `${m.year}-${String(m.month).padStart(2, "0")}`;
const rounded = (n: number | null) =>
  n === null ? "" : Math.round(n * 100) / 100;

export function downloadAgentsXlsx(
  period: NonNullable<TnaAgentPriorityList["period"]>,
  agents: TnaAgentPriority[],
) {
  return writeFlatExcel(
    "Prioritas agen",
    agents.map((a) => ({
      Agen: a.nama,
      Tim: a.tim ?? "",
      Layanan: SERVICE_LABELS[a.service_type],
      Kategori: categoryLabels[a.category],
      Keterangan: agentTags(a).join(", "),
      ...Object.fromEntries(
        a.months.map((m) => [periodLabel(m.year, m.month), rounded(m.score)]),
      ),
      "Rata-rata": rounded(a.mean),
      "Rata-rata sebelumnya": rounded(a.history_mean),
      Fokus: a.focus?.name ?? "",
      Saran: agentAdvice(a),
    })),
    `TNA-prioritas-agen-${fileMonth(period)}.xlsx`,
  );
}

const STYLE =
  "body{font:15px/1.55 system-ui,sans-serif;color:#111;max-width:860px;margin:32px auto;padding:0 20px}h1{font-size:26px}h2{font-size:18px;margin-top:28px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px 8px 8px 0;border-bottom:1px solid #ddd;vertical-align:top}.n{text-align:right}.t{break-inside:avoid;border-bottom:1px solid #ddd;padding:12px 0}.m{color:#555}p{margin:6px 0}";

/** Coaching material for one agent: a file that opens and prints anywhere. */
export function downloadCoachingSheet(d: TnaAgentPriorityDetail) {
  const { agent: a } = d;
  const months = a.months;
  const html = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bahan coaching ${esc(a.nama)}</title><style>${STYLE}</style></head><body>
<h1>Bahan coaching: ${esc(a.nama)}</h1>
<p class="m">${esc(SERVICE_LABELS[a.service_type])} · ${esc(categoryLabels[a.category])} · ${esc(monthRange(months[0]!, months[2]!))}</p>
<p>${agentReasons(a).map(esc).join(" ")}</p>
<p><b>Saran:</b> ${esc(agentAdvice(a))}</p>
<h2>Skor dan temuan</h2>
<table><thead><tr><th>Parameter</th>${months.map((m) => `<th class="n">${esc(monthAbbr(m))}</th>`).join("")}</tr></thead><tbody>
<tr><td><b>Skor QA</b></td>${months.map((m) => `<td class="n">${esc(scoreText(m.score))}</td>`).join("")}</tr>
${d.parameters.map((p) => `<tr><td>${esc(p.name)}</td>${p.findings.map((n) => `<td class="n">${n}</td>`).join("")}</tr>`).join("\n")}
</tbody></table>
<h2>Pola kesalahan</h2>
<ul>${d.patterns.map((p) => `<li><b>${esc(p.label)}</b> (${p.findings} temuan). ${esc(p.recommendation)}</li>`).join("")}</ul>
<h2>Tiket dan catatan QA</h2>
${d.tickets
  .map(
    (t) =>
      `<div class="t"><p><b>${esc(t.no_tiket ?? "Tanpa nomor tiket")}</b> <span class="m">${esc(t.tanggal_layanan ? calendarDate(t.tanggal_layanan) : periodLabel(t.year, t.month))} · ${esc(t.parameter)}</span></p><p><b>Yang salah:</b> ${esc(t.ketidaksesuaian ?? "Catatan tidak diisi")}</p><p><b>Sebaiknya:</b> ${esc(t.sebaiknya ?? "Catatan tidak diisi")}</p></div>`,
  )
  .join("\n")}
</body></html>`;
  downloadHtml(
    html,
    `bahan-coaching-${fileSlug(a.nama)}-${fileMonth(d.period)}.html`,
  );
}
