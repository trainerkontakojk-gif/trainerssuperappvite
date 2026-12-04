import {
  buildIntensityBuckets,
  classifyJam,
  intensityBucketFor,
  SIDAK_JAM_BUCKETS,
  type AgentReportSlide,
  type ServiceType,
} from "@trainers/types";
import {
  capitalize,
  dateLabel,
  longName,
  mmss,
  monthOfDate,
  monthRange,
  MONTH,
  MONTH_SHORT,
  shortName,
  type SlideData,
  type SlideTicket,
  WEEKDAY,
  weekdayOfDate,
} from "./agent-slide-data";

function chunks<T>(values: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(values.length / size) }, (_, page) =>
    values.slice(page * size, (page + 1) * size),
  );
}

type CalendarSlide = Extract<AgentReportSlide, { kind: "calendar" }>;

/**
 * Kisi kalender gaya kontribusi, sama dengan tampilan ringkas heatmap SIDAK:
 * kolom = minggu Senin–Minggu yang menyambung dari bulan pertama sampai bulan
 * terakhir tanpa jeda, label bulan di minggu penuh pertama bulan itu.
 */
function calendarGrid(
  year: number,
  firstMonth: number,
  lastMonth: number,
  counts: Map<string, number>,
  asOf: string,
): Pick<CalendarSlide, "weeks" | "months" | "days" | "legend"> {
  const first = `${year}-${String(firstMonth).padStart(2, "0")}-01`;
  const offset = weekdayOfDate(first);
  const cells: { date: string; column: number; weekday: number }[] = [];
  const months: CalendarSlide["months"] = [];
  for (const month of monthRange(firstMonth, lastMonth)) {
    const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
    for (let day = 1; day <= length; day++) {
      const index = offset + cells.length;
      const column = Math.floor(index / 7);
      const weekday = index % 7;
      if (day === 1)
        months.push({
          label: MONTH_SHORT[month],
          column: weekday === 0 ? column : column + 1,
        });
      cells.push({
        date: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
        column,
        weekday,
      });
    }
  }
  const buckets = buildIntensityBuckets(
    cells.map(({ date }) => counts.get(date) ?? 0),
  );
  return {
    weeks: cells.at(-1)!.column + 1,
    months,
    days: cells.map(({ date, column, weekday }) => ({
      column,
      weekday,
      level: intensityBucketFor(counts.get(date) ?? 0, buckets).level,
      future: date > asOf,
    })),
    legend: buckets.map(({ label, level }) => ({ label, level })),
  };
}

export function buildCalendarSlide(
  data: SlideData,
  year: number,
  startMonth: number,
  endMonth: number,
  asOf: string,
): AgentReportSlide {
  const counts = new Map<string, number>();
  const weekdays = WEEKDAY.map((label) => ({
    label,
    parameters: 0,
    tickets: 0,
    highest: false,
  }));
  for (const { date } of data.findings) {
    if (!date) continue;
    counts.set(date, (counts.get(date) ?? 0) + 1);
    weekdays[weekdayOfDate(date)].parameters++;
  }
  for (const { date } of data.tickets) {
    if (date) weekdays[weekdayOfDate(date)].tickets++;
  }
  const dated = weekdays.reduce((sum, day) => sum + day.parameters, 0);
  const [first, second] = [...weekdays].sort(
    (a, b) => b.parameters - a.parameters,
  );
  for (const day of weekdays)
    day.highest = first.parameters > 0 && day.parameters === first.parameters;
  const calendarMonths = [...counts.keys()]
    .filter((date) => date.startsWith(`${year}-`))
    .map(monthOfDate);
  const grid = calendarGrid(
    year,
    Math.min(startMonth, ...calendarMonths),
    Math.max(endMonth, ...calendarMonths),
    counts,
    asOf,
  );
  const notes = [
    `Warna kalender menunjukkan jumlah parameter per tanggal layanan dan dibagi per kuartil hari bertemuan, sama dengan heatmap SIDAK; tanggal setelah ${dateLabel(asOf, true)} belum berisi data.`,
    ...(dated
      ? [
          `Hari tertinggi: ${first.label} ${first.parameters} parameter dari ${first.tickets} tiket.`,
        ]
      : []),
    "Kalender mengikuti tanggal layanan, jadi pembagian per bulan bisa sedikit berbeda dari periode audit.",
  ];
  const footer = [
    ...(data.findings.length && !data.findings.some((finding) => finding.time)
      ? [
          "Jam layanan belum tercatat di SIDAK, jadi pola per jam belum bisa dibaca.",
        ]
      : []),
    ...data.scores
      .filter((score) => score.sessions && !score.findings)
      .map(
        (score) =>
          `${MONTH[score.month]}: ${score.sessions} sesi tanpa temuan.`,
      ),
  ];
  return {
    kind: "calendar",
    title: "Kalender temuan",
    ...grid,
    weekdays,
    lede: dated
      ? `Parameter dihitung per tanggal layanan. ${first.label} dan ${second.label} menyumbang ${first.parameters + second.parameters} dari ${dated} parameter.`
      : "Belum ada tanggal layanan tercatat untuk temuan pada periode ini.",
    footer: footer.join(" "),
    notes: notes.join(" "),
  };
}

