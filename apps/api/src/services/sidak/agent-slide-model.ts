import {
  getSidakCalendarMonth,
  getSidakOpenPeriod,
  SIDAK_QA_TARGET,
  SIDAK_QA_NEAR_TARGET,
  type AgentComparisonRow,
  type AgentDetailData,
  type AgentReportSlide,
  type AgentSlideTable,
  type AgentSlideTone,
  type ServiceType,
  type SidakAgentSlideReport,
} from "@trainers/types";
import {
  buildCalendarSlide,
  buildMatrixSlides,
  buildServiceHoursSlide,
  buildTicketSlides,
} from "./agent-slide-audit";
import {
  agentFirstName,
  capitalize,
  collectSlideData,
  countWord,
  dateLabel,
  jakartaDate,
  longName,
  mmss,
  monthRange,
  MONTH,
  MONTH_SHORT,
  nameOrder,
  num,
  num1,
  pct,
  scoreTone,
  SERVICE_LABEL,
  type SlideData,
} from "./agent-slide-data";
import type { SlideDurationBenchmarks } from "./agent-slide-report";

interface Rank {
  label: string;
  rank: number | null;
  total: number;
}
interface Ranks {
  leader: Rank | null;
  combined: Rank | null;
}

interface SlideModelInput {
  windowDetail: AgentDetailData;
  year: number;
  service: ServiceType;
  startMonth: number;
  endMonth: number;
  now: Date;
  teamLabel: string;
  windowRanks: Ranks;
  annualRanks: Ranks;
  benchmarks: SlideDurationBenchmarks | null;
}

const status: Record<AgentSlideTone, [string, string]> = {
  good: ["Memenuhi target", "Memenuhi"],
  warning: ["Sedikit di bawah target", "Di bawah"],
  bad: ["Perlu perhatian", "Perhatian"],
  open: ["Masih berjalan", "Berjalan"],
  muted: ["Belum diaudit", "Kosong"],
};

function rankText(rank: Rank | null): string {
  return rank?.rank ? `${rank.rank} / ${rank.total}` : "–";
}

