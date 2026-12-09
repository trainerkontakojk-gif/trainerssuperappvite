import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type {
  ProfilerFolder,
  ProfilerPeserta,
  ProfilerYear,
} from "@trainers/types";
import {
  can,
  labelJabatan,
  normalizeRole,
  type LinkedAccountSummary,
} from "@trainers/types";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  FolderInput,
  GalleryHorizontal,
  Pencil,
} from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";

import { getPhotoFrame, getPhotoImageStyle } from "../../../../lib/photo-frame";
import { profilerApi } from "../../../../lib/profilerService";
import { notify } from "../../../../lib/toast";
import { fetchApi } from "../../../../hooks/useApi";
import { useAuthStore } from "../../../../store/authStore";
import {
  STATUS_PRESENTATION,
  normalizeStatus,
  roleLabel,
} from "../../../dashboard/users-format";
import { getDaysUntilBirthday } from "../../utils/birthday";
import {
  formatTanggal,
  hitungMasaDinas,
  hitungUsia,
} from "../../utils/profilerFormatters";
import { MoveFolderModal } from "../table/MoveFolderModal";
import { ProfilerParticipantEditor } from "./ProfilerParticipantEditor";

const DEFAULT_TIMS = ["Telepon", "Chat", "Email"];

const FOCUS =
  "rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

interface ProfilerParticipantDetailProps {
  batchName: string;
  peserta: ProfilerPeserta[];
  participant: ProfilerPeserta;
  editing: boolean;
  isReadOnly: boolean;
  folders: ProfilerFolder[];
  years: ProfilerYear[];
  /** `null` kembali ke daftar peserta. */
  onNavigate: (
    id: string | null,
    options?: { edit?: boolean; replace?: boolean },
  ) => void;
  onPesertaChange: (next: ProfilerPeserta[]) => void;
  onMoved: (ids: string[], targetFolder: string) => void;
}

/** Tahun, tim induk, dan jalur "Tim › Folder" untuk folder peserta. */
function locate(
  batchName: string,
  folders: ProfilerFolder[],
  years: ProfilerYear[],
) {
  const folder = folders.find((f) => f.name === batchName);
  const team = folder?.parent_id
    ? (folders.find((f) => f.id === folder.parent_id) ?? null)
    : null;
  const year = folder ? years.find((y) => y.id === folder.year_id) : undefined;
  return {
    yearId: folder?.year_id ?? null,
    yearLabel: year?.label ?? null,
    teamName: team?.name ?? null,
    folderPath: team ? `${team.name} › ${batchName}` : batchName,
  };
}

const monthYear = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
};

/** Baris kedua kepala profil: sejak kapan bergabung, masa dinas, usia, ulang tahun. */
function tenureLine(p: ProfilerPeserta) {
  const parts: string[] = [];
  const since = p.bergabung_date ? monthYear(p.bergabung_date) : null;
  if (since && p.bergabung_date) {
    parts.push(
      `Bergabung di 157 sejak ${since}`,
      `masa dinas ${hitungMasaDinas(p.bergabung_date)}`,
    );
  }
  if (p.tgl_lahir) {
    parts.push(`${hitungUsia(p.tgl_lahir)} tahun`);
    const days = getDaysUntilBirthday(p.tgl_lahir);
    if (days === 0) parts.push("ulang tahun hari ini");
    else if (days <= 7) parts.push(`ulang tahun ${days} hari lagi`);
  }
  return parts.join(" · ");
}