function groupByPeriod(tickets: SlideTicket[]) {
  const periods = new Map<number, SlideTicket[]>();
  for (const ticket of tickets) {
    const group = periods.get(ticket.month) ?? [];
    group.push(ticket);
    periods.set(ticket.month, group);
  }
  return periods;
}

function matrixGroups(tickets: SlideTicket[]) {
  const pages: SlideTicket[][] = [];
  let page: SlideTicket[] = [];
  for (const period of groupByPeriod(tickets).values()) {
    for (const group of chunks(period, 29)) {
      if (page.length + group.length > 29) {
        pages.push(page);
        page = [];
      }
      page.push(...group);
    }
  }
  if (page.length) pages.push(page);
  return pages;
}

export function buildMatrixSlides({
  tickets,
  parameters,
}: SlideData): AgentReportSlide[] {
  return matrixGroups(tickets).flatMap((group) => {
    const months = [...groupByPeriod(group)].map(([month, items]) => ({
      label: (items.length >= 4 ? MONTH : MONTH_SHORT)[month],
      columns: items.length,
    }));
    const rows = parameters.flatMap((parameter) => {
      const columns = group.flatMap((ticket, index) =>
        ticket.findings.some((finding) => finding.parameter === parameter.name)
          ? [index]
          : [],
      );
      return columns.length
        ? [
            {
              label: longName(parameter.name),
              critical: parameter.critical,
              columns,
            },
          ]
        : [];
    });
    const cross = group.filter(
      (ticket) => ticket.date && monthOfDate(ticket.date) !== ticket.month,
    );
    const footer = [
      "Angka kolom = tanggal layanan.",
      ...cross.slice(0, 2).map((ticket) => {
        const period = MONTH[ticket.month];
        return group.find((item) => item.month === ticket.month) === ticket
          ? `Kolom pertama ${period} = ${dateLabel(ticket.date)}.`
          : `${dateLabel(ticket.date)} dinilai pada periode ${period}.`;
      }),
    ].join(" ");
    const notes =
      "Matriks ini memperlihatkan parameter yang berulang dari tiket ke tiket. " +
      parameters
        .slice(0, 3)
        .map(
          ({ name }) =>
            `${longName(name)} muncul di ${
              tickets.filter((ticket) =>
                ticket.findings.some((finding) => finding.parameter === name),
              ).length
            } tiket.`,
        )
        .join(" ");
    return chunks(rows, 16).map((page) => ({
      kind: "matrix",
      title: "Temuan audit per tiket",
      lede: "Setiap kolom satu tiket, diurutkan per periode audit lalu tanggal layanan.",
      months,
      rows: page,
      days: group.map((ticket) =>
        ticket.date ? String(Number(ticket.date.slice(8, 10))) : "–",
      ),
      footer,
      notes,
    }));
  });
}

interface TicketPage {
  months: number[];
  title: string;
  tickets: SlideTicket[];
}