function buildScoreSlide(
  {
    windowDetail: { peserta },
    year,
    windowRanks,
    annualRanks,
    service,
  }: SlideModelInput,
  { scores }: SlideData,
  windowLabel: string,
): AgentReportSlide {
  const scored = scores.filter((score) => score.score !== null);
  const closed = scored.filter((score) => !score.open);
  const head = closed.at(-1) ?? scored.at(-1);
  const previous = closed.at(-2);
  const below = closed.filter((score) => score.score! < SIDAK_QA_TARGET);
  let lede =
    closed.length === 0
      ? "Belum ada bulan audit penuh dalam periode ini."
      : below.length
        ? `${capitalize(countWord(below.length))} dari ${countWord(closed.length)} bulan penuh masih di bawah target QA ${SIDAK_QA_TARGET}.`
        : `Semua bulan penuh memenuhi target QA ${SIDAK_QA_TARGET}.`;
  let change = `Target QA ${SIDAK_QA_TARGET}`;
  if (head && previous) {
    const delta = head.score! - previous.score!;
    const direction = delta > 0 ? "Naik" : "Turun";
    change = delta
      ? `${direction} ${num1(Math.abs(delta))} poin dari ${MONTH[previous.month]}`
      : `Sama dengan ${MONTH[previous.month]}`;
    if (delta)
      lede += ` ${MONTH[head.month]} ${direction.toLowerCase()} ${num(Math.abs(delta), 1)} poin dari ${MONTH[previous.month]}.`;
  }
  const compact = scores.length > 4;
  const tone = scoreTone(head?.score ?? null, head?.open ?? false);
  const notes = [
    `Status mengikuti ambang SIDAK: ${SIDAK_QA_TARGET} ke atas memenuhi target, ${SIDAK_QA_NEAR_TARGET} sampai di bawah ${SIDAK_QA_TARGET} sedikit di bawah target, di bawah ${SIDAK_QA_NEAR_TARGET} perlu perhatian.`,
    ...scored.map(
      (score) =>
        `${MONTH[score.month]}: non-kritis ${num(score.nonCriticalScore)}, kritis ${num(score.criticalScore)}.`,
    ),
    `Peringkat dihitung dari jumlah temuan paling sedikit, ${windowLabel}.`,
    `Halaman SIDAK memakai Januari–Desember dan menampilkan ${rankText(annualRanks.leader)} (batch) dan ${rankText(annualRanks.combined)} (${annualRanks.combined?.label ?? "–"}).`,
  ].join(" ");
  return {
    kind: "score",
    title: "Skor audit per bulan",
    lede,
    team: peserta.tim,
    batch: peserta.batch_name,
    headline: {
      label: head ? `Skor ${MONTH[head.month]} ${year}` : "Skor",
      value: num(head?.score ?? null),
      status: status[tone][0],
      tone,
      change,
    },
    ranks: [
      {
        label: `Peringkat di batch\n${windowRanks.leader?.label ?? "–"}`,
        value: rankText(windowRanks.leader),
      },
      {
        label: `Peringkat di ${windowRanks.combined?.label ?? "–"}`,
        value: rankText(windowRanks.combined),
      },
    ],
    rankNote: `Paling sedikit temuan, ${windowLabel}`,
    minimum: Math.min(
      70,
      ...scored.map((score) => Math.floor(score.score! / 10) * 10),
    ),
    target: SIDAK_QA_TARGET,
    bars: scores.map((score) => {
      const barTone = scoreTone(score.score, score.open);
      const month = (compact ? MONTH_SHORT : MONTH)[score.month];
      return {
        label: month + (score.open ? "*" : ""),
        score: score.score,
        value: num(score.score),
        status: status[barTone][Number(compact)],
        tone: barTone,
        detail:
          compact || score.score === null
            ? `${score.sessions} sesi`
            : `${score.sessions} sesi · ${score.findings} temuan`,
      };
    }),
    footer: `${peserta.nama} · Skor SIDAK layanan ${SERVICE_LABEL[service]}, 5 sesi terburuk per bulan`,
    notes,
  };
}

/**
 * Sampai sekian bulan, rincian bulanan tren dan durasi muat di slide utamanya
 * (sesuai deck rujukan). Lebih dari itu, rincian bulanan pindah ke slide sendiri.
 */
const COMBINED_MONTHS = 4;
/** Bulan dengan tiket lebih sedikit dari ini tidak diberi bar durasi. */
const MIN_DURATION_TICKETS = 3;