/** Profil (lihat) dan edit peserta di area utama workspace. */
export default function ProfilerParticipantDetail({
  batchName,
  peserta,
  participant,
  editing,
  isReadOnly,
  folders,
  years,
  onNavigate,
  onPesertaChange,
  onMoved,
}: ProfilerParticipantDetailProps) {
  const navigate = useNavigate();
  const [timList, setTimList] = useState<string[]>(DEFAULT_TIMS);
  const [showMove, setShowMove] = useState(false);
  const index = peserta.findIndex((p) => p.id === participant.id);
  const previous = index > 0 ? peserta[index - 1] : null;
  const next = index < peserta.length - 1 ? peserta[index + 1] : null;
  const isEditing = editing && !isReadOnly;
  const { yearId, yearLabel, teamName, folderPath } = locate(
    batchName,
    folders,
    years,
  );
  const pathOf = (name: string) => locate(name, folders, years).folderPath;
  const name = participant.nama || "Tanpa nama";

  useEffect(() => {
    if (!isEditing) return;
    profilerApi
      .getTeams()
      .then((teams) => {
        if (teams.length > 0) setTimList(teams.map((team) => team.nama));
      })
      .catch((error) => console.error("Gagal memuat tim", error));
  }, [isEditing]);

  const replaceParticipant = (updated: ProfilerPeserta) =>
    onPesertaChange(
      peserta.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)),
    );

  const role = participant.jabatan
    ? labelJabatan[participant.jabatan] || participant.jabatan
    : null;
  const tenure = tenureLine(participant);

  return (
    <section
      aria-label={`Profil ${participant.nama || "peserta"}`}
      className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-6 lg:p-8"
    >
      <nav aria-label="Lokasi">
        <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[0.875rem] text-fg2">
          <li>
            <Link to="/profiler" className={`hover:text-foreground ${FOCUS}`}>
              KTP / Profiler{yearLabel ? ` ${yearLabel}` : ""}
            </Link>
          </li>
          {teamName ? (
            <li className="flex items-center gap-1.5">
              <span aria-hidden="true">›</span>
              {teamName}
            </li>
          ) : null}
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true">›</span>
            <Link
              to="/profiler"
              search={{ batch: batchName }}
              className={`hover:text-foreground ${FOCUS}`}
            >
              {batchName}
            </Link>
          </li>
          <li className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true">›</span>
            {isEditing ? (
              <Link
                to="/profiler"
                search={{ batch: batchName, participant: participant.id }}
                className={`truncate hover:text-foreground ${FOCUS}`}
              >
                {name}
              </Link>
            ) : (
              <span
                aria-current="page"
                className="truncate font-medium text-foreground"
              >
                {name}
              </span>
            )}
          </li>
          {isEditing ? (
            <li className="flex items-center gap-1.5">
              <span aria-hidden="true">›</span>
              <span aria-current="page" className="font-medium text-foreground">
                Edit
              </span>
            </li>
          ) : null}
        </ol>
      </nav>

      {isEditing ? (
        <ProfilerParticipantEditor
          key={participant.id}
          peserta={participant}
          timList={timList}
          yearId={yearId}
          folderPath={folderPath}
          pathOf={pathOf}
          onMove={() => setShowMove(true)}
          onClose={() =>
            onNavigate(participant.id ?? null, { replace: true })
          }
          onSaved={replaceParticipant}
          onDeleted={(id) => {
            onPesertaChange(peserta.filter((p) => p.id !== id));
            onNavigate(null, { replace: true });
          }}
          onFrameUpdated={(id, frame) =>
            replaceParticipant({
              ...(peserta.find((p) => p.id === id) ?? participant),
              photo_frame: frame,
            })
          }
          onPhotoUpdated={(id, fotoUrl) =>
            replaceParticipant({
              ...(peserta.find((p) => p.id === id) ?? participant),
              foto_url: fotoUrl,
            })
          }
        />
      ) : (
        <>
          <header className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-4 sm:gap-5">
              <Avatar className="!size-20 shrink-0 overflow-hidden rounded-full border border-module-profiler/20 sm:!size-24">
                {participant.foto_url ? (
                  <AvatarImage
                    src={participant.foto_url}
                    alt=""
                    style={getPhotoImageStyle(
                      getPhotoFrame(participant.id, participant.photo_frame),
                    )}
                    referrerPolicy="no-referrer"
                  />
                ) : null}
                <AvatarFallback className="rounded-full bg-module-profiler-bg font-outfit text-2xl font-bold text-module-profiler sm:text-3xl">
                  {participant.nama?.charAt(0)?.toUpperCase() || "?"}
                </AvatarFallback>
              </Avatar>
              <div className="flex min-w-0 flex-col gap-1">
                <h1 className="break-words font-outfit text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  {name}
                </h1>
                <p className="text-fg2">
                  {[role, participant.tim].filter(Boolean).join(" · ")}
                  {participant.nik_ojk ? (
                    <>
                      {role || participant.tim ? " · " : ""}
                      <span>
                        NIK OJK{" "}
                        <span className="font-mono text-[0.93rem] text-foreground tabular-nums">
                          {participant.nik_ojk}
                        </span>
                      </span>
                    </>
                  ) : null}
                </p>
                {tenure ? (
                  <p className="text-[0.875rem] text-fg2">{tenure}</p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {peserta.length > 1 ? (
                <div
                  role="group"
                  aria-label="Peserta lain di folder ini"
                  className="flex items-center rounded-lg border border-border bg-surface-elevated"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    className="size-[44px] rounded-r-none"
                    aria-label="Peserta sebelumnya"
                    disabled={!previous}
                    onClick={() => previous?.id && onNavigate(previous.id)}
                  >
                    <ChevronLeft aria-hidden="true" />
                  </Button>
                  <span className="px-1 text-[0.875rem] text-fg2 tabular-nums">
                    {index + 1} dari {peserta.length}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    className="size-[44px] rounded-l-none"
                    aria-label="Peserta berikutnya"
                    disabled={!next}
                    onClick={() => next?.id && onNavigate(next.id)}
                  >
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </div>
              ) : null}
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={() =>
                  navigate({
                    to: "/profiler",
                    search: {
                      batch: batchName,
                      view: "slide",
                      participant: participant.id,
                    },
                  })
                }
              >
                <GalleryHorizontal
                  data-icon="inline-start"
                  aria-hidden="true"
                />
                Slide
              </Button>
              {!isReadOnly ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px]"
                    onClick={() => setShowMove(true)}
                  >
                    <FolderInput data-icon="inline-start" aria-hidden="true" />
                    Pindah folder
                  </Button>
                  <Button
                    type="button"
                    className="min-h-[44px]"
                    onClick={() =>
                      participant.id &&
                      onNavigate(participant.id, { edit: true })
                    }
                  >
                    <Pencil data-icon="inline-start" aria-hidden="true" />
                    Edit profil
                  </Button>
                </>
              ) : null}
            </div>
          </header>

          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <ProfileFields p={participant} folderPath={folderPath} />
            <aside aria-label="Ringkasan" className="flex flex-col gap-4">
              <SideCard title="Akun aplikasi">
                <p className="text-[0.93rem]">
                  <LinkedAccount participant={participant} />
                </p>
              </SideCard>
              <SideCard title="Kualitas (SIDAK)">
                <p className="text-[0.875rem] text-fg2">
                  Temuan audit dan skor agent ini ada di modul SIDAK.
                </p>
                {participant.id ? (
                  <Link
                    to="/sidak/agents/$id"
                    params={{ id: participant.id }}
                    className={buttonVariants({
                      variant: "outline",
                      className: "min-h-[44px]",
                    })}
                  >
                    <Activity data-icon="inline-start" aria-hidden="true" />
                    Buka Analisis QA
                  </Link>
                ) : null}
              </SideCard>
              <SideCard title="Catatan">
                <NoteRows p={participant} />
              </SideCard>
            </aside>
          </div>
        </>
      )}

      {showMove && participant.id ? (
        <MoveFolderModal
          selectedIds={[participant.id]}
          currentBatch={batchName}
          folders={folders}
          years={years}
          onClose={() => setShowMove(false)}
          onMoved={(ids, target) => {
            onMoved(ids, target);
            onNavigate(null);
            notify.success(`${participant.nama} dipindahkan ke ${target}`);
          }}
        />
      ) : null}
    </section>
  );
}

function SideCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-surface-elevated p-5">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {children}
      </div>
    </section>
  );
}

function NoteRows({ p }: { p: ProfilerPeserta }) {
  if (!p.catatan_tambahan && !p.keterangan) {
    return <p className="text-[0.875rem] text-fg2">Belum ada catatan.</p>;
  }
  return (
    <dl className="flex flex-col gap-3">
      {p.catatan_tambahan ? (
        <div>
          <dt className="text-xs text-fg2">Catatan tambahan</dt>
          <dd className="whitespace-pre-line break-words text-[0.93rem]">
            {p.catatan_tambahan}
          </dd>
        </div>
      ) : null}
      {p.keterangan ? (
        <div>
          <dt className="text-xs text-fg2">Keterangan admin</dt>
          <dd className="whitespace-pre-line break-words text-[0.93rem]">
            {p.keterangan}
          </dd>
        </div>
      ) : null}
    </dl>
  );
}

/** The app account linked to this participant (set on the user page). */
function LinkedAccount({ participant }: { participant: ProfilerPeserta }) {
  const canOpenUser = can(
    normalizeRole(useAuthStore((s) => s.profile?.role)),
    "admin.users",
  );
  const [account, setAccount] = useState<
    LinkedAccountSummary | null | "error"
  >(null);

  useEffect(() => {
    setAccount(null);
    if (!participant.akun_id) return;
    let cancelled = false;
    fetchApi<LinkedAccountSummary | null>(
      `/profiler/peserta/${participant.id}/account`,
    )
      .then((data) => !cancelled && setAccount(data))
      .catch(() => !cancelled && setAccount("error"));
    return () => {
      cancelled = true;
    };
  }, [participant.id, participant.akun_id]);

  if (!participant.akun_id) return <>Belum tertaut</>;
  if (account === "error") return <>Gagal memuat akun</>;
  if (!account) return <>…</>;
  const meta = ` · ${roleLabel(account.role)} · ${STATUS_PRESENTATION[normalizeStatus(account.status)].label}`;
  return (
    <>
      {canOpenUser ? (
        <Link
          to="/dashboard/users/$id"
          params={{ id: account.id }}
          className="font-medium break-all underline-offset-4 hover:underline"
        >
          {account.email}
        </Link>
      ) : (
        <span className="break-all">{account.email}</span>
      )}
      <span className="text-fg2">{meta}</span>
    </>
  );
}

