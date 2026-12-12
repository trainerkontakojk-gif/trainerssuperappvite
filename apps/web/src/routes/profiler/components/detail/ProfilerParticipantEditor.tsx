import React, { useEffect, useId, useReducer, useRef, useState } from "react";
import { pageTitleClass } from "@/components/ui/page-header";
import { FolderInput, Loader2, Trash2, Upload } from "lucide-react";
import type { ProfilerNikDuplicate, ProfilerPeserta } from "@trainers/types";
import { labelJabatan } from "@trainers/types";
import { profilerApi } from "../../../../lib/profilerService";
import { notify } from "../../../../lib/toast";
import {
  DEFAULT_PHOTO_FRAME,
  getPhotoFrame,
  getPhotoImageStyle,
  normalizePhotoFrame,
  setPhotoFrame,
  markPhotoFrameAsSaved,
  type PhotoFrame,
} from "../../../../lib/photo-frame";
import { Button } from "../../../../components/ui/button";
import { Input } from "../../../../components/ui/input";
import { Label } from "../../../../components/ui/label";
import { Textarea } from "../../../../components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "../../../../components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";

const NIK_DEBOUNCE_MS = 400;

/** Kolom yang diubah lewat form ini; foto dan bingkai disimpan sendiri. */
const EDITABLE_KEYS = [
  "nama",
  "tim",
  "jabatan",
  "nik_ojk",
  "bergabung_date",
  "email_ojk",
  "no_telepon",
  "no_telepon_darurat",
  "nama_kontak_darurat",
  "hubungan_kontak_darurat",
  "tgl_lahir",
  "jenis_kelamin",
  "agama",
  "status_perkawinan",
  "pendidikan",
  "pengalaman_cc",
  "nama_lembaga",
  "jurusan",
  "previous_company",
  "no_ktp",
  "no_npwp",
  "status_tempat_tinggal",
  "nama_bank",
  "nomor_rekening",
  "alamat_tinggal",
  "catatan_tambahan",
  "keterangan",
] as const satisfies readonly (keyof ProfilerPeserta)[];

const SECTIONS = [
  { id: "edit-profil", title: "Profil & foto" },
  { id: "edit-kontak", title: "Kontak & karier" },
  { id: "edit-pribadi", title: "Pribadi & latar belakang" },
  { id: "edit-sensitif", title: "Data sensitif" },
  { id: "edit-catatan", title: "Catatan" },
] as const;

const options = (values: string[]) =>
  values.map((value) => ({ value, label: value }));

function Field({
  label,
  htmlFor,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`grid min-w-0 content-start gap-1.5 ${className ?? ""}`}>
      <Label htmlFor={htmlFor} className="text-caption font-medium text-fg2">
        {label}
      </Label>
      {children}
    </div>
  );
}