function buildTrend(
  { scores, parameters, tickets }: SlideData,
  fetched: string,
): AgentReportSlide[] {
  const tableMonths = scores.filter(
    (score) => score.findings > 0 || (score.open && score.sessions > 0),
  );
  const [previous, current] = tableMonths
    .filter((score) => !score.open)
    .slice(-2);
  const hasDirection = previous !== undefined && current !== undefined;
  const shown = [...parameters]
    .sort((a, b) => b.total - a.total || nameOrder(a.name) - nameOrder(b.name))
    .slice(0, 12);
  const open = scores.find((score) => score.open);
  let lede = "Temuan per bulan.";
  const footer: string[] = [];
  if (open)
    footer.push(
      `* ${MONTH[open.month]} baru ${open.tickets} tiket (data per ${fetched}).`,
    );
  if (hasDirection) {
    const before = previous.findings / Math.max(previous.tickets, 1);
    const after = current.findings / Math.max(current.tickets, 1);
    const direction =
      after < before ? "turun" : after > before ? "naik" : "tetap";
    lede = `Temuan per tiket ${direction} dari ${num1(before)} ke ${num1(after)}`;
    const rises = parameters
      .map((parameter) => ({
        name: parameter.name,
        increase:
          (parameter.months.get(current.month) ?? 0) -
          (parameter.months.get(previous.month) ?? 0),
      }))
      .sort((a, b) => b.increase - a.increase || b.name.localeCompare(a.name));
    const leading = rises[0];
    if (leading && leading.increase > 0) {
      const count = tickets.filter(
        (ticket) =>
          ticket.month === current.month &&
          ticket.findings.some((finding) => finding.parameter === leading.name),
      ).length;
      lede += `, tetapi ${longName(leading.name).toLowerCase()} muncul di ${count} dari ${current.tickets} tiket ${MONTH[current.month]}`;
    }
    lede += ".";
    footer.push(
      `Arah membandingkan ${MONTH[previous.month]} dengan ${MONTH[current.month]}.`,
    );
  }

  const table: AgentSlideTable = {
    headers: [
      "Parameter",
      ...tableMonths.map(
        (score) => MONTH_SHORT[score.month] + (score.open ? "*" : ""),
      ),
      ...(hasDirection ? ["Arah"] : []),
    ],
    rows: shown.map((parameter) => {
      const cells = [
        longName(parameter.name) + (parameter.critical ? " (kritis)" : ""),
        ...tableMonths.map((score) =>
          String(parameter.months.get(score.month) ?? 0),
        ),
      ];
      if (!hasDirection) return cells;
      const delta =
        (parameter.months.get(current.month) ?? 0) -
        (parameter.months.get(previous.month) ?? 0);
      return [
        ...cells,
        {
          text: delta > 0 ? "Naik" : delta < 0 ? "Turun" : "Tetap",
          tone: delta > 0 ? "bad" : delta < 0 ? "good" : "muted",
        },
      ];
    }),
  };
  const tableNote =
    parameters.length > shown.length
      ? `Tabel memuat 12 parameter terbanyak dari ${parameters.length}.`
      : "";
  const combined = scores.length <= COMBINED_MONTHS;
  const trend: AgentReportSlide = {
    kind: "trend",
    title: "Tren temuan per bulan",
    lede,
    footer: footer.join(" "),
    bars: scores.map((score) => ({
      label: MONTH_SHORT[score.month] + (score.open ? "*" : ""),
      critical: score.critical,
      nonCritical: score.findings - score.critical,
      tickets: `${score.tickets} tiket`,
      perTicket: score.tickets
        ? `${num1(score.findings / score.tickets)}/tiket`
        : "–",
    })),
    table: combined ? table : null,
    notes: [
      ...scores.map(
        (score) =>
          `${MONTH[score.month]}: ${score.findings} temuan dari ${score.tickets} tiket.`,
      ),
      ...(combined && tableNote ? [tableNote] : []),
    ].join(" "),
  };
  if (combined) return [trend];
  return [
    trend,
    {
      kind: "parameterTrend",
      title: "Parameter per bulan",
      lede: "Jumlah parameter per bulan audit, diurutkan dari yang paling sering muncul.",
      footer: footer.join(" "),
      table,
      notes: tableNote,
    },
  ];
}