type Field = {
  label: string;
  value: ReactNode;
  mono?: boolean;
  wide?: boolean;
};

const joinParts = (...parts: Array<string | null | undefined>) =>
  parts.filter(Boolean).join(" · ") || null;

/**
 * Bagian data profil dalam satu kartu; juga dipakai KTP saya
 * (`routes/profiler/saya.tsx`), yang mengirim `account` dan `showNotes`
 * karena halaman itu tidak punya kolom samping.
 */
export function ProfileFields({
  p,
  folderPath,
  account,
  showNotes = false,
}: {
  p: ProfilerPeserta;
  folderPath?: string;
  account?: ReactNode;
  showNotes?: boolean;
}) {
  const date = (value?: string | null) => (value ? formatTanggal(value) : null);
  const role = p.jabatan ? labelJabatan[p.jabatan] || p.jabatan : null;
  const birth = p.tgl_lahir
    ? `${formatTanggal(p.tgl_lahir)} · ${hitungUsia(p.tgl_lahir)} tahun`
    : null;

  const sections: { title: string; fields: Field[] }[] = [
    {
      title: "Data pekerjaan",
      fields: [
        { label: "Jabatan", value: role },
        { label: "Tim terdaftar", value: p.tim },
        ...(folderPath ? [{ label: "Folder", value: folderPath }] : []),
        { label: "NIK OJK", value: p.nik_ojk, mono: true },
        { label: "Email OJK", value: p.email_ojk },
        ...(account !== undefined
          ? [{ label: "Akun aplikasi", value: account }]
          : []),
        { label: "No. telepon", value: p.no_telepon, mono: true },
        { label: "Bergabung di 157", value: date(p.bergabung_date) },
        {
          label: "Kontak darurat",
          value: joinParts(p.nama_kontak_darurat, p.hubungan_kontak_darurat),
        },
        { label: "Telepon darurat", value: p.no_telepon_darurat, mono: true },
      ],
    },
    {
      title: "Data pribadi",
      fields: [
        { label: "Tanggal lahir", value: birth },
        { label: "Jenis kelamin", value: p.jenis_kelamin },
        { label: "Agama", value: p.agama },
        { label: "Status perkawinan", value: p.status_perkawinan },
        { label: "Pendidikan", value: p.pendidikan },
      ],
    },
    {
      title: "Latar belakang",
      fields: [
        { label: "Lembaga pendidikan", value: p.nama_lembaga },
        { label: "Jurusan", value: p.jurusan },
        { label: "Perusahaan sebelumnya", value: p.previous_company },
        { label: "Pengalaman contact center", value: p.pengalaman_cc },
      ],
    },
    {
      title: "Data sensitif",
      fields: [
        { label: "No. KTP", value: p.no_ktp, mono: true },
        { label: "No. NPWP", value: p.no_npwp, mono: true },
        {
          label: "Rekening",
          value: joinParts(p.nama_bank, p.nomor_rekening),
          mono: true,
        },
        { label: "Status tempat tinggal", value: p.status_tempat_tinggal },
        { label: "Alamat tinggal", value: p.alamat_tinggal, wide: true },
      ],
    },
    ...(showNotes
      ? [
          {
            title: "Catatan",
            fields: [
              {
                label: "Catatan tambahan",
                value: p.catatan_tambahan,
                wide: true,
              },
              { label: "Keterangan admin", value: p.keterangan, wide: true },
            ],
          },
        ]
      : []),
  ];

  return (
    <div className="min-w-0 divide-y divide-border rounded-xl border border-border bg-surface-elevated">
      {sections.map((section) => (
        <section
          key={section.title}
          aria-label={section.title}
          className="flex flex-col gap-4 p-5 sm:p-6"
        >
          <h2 className="font-outfit text-lg font-semibold tracking-tight text-foreground">
            {section.title}
          </h2>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
            {section.fields.map((field) => (
              <div
                key={field.label}
                className={field.wide ? "sm:col-span-2" : undefined}
              >
                <dt className="text-xs text-fg2">{field.label}</dt>
                <dd
                  className={
                    field.mono && field.value
                      ? "font-mono text-[0.93rem] break-all text-foreground tabular-nums"
                      : "whitespace-pre-line break-words text-foreground"
                  }
                >
                  {field.value || "—"}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