function paginateTickets(tickets: SlideTicket[], year: number): TicketPage[] {
  const pages: TicketPage[] = [];
  const periods = [...groupByPeriod(tickets)];
  periods.forEach(([month, items], groupIndex) => {
    const count = items.reduce((sum, item) => sum + item.findings.length, 0);
    const parts =
      items.length <= 11
        ? [items]
        : chunks(items, Math.ceil(items.length / Math.ceil(items.length / 9)));
    const lastPage = pages.at(-1);
    if (
      groupIndex === periods.length - 1 &&
      lastPage &&
      items.length <= 2 &&
      lastPage.tickets.length + items.length <= 10
    ) {
      lastPage.tickets.push(...items);
      lastPage.months.push(month);
      lastPage.title =
        lastPage.title.split(" · ")[0].replace(` ${year}`, "") +
        ` dan ${MONTH[month]} ${year}`;
      return;
    }
    parts.forEach((part, index) => {
      const suffix = parts.length > 1 ? ` (${index + 1}/${parts.length})` : "";
      pages.push({
        months: [month],
        title: `Tiket ${MONTH[month]} ${year}${suffix} · ${items.length} tiket, ${count} temuan`,
        tickets: part,
      });
    });
  });
  return pages;
}

export function buildServiceHoursSlide({
  scores,
  tickets,
}: SlideData): AgentReportSlide {
  const buckets = ["pagi", "siang", "sore", "luar"] as const;
  return {
    kind: "serviceHours",
    title: "Jam layanan pada tiket dengan ketidaksesuaian",
    lede: buckets
      .slice(0, 3)
      .map(
        (key) =>
          `${SIDAK_JAM_BUCKETS[key].label} ${SIDAK_JAM_BUCKETS[key].range}`,
      )
      .join(" · "),
    table: {
      headers: [
        "Bulan",
        ...buckets.map((key) => SIDAK_JAM_BUCKETS[key].label),
        "Tanpa jam",
      ],
      rows: scores.map(({ month }) => {
        const counts = { pagi: 0, siang: 0, sore: 0, luar: 0, missing: 0 };
        for (const ticket of tickets) {
          if (ticket.month === month) {
            counts[ticket.time ? classifyJam(ticket.time) : "missing"]++;
          }
        }
        return [
          MONTH_SHORT[month],
          ...buckets.map((key) => String(counts[key])),
          String(counts.missing),
        ];
      }),
    },
    footer:
      "Jumlah tiket dengan ketidaksesuaian per bulan audit · jam layanan dalam WIB",
    notes:
      "Satu tiket dihitung sekali berdasarkan jam layanan yang tercatat. Tanpa jam berarti jam layanan belum tercatat.",
  };
}

export function buildTicketSlides(
  data: SlideData,
  year: number,
  openMonth: number | null,
  fetched: string,
  service: ServiceType,
): AgentReportSlide[] {
  const showDuration = service === "call";
  const order = new Map(
    data.parameters.map(({ name }, index) => [name, index]),
  );
  return paginateTickets(data.tickets, year).map((page) => {
    const cross = page.tickets.find(
      (ticket) => ticket.date && monthOfDate(ticket.date) !== ticket.month,
    );
    const footer = [
      `* parameter kritis · tanggal = tanggal layanan · ${showDuration ? "durasi menit:detik" : "jam layanan WIB"}`,
      ...(cross
        ? [
            `tiket ${dateLabel(cross.date)} dinilai pada periode ${MONTH[cross.month]}`,
          ]
        : []),
      ...(openMonth && page.months.includes(openMonth)
        ? [`${MONTH[openMonth]} masih berjalan (data per ${fetched})`]
        : []),
    ].join(" · ");
    const rows = page.tickets.map((ticket) => {
      const critical = ticket.findings.filter(
        (finding) => finding.critical,
      ).length;
      const names = [...ticket.findings]
        .sort(
          (a, b) =>
            Number(b.critical) - Number(a.critical) ||
            (order.get(a.parameter) ?? 0) - (order.get(b.parameter) ?? 0),
        )
        .map(
          (finding) =>
            shortName(finding.parameter) + (finding.critical ? "*" : ""),
        );
      return [
        dateLabel(ticket.date),
        ticket.number,
        showDuration ? mmss(ticket.seconds) : (ticket.time?.slice(0, 5) ?? "–"),
        String(ticket.findings.length),
        critical ? String(critical) : "–",
        capitalize(names.join(", ")),
      ];
    });
    return {
      kind: "tickets",
      title: page.title,
      footer,
      table: {
        headers: [
          "Tgl layanan",
          "No. tiket",
          showDuration ? "Durasi" : "Jam layanan",
          "Temuan",
          "Kritis",
          "Parameter",
        ],
        rows,
      },
      notes: `${page.tickets.length} tiket di slide ini. Tanda bintang = parameter kritis.`,
    };
  });
}