function SelectField({
  id,
  label,
  value,
  items,
  onChange,
  allowEmpty = true,
}: {
  id: string;
  label: string;
  value?: string | null;
  items: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  allowEmpty?: boolean;
}) {
  return (
    <Field label={label} htmlFor={id}>
      <Select
        items={items}
        value={value || null}
        onValueChange={(nextValue) => {
          if (nextValue === "__empty__") onChange("");
          else if (nextValue) onChange(nextValue);
        }}
      >
        <SelectTrigger id={id} className="min-h-10 w-full bg-background">
          <SelectValue placeholder="Pilih" />
        </SelectTrigger>
        <SelectContent align="start">
          <SelectGroup>
            {allowEmpty ? (
              <SelectItem value="__empty__">Pilih</SelectItem>
            ) : null}
            {items.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="flex scroll-mt-24 flex-col gap-4 p-5 sm:p-6"
    >
      <h2
        id={`${id}-title`}
        className="font-outfit text-h3 font-semibold tracking-tight text-foreground"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

type NikState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "clear" }
  | { status: "duplicate"; matches: ProfilerNikDuplicate[] }
  | { status: "failed" };

type DeleteState =
  | { status: "closed" }
  | { status: "confirming" }
  | { status: "deleting" }
  | { status: "failed"; message: string };

type DeleteEvent =
  | { type: "open" }
  | { type: "close" }
  | { type: "start" }
  | { type: "fail"; message: string };

/** Satu-satunya tempat transisi dialog hapus. */
function deleteReducer(state: DeleteState, event: DeleteEvent): DeleteState {
  switch (event.type) {
    case "open":
      return state.status === "closed" ? { status: "confirming" } : state;
    case "close":
      return state.status === "deleting" ? state : { status: "closed" };
    case "start":
      return state.status === "confirming" || state.status === "failed"
        ? { status: "deleting" }
        : state;
    case "fail":
      return state.status === "deleting"
        ? { status: "failed", message: event.message }
        : state;
  }
}

interface ProfilerParticipantEditorProps {
  peserta: ProfilerPeserta;
  timList: string[];
  /** Tahun folder peserta, untuk cek NIK OJK ganda di tahun yang sama. */
  yearId: string | null;
  folderPath: string;
  /** "Tim › Folder" untuk nama folder hasil cek NIK. */
  pathOf: (batchName: string) => string;
  onMove: () => void;
  onClose: () => void;
  onSaved: (updated: ProfilerPeserta) => void;
  onDeleted: (id: string) => void;
  onFrameUpdated: (id: string, frame: PhotoFrame) => void;
  onPhotoUpdated: (id: string, fotoUrl: string) => void;
}

/**
 * Edit peserta dalam satu halaman: semua bagian terlihat, navigasi bagian di
 * kiri, bilah simpan menempel di bawah. Hanya dirender untuk penulis.
 * `onClose` kembali ke profil; `onDeleted` kembali ke daftar.
 */
export const ProfilerParticipantEditor: React.FC<
  ProfilerParticipantEditorProps
> = ({
  peserta,
  timList,
  yearId,
  folderPath,
  pathOf,
  onMove,
  onClose,
  onSaved,
  onDeleted,
  onFrameUpdated,
  onPhotoUpdated,
}) => {
  const [form, setForm] = useState<ProfilerPeserta>({ ...peserta });
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState(false);
  const [fotoPreview, setFotoPreview] = useState(peserta.foto_url || "");
  const [uploadingFoto, setUploadingFoto] = useState(false);
  const [photoFrame, setPhotoFrameState] =
    useState<PhotoFrame>(DEFAULT_PHOTO_FRAME);
  const [nik, setNik] = useState<NikState>({ status: "idle" });
  const [deletion, dispatchDelete] = useReducer(deleteReducer, {
    status: "closed",
  });
  const frameSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingFrameRef = useRef<PhotoFrame | null>(null);
  const fotoInputRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const nikMessageId = useId();
  const nameErrorId = useId();

  useEffect(() => {
    setPhotoFrameState(getPhotoFrame(peserta.id, peserta.photo_frame));
  }, [peserta.id, peserta.photo_frame]);

  useEffect(
    () => () => {
      if (frameSaveTimerRef.current) clearTimeout(frameSaveTimerRef.current);
    },
    [],
  );

  const nikValue = (form.nik_ojk ?? "").trim();
  useEffect(() => {
    if (!nikValue || !yearId) {
      setNik({ status: "idle" });
      return;
    }
    let cancelled = false;
    setNik({ status: "checking" });
    const timer = window.setTimeout(() => {
      profilerApi
        .checkNik({ nik: nikValue, yearId, excludeId: peserta.id })
        .then(({ matches }) => {
          if (cancelled) return;
          setNik(
            matches.length > 0
              ? { status: "duplicate", matches }
              : { status: "clear" },
          );
        })
        .catch(() => {
          if (!cancelled) setNik({ status: "failed" });
        });
    }, NIK_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [nikValue, yearId, peserta.id]);

  const flushPendingFrameSave = async () => {
    if (frameSaveTimerRef.current) {
      clearTimeout(frameSaveTimerRef.current);
      frameSaveTimerRef.current = null;
    }
    if (pendingFrameRef.current && form.id) {
      const frameToSave = pendingFrameRef.current;
      pendingFrameRef.current = null;
      try {
        await profilerApi.updatePeserta(form.id, { photo_frame: frameToSave });
        markPhotoFrameAsSaved(form.id, frameToSave);
      } catch (error) {
        console.error("Gagal flush frame foto ke server", error);
      }
    }
  };

  const set = <K extends keyof ProfilerPeserta>(
    key: K,
    value: ProfilerPeserta[K],
  ) => setForm((previous) => ({ ...previous, [key]: value }));

  const text = (key: (typeof EDITABLE_KEYS)[number]) => ({
    value: (form[key] as string | null | undefined) ?? "",
    onChange: (
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => set(key, event.target.value),
  });

  const changedCount = EDITABLE_KEYS.filter(
    (key) => (form[key] ?? "") !== (peserta[key] ?? ""),
  ).length;

  const updateFrame = (next: Partial<PhotoFrame>) => {
    if (!form.id) return;
    const normalized = normalizePhotoFrame({ ...photoFrame, ...next });
    setPhotoFrameState(normalized);
    setPhotoFrame(form.id, normalized);
    setForm((previous) => ({ ...previous, photo_frame: normalized }));
    onFrameUpdated(form.id, normalized);
    pendingFrameRef.current = normalized;
    if (frameSaveTimerRef.current) clearTimeout(frameSaveTimerRef.current);
    frameSaveTimerRef.current = setTimeout(async () => {
      if (!pendingFrameRef.current || !form.id) return;
      const frameToSave = pendingFrameRef.current;
      pendingFrameRef.current = null;
      try {
        await profilerApi.updatePeserta(form.id, { photo_frame: frameToSave });
        markPhotoFrameAsSaved(form.id, frameToSave);
      } catch (error) {
        console.error("Gagal sinkronisasi frame foto ke server", error);
      }
    }, 800);
  };

  const handleClose = async () => {
    await flushPendingFrameSave();
    onClose();
  };

  const handleFoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !form.id) return;
    const previousPreview = fotoPreview;
    const localPreview = URL.createObjectURL(file);
    setFotoPreview(localPreview);
    setUploadingFoto(true);
    try {
      const url = await profilerApi.uploadFoto(file, form.id);
      await profilerApi.updatePeserta(form.id, { foto_url: url });
      setFotoPreview(url);
      setForm((previous) => ({ ...previous, foto_url: url }));
      onPhotoUpdated(form.id, url);
    } catch (error) {
      setFotoPreview(previousPreview);
      notify.error(
        "Gagal upload foto: " +
          (error instanceof Error ? error.message : "coba lagi"),
      );
    } finally {
      URL.revokeObjectURL(localPreview);
      event.target.value = "";
      setUploadingFoto(false);
    }
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.nama?.trim()) {
      setNameError(true);
      nameRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      await flushPendingFrameSave();
      await profilerApi.updatePeserta(form.id!, form);
      onSaved(form);
      onClose();
      notify.success("Data peserta berhasil disimpan");
    } catch (error) {
      notify.error(
        "Gagal simpan: " +
          (error instanceof Error ? error.message : "coba lagi"),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!form.id) return;
    dispatchDelete({ type: "start" });
    try {
      await profilerApi.deletePeserta(form.id);
    } catch (error) {
      dispatchDelete({
        type: "fail",
        message: `Peserta belum terhapus: ${
          error instanceof Error ? error.message : "coba lagi"
        }`,
      });
      return;
    }
    dispatchDelete({ type: "close" });
    onDeleted(form.id);
    notify.success(`${form.nama} dihapus`);
  };

  const jabatanOptions = Object.entries(labelJabatan).map(([value, label]) => ({
    value,
    label,
  }));
  const displayName = peserta.nama || "peserta";
  const nikMessage =
    nik.status === "duplicate"
      ? `NIK OJK ini juga dipakai ${nik.matches
          .map((match) => `${match.nama} (${pathOf(match.batch_name)})`)
          .join(", ")} di tahun yang sama.`
      : nik.status === "failed"
        ? "NIK OJK belum bisa dicek. Periksa sendiri sebelum menyimpan."
        : null;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <h1 className={`${pageTitleClass} min-w-0 break-words`}>
        Edit {displayName}
      </h1>

      <div className="grid items-start gap-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-8">
        <nav
          aria-label="Bagian formulir"
          className="max-lg:hidden lg:sticky lg:top-4"
        >
          <ul className="flex flex-col gap-0.5">
            {SECTIONS.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="flex min-h-10 items-center rounded-lg px-3 text-label text-fg2 outline-none hover:bg-surface-sunken hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-col gap-6">
          <form
            onSubmit={handleSave}
            noValidate
            className="min-w-0 rounded-xl border border-border bg-surface-elevated"
          >
            <div className="divide-y divide-border">
              <Section id="edit-profil" title="Profil & foto">
                <div className="flex flex-wrap items-start gap-6">
                  <div className="flex w-full flex-col items-center gap-3 sm:w-44">
                    <div className="grid size-28 place-items-center overflow-hidden rounded-full border border-module-profiler/20 bg-module-profiler-bg">
                      {uploadingFoto ? (
                        <Loader2
                          className="size-7 animate-spin text-module-profiler"
                          aria-label="Mengunggah foto"
                        />
                      ) : fotoPreview ? (
                        <img
                          src={fotoPreview}
                          alt="Foto peserta"
                          className="h-full w-full object-cover"
                          style={getPhotoImageStyle(photoFrame)}
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="font-outfit text-h1 font-bold text-module-profiler"
                        >
                          {peserta.nama?.charAt(0)?.toUpperCase() || "?"}
                        </span>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-10"
                      onClick={() => fotoInputRef.current?.click()}
                      disabled={uploadingFoto}
                    >
                      <Upload data-icon="inline-start" aria-hidden="true" />
                      Ganti foto
                    </Button>
                    <input
                      ref={fotoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleFoto}
                      className="sr-only"
                      tabIndex={-1}
                      aria-hidden="true"
                      disabled={uploadingFoto}
                    />
                    <fieldset className="grid w-full gap-2">
                      <legend className="mb-1 text-caption font-medium text-fg2">
                        Bingkai foto
                      </legend>
                      {(
                        [
                          ["photo-x", "Posisi X", "x", 0, 100, 1],
                          ["photo-y", "Posisi Y", "y", 0, 100, 1],
                          ["photo-zoom", "Zoom", "zoom", 1, 3, 0.05],
                        ] as const
                      ).map(([id, label, key, min, max, step]) => (
                        <label
                          key={id}
                          htmlFor={id}
                          className="grid gap-1 text-caption text-fg2"
                        >
                          <span className="flex justify-between">
                            {label}
                            <span className="font-mono tabular-nums">
                              {key === "zoom"
                                ? `${photoFrame.zoom.toFixed(2)}x`
                                : `${Math.round(photoFrame[key])}%`}
                            </span>
                          </span>
                          <input
                            id={id}
                            type="range"
                            min={min}
                            max={max}
                            step={step}
                            value={photoFrame[key]}
                            onChange={(event) =>
                              updateFrame({ [key]: Number(event.target.value) })
                            }
                            className="w-full accent-foreground"
                          />
                        </label>
                      ))}
                    </fieldset>
                  </div>

                  <div className="grid min-w-0 flex-[1_1_20rem] gap-4 sm:grid-cols-2">
                    <Field
                      label="Nama lengkap *"
                      htmlFor="edit-nama"
                      className="sm:col-span-2"
                    >
                      <Input
                        ref={nameRef}
                        id="edit-nama"
                        className="min-h-10"
                        aria-invalid={nameError || undefined}
                        aria-describedby={nameError ? nameErrorId : undefined}
                        {...text("nama")}
                        onChange={(event) => {
                          setNameError(false);
                          set("nama", event.target.value);
                        }}
                      />
                      {nameError ? (
                        <p id={nameErrorId} className="text-caption text-destructive-text">
                          Nama wajib diisi.
                        </p>
                      ) : null}
                    </Field>
                    <SelectField
                      id="edit-tim"
                      label="Tim terdaftar"
                      value={form.tim}
                      items={options(timList)}
                      onChange={(value) => set("tim", value)}
                      allowEmpty={false}
                    />
                    <SelectField
                      id="edit-jabatan"
                      label="Level jabatan"
                      value={form.jabatan}
                      items={jabatanOptions}
                      onChange={(value) => set("jabatan", value)}
                      allowEmpty={false}
                    />
                    <div className="grid min-w-0 gap-1.5 sm:col-span-2">
                      <span className="text-caption font-medium text-fg2">
                        Folder
                      </span>
                      <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-sunken py-1 pr-1 pl-3">
                        <span className="min-w-0 break-words">
                          {folderPath}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          className="min-h-9"
                          onClick={onMove}
                          disabled={changedCount > 0}
                          aria-describedby={
                            changedCount > 0 ? "edit-move-hint" : undefined
                          }
                        >
                          <FolderInput
                            data-icon="inline-start"
                            aria-hidden="true"
                          />
                          Pindah folder
                        </Button>
                      </div>
                      {changedCount > 0 ? (
                        <p id="edit-move-hint" className="text-caption text-fg2">
                          Simpan atau batalkan perubahan dulu sebelum pindah
                          folder.
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>
              </Section>

              <Section id="edit-kontak" title="Kontak & karier">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="NIK OJK" htmlFor="edit-nik">
                    <Input
                      id="edit-nik"
                      inputMode="numeric"
                      autoComplete="off"
                      className="min-h-10 font-mono"
                      aria-describedby={nikMessage ? nikMessageId : undefined}
                      {...text("nik_ojk")}
                    />
                    <p
                      id={nikMessageId}
                      aria-live="polite"
                      className={
                        nik.status === "duplicate"
                          ? "text-caption text-warning"
                          : "text-caption text-fg2"
                      }
                    >
                      {nikMessage}
                    </p>
                  </Field>
                  <Field label="Bergabung di 157" htmlFor="edit-bergabung">
                    <Input
                      id="edit-bergabung"
                      type="date"
                      className="min-h-10"
                      {...text("bergabung_date")}
                    />
                  </Field>
                  <Field
                    label="Email OJK"
                    htmlFor="edit-email"
                    className="sm:col-span-2"
                  >
                    <Input
                      id="edit-email"
                      type="email"
                      autoComplete="off"
                      className="min-h-10"
                      {...text("email_ojk")}
                    />
                  </Field>
                  <Field label="No. telepon aktif" htmlFor="edit-phone">
                    <Input
                      id="edit-phone"
                      type="tel"
                      className="min-h-10"
                      {...text("no_telepon")}
                    />
                  </Field>
                  <Field
                    label="No. telepon darurat"
                    htmlFor="edit-emergency-phone"
                  >
                    <Input
                      id="edit-emergency-phone"
                      type="tel"
                      className="min-h-10"
                      {...text("no_telepon_darurat")}
                    />
                  </Field>
                  <Field
                    label="Nama kontak darurat"
                    htmlFor="edit-emergency-name"
                  >
                    <Input
                      id="edit-emergency-name"
                      className="min-h-10"
                      {...text("nama_kontak_darurat")}
                    />
                  </Field>
                  <SelectField
                    id="edit-emergency-relation"
                    label="Hubungan kontak darurat"
                    value={form.hubungan_kontak_darurat}
                    items={options(["Orang Tua", "Saudara", "Pasangan", "Teman"])}
                    onChange={(value) => set("hubungan_kontak_darurat", value)}
                  />
                </div>
              </Section>

              <Section id="edit-pribadi" title="Pribadi & latar belakang">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <Field label="Tanggal lahir" htmlFor="edit-birth">
                    <Input
                      id="edit-birth"
                      type="date"
                      className="min-h-10"
                      {...text("tgl_lahir")}
                    />
                  </Field>
                  <SelectField
                    id="edit-gender"
                    label="Jenis kelamin"
                    value={form.jenis_kelamin}
                    items={options(["Laki-laki", "Perempuan"])}
                    onChange={(value) => set("jenis_kelamin", value)}
                  />
                  <SelectField
                    id="edit-religion"
                    label="Agama"
                    value={form.agama}
                    items={options([
                      "Islam",
                      "Kristen",
                      "Katolik",
                      "Hindu",
                      "Buddha",
                      "Konghucu",
                    ])}
                    onChange={(value) => set("agama", value)}
                  />
                  <SelectField
                    id="edit-marital"
                    label="Status perkawinan"
                    value={form.status_perkawinan}
                    items={options(["Belum Menikah", "Menikah", "Cerai"])}
                    onChange={(value) => set("status_perkawinan", value)}
                  />
                  <SelectField
                    id="edit-education"
                    label="Pendidikan"
                    value={form.pendidikan}
                    items={options(["SMA", "D3", "S1", "S2", "S3"])}
                    onChange={(value) => set("pendidikan", value)}
                  />
                  <SelectField
                    id="edit-cc"
                    label="Pengalaman contact center"
                    value={form.pengalaman_cc}
                    items={options(["Pernah", "Tidak Pernah"])}
                    onChange={(value) => set("pengalaman_cc", value)}
                  />
                  <Field label="Lembaga pendidikan" htmlFor="edit-institution">
                    <Input
                      id="edit-institution"
                      className="min-h-10"
                      {...text("nama_lembaga")}
                    />
                  </Field>
                  <Field label="Jurusan" htmlFor="edit-major">
                    <Input
                      id="edit-major"
                      className="min-h-10"
                      {...text("jurusan")}
                    />
                  </Field>
                  <Field label="Perusahaan sebelumnya" htmlFor="edit-company">
                    <Input
                      id="edit-company"
                      className="min-h-10"
                      placeholder="Kosongkan bila tidak ada"
                      {...text("previous_company")}
                    />
                  </Field>
                </div>
              </Section>

              <Section id="edit-sensitif" title="Data sensitif">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <Field label="No. KTP" htmlFor="edit-ktp">
                    <Input
                      id="edit-ktp"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={16}
                      className="min-h-10 font-mono"
                      {...text("no_ktp")}
                    />
                  </Field>
                  <Field label="No. NPWP" htmlFor="edit-npwp">
                    <Input
                      id="edit-npwp"
                      autoComplete="off"
                      className="min-h-10 font-mono"
                      {...text("no_npwp")}
                    />
                  </Field>
                  <SelectField
                    id="edit-housing"
                    label="Status tempat tinggal"
                    value={form.status_tempat_tinggal}
                    items={options([
                      "Milik Sendiri",
                      "Milik Orang Tua",
                      "Kost/Sewa",
                      "Lainnya",
                    ])}
                    onChange={(value) => set("status_tempat_tinggal", value)}
                  />
                  <Field label="Nama bank" htmlFor="edit-bank">
                    <Input
                      id="edit-bank"
                      className="min-h-10"
                      {...text("nama_bank")}
                    />
                  </Field>
                  <Field label="Nomor rekening" htmlFor="edit-account">
                    <Input
                      id="edit-account"
                      inputMode="numeric"
                      autoComplete="off"
                      className="min-h-10 font-mono"
                      {...text("nomor_rekening")}
                    />
                  </Field>
                  <Field
                    label="Alamat tinggal"
                    htmlFor="edit-address"
                    className="sm:col-span-2 xl:col-span-3"
                  >
                    <Textarea
                      id="edit-address"
                      rows={2}
                      {...text("alamat_tinggal")}
                    />
                  </Field>
                </div>
              </Section>

              <Section id="edit-catatan" title="Catatan">
                <div className="grid gap-4">
                  <Field label="Catatan tambahan" htmlFor="edit-notes">
                    <Textarea
                      id="edit-notes"
                      rows={4}
                      placeholder="Prestasi, bakat, hobi, atau hal unik lainnya"
                      {...text("catatan_tambahan")}
                    />
                  </Field>
                  <Field label="Keterangan admin" htmlFor="edit-description">
                    <Textarea
                      id="edit-description"
                      rows={3}
                      placeholder="Catatan umum atau administratif"
                      {...text("keterangan")}
                    />
                  </Field>
                </div>
              </Section>
            </div>

            <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-b-xl border-t border-border bg-surface-sunken/95 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:px-6">
              <p role="status" className="text-label text-fg2">
                {changedCount === 0
                  ? "Belum ada perubahan"
                  : `${changedCount} perubahan belum disimpan`}
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={() => void handleClose()}
                >
                  Batal
                </Button>
                <Button type="submit" className="min-h-[44px]" disabled={saving}>
                  {saving ? (
                    <Loader2
                      data-icon="inline-start"
                      className="animate-spin"
                      aria-hidden="true"
                    />
                  ) : null}
                  {saving ? "Menyimpan…" : "Simpan perubahan"}
                </Button>
              </div>
            </div>
          </form>

          <section
            aria-labelledby="edit-hapus-title"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-surface-elevated p-5 sm:px-6"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2
                id="edit-hapus-title"
                className="text-label font-semibold text-foreground"
              >
                Hapus peserta
              </h2>
              <p className="text-label text-fg2">
                Menghapus {displayName} dari folder ini beserta fotonya. Akun
                aplikasi tidak ikut terhapus.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px] border-destructive/50 text-destructive-text hover:bg-destructive/10 hover:text-destructive-text"
              onClick={() => dispatchDelete({ type: "open" })}
            >
              <Trash2 data-icon="inline-start" aria-hidden="true" />
              Hapus peserta…
            </Button>
          </section>
        </div>
      </div>

      <Dialog
        open={deletion.status !== "closed"}
        onOpenChange={(open) => {
          if (!open) dispatchDelete({ type: "close" });
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogTitle>Hapus {displayName}?</DialogTitle>
          <DialogDescription>
            Data dan foto {displayName} dihapus dari {folderPath} dan tidak bisa
            dikembalikan. Akun aplikasi tidak ikut terhapus.
          </DialogDescription>
          {deletion.status === "failed" ? (
            <p role="alert" className="text-label text-destructive-text">
              {deletion.message}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              disabled={deletion.status === "deleting"}
              onClick={() => dispatchDelete({ type: "close" })}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-[44px]"
              disabled={deletion.status === "deleting"}
              onClick={() => void handleDelete()}
            >
              {deletion.status === "deleting" ? (
                <Loader2
                  data-icon="inline-start"
                  className="animate-spin"
                  aria-hidden="true"
                />
              ) : null}
              Hapus peserta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