function buildComparison(
  input: SlideModelInput,
  { parameters }: SlideData,
  firstName: string,
  windowLabel: string,
): AgentReportSlide {
  const { windowDetail, service } = input;
  const serviceLabel = SERVICE_LABEL[service];
  const teamLabel = /^tim(?:\s|$)/i.test(input.teamLabel)
    ? input.teamLabel
    : `tim ${input.teamLabel}`;
  const rows = windowDetail.comparisonTable?.rows ?? [];
  const total = rows.find((row) => row.key === "total");
  const used = rows.filter((row) => row.key !== "total" && row.agentCount > 0);
  const zero = rows.filter(
    (row) => row.key !== "total" && row.agentCount === 0,
  );
  const critical = new Set(
    parameters
      .filter((parameter) => parameter.critical)
      .map((parameter) => parameter.name),
  );
  const label = (row: AgentComparisonRow) =>
    row.key === "total"
      ? "Total temuan"
      : longName(row.label) + (critical.has(row.label) ? " (kritis)" : "");
  const diff = (count: number, average: number) => {
    const value = average ? ((count - average) / average) * 100 : null;
    const tone: AgentSlideTone =
      value === null || pct(value) === "0%"
        ? "muted"
        : value > 0
          ? "bad"
          : "good";
    return { text: pct(value), tone };
  };
  return {
    kind: "comparison",
    title: `Perbandingan ketidaksesuaian per Parameter dengan ${teamLabel} dan layanan seluruh layanan ${serviceLabel}`,
    table: {
      headers: [
        "Parameter",
        firstName,
        `Rata-rata ${teamLabel}`,
        `vs ${teamLabel}`,
        `Rata-rata Layanan ${serviceLabel}`,
        `vs Seluruh Layanan ${serviceLabel}`,
      ],
      rows: [...(total ? [total] : []), ...used.slice(0, 12)].map((row) => [
        label(row),
        num(row.agentCount),
        num(row.teamAverage),
        diff(row.agentCount, row.teamAverage),
        num(row.serviceAverage),
        diff(row.agentCount, row.serviceAverage),
      ]),
      highlightRow: total ? 0 : undefined,
    },
    footer: total
      ? `${windowLabel} · tim = batch ${windowDetail.peserta.batch_name} (${total.teamAgentCount} agent) · ${serviceLabel} = layanan ${serviceLabel} (${total.serviceAgentCount} agent) · plus berarti lebih banyak temuan`
      : windowLabel,
    notes: [
      `Jumlah temuan ${firstName} dibandingkan dengan rata-rata per agent pada periode yang sama, ${windowLabel}. Persen adalah selisih terhadap rata-rata: plus berarti ${firstName} punya lebih banyak temuan.`,
      zero.length
        ? `Parameter tanpa temuan: ${zero.map((row) => row.label).join(", ")}.`
        : "",
      "Persen besar pada parameter dengan rata-rata kecil berasal dari selisih beberapa temuan saja, jadi baca bersama jumlahnya.",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

function buildDuration(
  input: SlideModelInput,
  { team, service }: SlideDurationBenchmarks,
  { tickets }: SlideData,
  firstName: string,
  windowLabel: string,
): AgentReportSlide[] {
  const {
    windowDetail: { peserta },
  } = input;
  const serviceLabel = SERVICE_LABEL[input.service];
  const durations = tickets.flatMap((ticket) =>
    ticket.seconds === null ? [] : [{ ...ticket, seconds: ticket.seconds }],
  );
  const title = "Durasi layanan pada tiket dengan ketidaksesuaian";
  const table = {
    headers: ["Durasi", "Tiket", "Parameter", "Per tiket"],
    rows: [] as string[][],
  };
  if (!durations.length) {
    return [
      {
        kind: "duration",
        title,
        lede: "Belum ada durasi layanan tercatat dalam periode ini.",
        bars: [],
        table,
        annotations: [],
        notes: "",
      },
    ];
  }

  const mean = (items: typeof durations) =>
    items.reduce((sum, ticket) => sum + ticket.seconds, 0) / items.length;
  const average = mean(durations);
  const months = monthRange(input.startMonth, input.endMonth).map((month) => {
    const items = durations.filter((ticket) => ticket.month === month);
    return {
      month,
      tickets: items.length,
      seconds: items.length >= MIN_DURATION_TICKETS ? mean(items) : null,
    };
  });
  const monthly = months.length > COMBINED_MONTHS;
  const bars = (monthly ? [] : months)
    .flatMap(({ month, tickets: count, seconds }) =>
      seconds === null
        ? []
        : [
            {
              label: `${firstName} · ${MONTH[month]}`,
              detail: `${count} tiket`,
              seconds,
              benchmark: false,
            },
          ],
    )
    .slice(-3);
  bars.push({
    label: `${firstName} · ${MONTH_SHORT[input.startMonth]}–${MONTH_SHORT[input.endMonth]}`,
    detail: `${durations.length} tiket`,
    seconds: average,
    benchmark: false,
  });
  for (const [label, stats] of [
    [`Tim ${peserta.batch_name}`, team],
    [`Layanan ${serviceLabel}`, service],
  ] as const) {
    if (stats.average)
      bars.push({
        label,
        detail: `${stats.agents} agent lain · ${stats.tickets} tiket`,
        seconds: stats.average,
        benchmark: true,
      });
  }

  const bounds = [0, 600, 900, 1200, Infinity];
  const buckets = [
    "< 10 menit",
    "10–15 menit",
    "15–20 menit",
    "20 menit ke atas",
  ].map((label, index) => {
    const group = durations.filter(
      (ticket) =>
        ticket.seconds >= bounds[index] && ticket.seconds < bounds[index + 1],
    );
    const parameters = group.reduce(
      (sum, ticket) => sum + ticket.findings.length,
      0,
    );
    return {
      label,
      tickets: group.length,
      parameters,
      rate: group.length ? parameters / group.length : null,
    };
  });
  const top = [...buckets].sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0))[0];
  table.rows = buckets.map((bucket) => [
    bucket.label,
    num(bucket.tickets),
    num(bucket.parameters),
    num(bucket.rate, 1),
  ]);
  const longest = [...durations].sort((a, b) => b.seconds - a.seconds);
  const median =
    (longest[Math.floor(longest.length / 2)].seconds +
      longest[Math.floor((longest.length - 1) / 2)].seconds) /
    2;
  const lead = longest[0];
  const delta = team.average === null ? null : average - team.average;
  const comparison =
    delta === null
      ? ""
      : Math.round(delta) === 0
        ? ", sama dengan rekan satu tim"
        : `, ${mmss(Math.abs(delta))} ${delta > 0 ? "lebih lama" : "lebih singkat"} dari rekan satu tim`;

  const summary: AgentReportSlide = {
    kind: "duration",
    title,
    lede: `Durasi dihitung dari tiket yang punya ketidaksesuaian. Rata-rata ${firstName} ${mmss(average)} menit${comparison}; tiket ${top.label} memuat ${num(top.rate, 1)} parameter per tiket.`,
    bars: bars.map((bar) => ({ ...bar, value: mmss(bar.seconds) })),
    table: { ...table, highlightRow: buckets.indexOf(top) },
    annotations: [
      `Pembanding: tim ${num(team.perTicket)} dan layanan ${serviceLabel} ${num(service.perTicket)} parameter per tiket.`,
      `Terpanjang: ${dateLabel(lead.date)}, ${lead.number}, ${mmss(lead.seconds)} dengan ${lead.findings.length} parameter.`,
    ],
    footer: `Durasi hanya tercatat pada tiket dengan ketidaksesuaian, untuk ${firstName} maupun pembanding · layanan ${serviceLabel}, ${windowLabel}`,
    notes:
      `Median durasi ${firstName} ${mmss(median)}, median tim ${mmss(team.median)}, median layanan ${serviceLabel} ${mmss(service.median)}. Bulan dengan kurang dari ${MIN_DURATION_TICKETS} tiket tidak ditampilkan sebagai bar. Lima tiket terpanjang: ` +
      longest
        .slice(0, 5)
        .map(
          (ticket) =>
            `${ticket.number} ${mmss(ticket.seconds)} (${ticket.findings.length} parameter)`,
        )
        .join(", ") +
      `. Pembanding tim dan layanan tidak menyertakan tiket ${firstName}.`,
  };
  if (!monthly) return [summary];

  const measured = months.filter(
    (month): month is typeof month & { seconds: number } =>
      month.seconds !== null,
  );
  const [slowest, fastest] = [-1, 1].map(
    (order) => [...measured].sort((a, b) => order * (a.seconds - b.seconds))[0],
  );
  return [
    summary,
    {
      kind: "durationTrend",
      title: "Durasi per bulan",
      lede:
        measured.length > 1
          ? `Rata-rata durasi per tiket terlama di ${MONTH[slowest.month]} (${mmss(slowest.seconds)}) dan tersingkat di ${MONTH[fastest.month]} (${mmss(fastest.seconds)}).`
          : "Rata-rata durasi per tiket dengan ketidaksesuaian, per bulan audit.",
      bars: months.map(({ month, tickets: count, seconds }) => ({
        label: MONTH_SHORT[month],
        detail: `${count} tiket`,
        seconds,
        value: seconds === null ? "–" : mmss(seconds),
      })),
      references: bars
        .filter((bar) => bar.benchmark)
        .map((bar) => ({
          label: bar.label,
          seconds: bar.seconds,
          value: mmss(bar.seconds),
        })),
      footer: `Hanya tiket dengan ketidaksesuaian · menit:detik. Bulan dengan kurang dari ${MIN_DURATION_TICKETS} tiket tidak diberi bar.`,
      notes: months
        .map(
          ({ month, tickets: count, seconds }) =>
            `${MONTH[month]}: ${count} tiket${seconds === null ? "" : `, rata-rata ${mmss(seconds)}`}.`,
        )
        .join(" "),
    },
  ];
}

export function buildAgentSlideReport(
  input: SlideModelInput,
): SidakAgentSlideReport {
  const {
    windowDetail: { peserta },
    year,
    service,
    startMonth,
    endMonth,
    now,
  } = input;
  const current = getSidakCalendarMonth(now);
  const open = getSidakOpenPeriod(now);
  const openMonth =
    year === open.year &&
    open.month >= startMonth &&
    open.month <= endMonth
      ? open.month
      : null;
  const data = collectSlideData(
    input.windowDetail,
    year,
    service,
    monthRange(startMonth, endMonth),
    openMonth,
  );
  const asOf = jakartaDate(now);
  const fetched = `${dateLabel(asOf)} ${current.year}`;
  const windowLabel = `${MONTH_SHORT[startMonth]}–${MONTH_SHORT[endMonth]} ${year}`;
  const firstName = agentFirstName(peserta.nama);
  const serviceLabel = SERVICE_LABEL[service];
  const sessions = data.scores.reduce((sum, score) => sum + score.sessions, 0);
  const role =
    peserta.jabatan?.toLowerCase() === "cca"
      ? "Customer Care Agent"
      : capitalize(peserta.jabatan || "Agent");
  const period = `${MONTH[startMonth]} – ${MONTH[endMonth]} ${year}${openMonth ? ` (${MONTH[openMonth]} masih berjalan)` : ""}`;
  const facts: [string, string][] = [
    [
      "Tim",
      [peserta.tim, peserta.batch_name && `Batch ${peserta.batch_name}`]
        .filter(Boolean)
        .join(" · ") || "–",
    ],
    ...(peserta.bergabung_date
      ? [
          ["Bergabung", dateLabel(peserta.bergabung_date, true)] as [
            string,
            string,
          ],
        ]
      : []),
    ["Periode audit", period],
    [
      "Cakupan",
      `${sessions} sesi audit · ${data.tickets.length} tiket · ${data.findings.length} parameter`,
    ],
    [
      "Sumber data",
      `SIDAK Trainers SuperApp, ditarik ${dateLabel(asOf, true)}`,
    ],
  ];
  return {
    photoUrl: peserta.foto_url,
    period: { year, startMonth, endMonth },
    slides: [
      {
        kind: "cover",
        title: peserta.nama,
        subtitle: `${role} · Layanan ${serviceLabel}`,
        facts,
        notes: `Laporan ini memakai data SIDAK layanan ${serviceLabel} tahun ${year}. Skor mengikuti halaman detail agent di SIDAK (5 sesi terburuk per bulan, bobot parameter kritis dan non-kritis). Semua perbandingan memakai jendela audit ${firstName}, ${period}.`,
      },
      buildScoreSlide(input, data, windowLabel),
      ...buildTrend(data, fetched),
      buildComparison(input, data, firstName, windowLabel),
      buildCalendarSlide(data, year, startMonth, endMonth, asOf),
      ...(input.benchmarks
        ? buildDuration(input, input.benchmarks, data, firstName, windowLabel)
        : [buildServiceHoursSlide(data)]),
      ...buildMatrixSlides(data),
      ...buildTicketSlides(data, year, openMonth, fetched, service),
    ],
  };
}
