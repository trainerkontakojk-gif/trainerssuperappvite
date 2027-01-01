import { employmentChangeSchema } from "@trainers/types";
import { changeEmployment } from "../services/employment";
import { invalidateSidakTemuanCaches } from "../services/sidak/agent-directory";
import { ScopeUnavailableError } from "../services/access/scope";
import { Hono } from "hono";
import { z } from "zod";
import { User } from "@supabase/supabase-js";
import { getActor, requireCapability } from "../middleware/role";
import * as profilerService from "../services/profiler-service";
import { logActivity } from "../services/activity-log-service";
import { getPesertaAccount } from "../services/admin-user-service";
import { getUserClient } from "./pdkt/route-utils";
import { publicErrorMessage } from "../lib/user-facing-error";
import { withProfilerPhotoUrl, withProfilerPhotoUrls } from "../services/profiler-photo-storage";
import {
  ProfilerPhotoUploadError,
  ProfilerPhotoValidationError,
  uploadProfilerPhoto,
} from "../services/profiler-photo-upload";

type Variables = { user: User; profile: any };

const profiler = new Hono<{ Variables: Variables }>();

profiler.use("*", async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  await next();
});

async function resolveKtpScope(c: any): Promise<string[] | null> {
  const user = c.get("user");
  const profile = c.get("profile");
  return profilerService.getAccessiblePesertaIds(user.id, profile?.role ?? "");
}

/** `?year_id=`: tahun KTP yang dibuka; `undefined` = tahun berjalan. */
function readYearId(c: any) {
  return z.string().uuid().optional().safeParse(c.req.query("year_id"));
}

const INVALID_YEAR = {
  success: false as const,
  error: { code: "VALIDATION_ERROR", message: "Tahun tidak valid" },
};

// ── KTP saya (agent self view) ───────────────────────────
// No client ID or filter: only the row linked to the caller's account.
profiler.get("/me", requireCapability("profiler.self.read"), async (c) => {
  if (Object.keys(c.req.query()).length)
    return c.json(
      {
        success: false as const,
        error: {
          code: "INVALID_INPUT",
          message: "KTP saya tidak menerima filter tambahan.",
        },
      },
      400,
    );
  try {
    const data = await profilerService.getOwnPeserta(getActor(c).id);
    return c.json({
      success: true as const,
      data: data.linked ? { ...data, peserta: await withProfilerPhotoUrl(data.peserta) } : data,
    });
  } catch {
    return c.json(
      {
        success: false as const,
        error: {
          code: "KTP_SELF_UNAVAILABLE",
          message: "Data KTP Anda belum dapat dimuat. Silakan coba lagi.",
        },
      },
      503,
    );
  }
});

profiler.get("/years", requireCapability("profiler.read"), async (c) => {
  const scope = await resolveKtpScope(c);
  const years = await profilerService.getYears(scope);
  return c.json({ success: true, data: years });
});

profiler.post("/years", requireCapability("profiler.write"), async (c) => {
  const body = await c.req.json();
  const parsed = z
    .object({ year: z.number().int().min(2000).max(2100) })
    .safeParse(body);
  if (!parsed.success)
    return c.json(
      {
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Tahun tidak valid" },
      },
      400,
    );
  const year = await profilerService.createYear(parsed.data.year);
  await logActivity({
    user_id: c.get("user").id,
    user_name: c.get("user").email ?? "",
    action: `Membuat Folder Tahun: ${parsed.data.year}`,
    module: "KTP",
    type: "add",
  });
  return c.json({ success: true, data: year }, 201);
});

profiler.delete(
  "/years/:id",
  requireCapability("profiler.write"),
  async (c) => {
    const id = c.req.param("id");
    const user = c.get("user");
    try {
      await profilerService.deleteYear(id);
      await logActivity({
        user_id: user.id,
        user_name: user.email ?? "",
        action: `Menghapus Folder Tahun ID: ${id}`,
        module: "KTP",
        type: "delete",
      });
      return c.json({ success: true, data: null });
    } catch (e: unknown) {
      if (
        e instanceof profilerService.FolderNotEmptyError ||
        e instanceof profilerService.FolderInHistoryError
      )
        return c.json(
          {
            success: false as const,
            error: {
              code:
                e instanceof profilerService.FolderNotEmptyError
                  ? "FOLDER_NOT_EMPTY"
                  : "FOLDER_IN_HISTORY",
              message: publicErrorMessage(
                e,
                "Folder tahun belum dapat dihapus. Coba lagi beberapa saat lagi.",
              ),
            },
          },
          409,
        );
      if (e instanceof profilerService.FolderNotFoundError)
        return c.json(
          {
            success: false as const,
            error: { code: "NOT_FOUND", message: publicErrorMessage(e, "Folder tidak ditemukan.") },
          },
          404,
        );
      throw e;
    }
  },
);

profiler.get("/folders", requireCapability("profiler.read"), async (c) => {
  const scope = await resolveKtpScope(c);
  const folders = await profilerService.getFolders(scope);
  return c.json({ success: true, data: folders });
});

profiler.post("/folders", requireCapability("profiler.write"), async (c) => {
  const body = await c.req.json();
  const parsed = z
    .object({
      name: z.string().min(1),
      year_id: z.string().uuid().optional(),
      parent_id: z.string().uuid().optional(),
    })
    .safeParse(body);
  if (!parsed.success)
    return c.json(
      {
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Data folder tidak valid" },
      },
      400,
    );
  const folder = await profilerService.createFolder(parsed.data);
  await logActivity({
    user_id: c.get("user").id,
    user_name: c.get("user").email ?? "",
    action: `Membuat Folder KTP: ${parsed.data.name}`,
    module: "KTP",
    type: "add",
  });
  return c.json({ success: true, data: folder }, 201);
});

profiler.put("/folders/:id", requireCapability("profiler.write"), async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json();
  const parsed = z.object({ name: z.string().min(1) }).safeParse(body);
  if (!parsed.success)
    return c.json(
      {
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Nama folder tidak valid" },
      },
      400,
    );
  try {
    const folder = await profilerService.renameFolder(id, parsed.data.name);
    return c.json({ success: true, data: folder });
  } catch (e) {
    if (e instanceof ScopeUnavailableError) throw e;
    console.error("[profiler] rename folder failed", e);
    return c.json(
      {
        success: false,
        error: {
          code: "UPDATE_ERROR",
          message: publicErrorMessage(
            e,
            "Gagal mengganti nama folder. Coba lagi beberapa saat lagi.",
          ),
        },
      },
      400,
    );
  }
});

profiler.delete(
  "/folders/:id",
  requireCapability("profiler.write"),
  async (c) => {
    const id = c.req.param("id");
    const user = c.get("user");
    try {
      await profilerService.deleteFolder(id);
      await logActivity({
        user_id: user.id,
        user_name: user.email ?? "",
        action: `Menghapus Folder KTP ID: ${id}`,
        module: "KTP",
        type: "delete",
      });
      return c.json({ success: true, data: null });
    } catch (e: unknown) {
      if (
        e instanceof profilerService.FolderNotEmptyError ||
        e instanceof profilerService.FolderInHistoryError
      )
        return c.json(
          {
            success: false as const,
            error: {
              code:
                e instanceof profilerService.FolderNotEmptyError
                  ? "FOLDER_NOT_EMPTY"
                  : "FOLDER_IN_HISTORY",
              message: publicErrorMessage(
                e,
                "Folder belum dapat dihapus. Coba lagi beberapa saat lagi.",
              ),
            },
          },
          409,
        );
      if (e instanceof profilerService.FolderNotFoundError)
        return c.json(
          {
            success: false as const,
            error: { code: "NOT_FOUND", message: publicErrorMessage(e, "Folder tidak ditemukan.") },
          },
          404,
        );
      throw e;
    }
  },
);

profiler.post(
  "/folders/duplicate",
  requireCapability("profiler.write"),
  async (c) => {
    const body = await c.req.json();
    const parsed = z
      .object({
        folder_id: z.string().uuid(),
        target_year_id: z.string().uuid(),
      })
      .safeParse(body);
    if (!parsed.success)
      return c.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Data tidak valid" },
        },
        400,
      );
    try {
      const result = await profilerService.duplicateFolder(
        parsed.data.folder_id,
        parsed.data.target_year_id,
      );
      const participants = await withProfilerPhotoUrls(result.participants);
      return c.json({ success: true, data: { ...result, participants } }, 201);
    } catch (e) {
      if (e instanceof ScopeUnavailableError) throw e;
      console.error("[profiler] duplicate folder failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "COPY_ERROR",
            message: publicErrorMessage(
              e,
              "Gagal menduplikasi folder. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        400,
      );
    }
  },
);

profiler.get("/counts", requireCapability("profiler.read"), async (c) => {
  const yearId = readYearId(c);
  if (!yearId.success) return c.json(INVALID_YEAR, 400);
  const scope = await resolveKtpScope(c);
  const counts = await profilerService.getFolderCounts(scope, yearId.data);
  return c.json({ success: true, data: counts });
});

profiler.get("/peserta", requireCapability("profiler.read"), async (c) => {
  const batch_name = c.req.query("batch_name");
  const tim = c.req.query("tim");
  const search = c.req.query("search");
  const limit = c.req.query("limit")
    ? parseInt(c.req.query("limit")!)
    : undefined;
  const offset = c.req.query("offset")
    ? parseInt(c.req.query("offset")!)
    : undefined;

  const scope = await resolveKtpScope(c);
  const result = await profilerService.getPeserta(
    {
      batch_name,
      tim,
      search,
      limit,
      offset,
    },
    scope,
  );
  return c.json({
    success: true,
    data: { items: await withProfilerPhotoUrls(result.data), total: result.total },
  });
});

profiler.get(
  "/peserta/search",
  requireCapability("profiler.read"),
  async (c) => {
    const parsed = z
      .object({
        // `*` adalah wildcard `ilike` PostgREST yang tidak bisa di-escape; nama
        // orang tidak memuatnya, jadi dibuang sebelum panjang minimum dihitung.
        q: z
          .string()
          .max(100)
          .transform((value) => value.replace(/\*/g, "").trim())
          .pipe(
            z
              .string()
              .refine(
                (q) =>
                  q.length >= 2 ||
                  (!q &&
                    ["resigned", "scheduled"].includes(
                      c.req.query("employment") ?? "",
                    )),
              ),
          ),
        employment: z
          .enum(["active", "scheduled", "resigned", "all"])
          .optional(),
        year_id: z.string().uuid(),
      })
      .safeParse({
        q: c.req.query("q"),
        employment: c.req.query("employment"),
        year_id: c.req.query("year_id"),
      });
    if (!parsed.success)
      return c.json(
        {
          success: false as const,
          error: {
            code: "VALIDATION_ERROR",
            message: "Pencarian minimal 2 huruf dan harus menyebut tahun.",
          },
        },
        400,
      );
    const scope = await resolveKtpScope(c);
    const result = await profilerService.searchPeserta(
      {
        q: parsed.data.q,
        yearId: parsed.data.year_id,
        employment: parsed.data.employment,
      },
      scope,
    );
    return c.json({ success: true as const, data: result });
  },
);

profiler.get(
  "/peserta/nik-check",
  requireCapability("profiler.write"),
  async (c) => {
    const parsed = z
      .object({
        nik: z.string().trim().min(1).max(50),
        year_id: z.string().uuid(),
        exclude_id: z.string().uuid().optional(),
      })
      .safeParse({
        nik: c.req.query("nik"),
        year_id: c.req.query("year_id"),
        exclude_id: c.req.query("exclude_id"),
      });
    if (!parsed.success)
      return c.json(
        {
          success: false as const,
          error: {
            code: "VALIDATION_ERROR",
            message: "NIK OJK dan tahun wajib diisi dengan benar.",
          },
        },
        400,
      );
    const scope = await resolveKtpScope(c);
    const result = await profilerService.findNikDuplicates(
      {
        nik: parsed.data.nik,
        yearId: parsed.data.year_id,
        excludeId: parsed.data.exclude_id,
      },
      scope,
    );
    return c.json({ success: true as const, data: result });
  },
);

profiler.get(
  "/peserta/global-pool",
  requireCapability("profiler.read"),
  async (c) => {
    const excludeBatch = c.req.query("exclude_batch");
    const scope = await resolveKtpScope(c);
    const pool = await profilerService.getGlobalPesertaPool(
      excludeBatch,
      scope,
    );
    return c.json({ success: true, data: await withProfilerPhotoUrls(pool) });
  },
);

profiler.get(
  "/peserta/upcoming-birthdays",
  requireCapability("profiler.read"),
  async (c) => {
    const limit = c.req.query("limit") ? parseInt(c.req.query("limit")!) : 5;
    const scope = await resolveKtpScope(c);
    const data = await profilerService.getUpcomingBirthdays(limit, scope);
    return c.json({ success: true, data });
  },
);

profiler.get(
  "/peserta/batch/:batchName",
  requireCapability("profiler.read"),
  async (c) => {
    const batchName = c.req.param("batchName");
    const yearId = readYearId(c);
    if (!yearId.success) return c.json(INVALID_YEAR, 400);
    const scope = await resolveKtpScope(c);
    const peserta = await profilerService.getPesertaByBatch(
      batchName,
      scope,
      yearId.data,
    );
    return c.json({ success: true, data: await withProfilerPhotoUrls(peserta) });
  },
);

profiler.get(
  "/peserta/options",
  requireCapability("simulation.subject.select"),
  async (c) => {
    const raw = (c.req.query("search") ?? "").trim();
    if (raw.length < 2 || raw.length > 100) {
      return c.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Pencarian minimal 2 dan maksimal 100 karakter",
          },
        },
        400,
      );
    }
    try {
      const scope = await resolveKtpScope(c);
      const data = await profilerService.searchPesertaOptions(
        raw,
        scope,
        getUserClient(c),
      );
      return c.json({ success: true, data });
    } catch (_e: any) {
      return c.json(
        {
          success: false,
          error: { code: "SEARCH_ERROR", message: "Gagal mencari peserta." },
        },
        500,
      );
    }
  },
);

profiler.get("/peserta/:id", requireCapability("profiler.read"), async (c) => {
  const id = c.req.param("id");
  try {
    const scope = await resolveKtpScope(c);
    const peserta = await profilerService.getPesertaById(id, scope);
    return c.json({ success: true, data: await withProfilerPhotoUrl(peserta) });
  } catch (e) {
    if (e instanceof ScopeUnavailableError) throw e;
    console.error("[profiler] load peserta failed", e);
    return c.json(
      {
        success: false,
        error: {
          code: "NOT_FOUND",
          message: publicErrorMessage(
            e,
            "Peserta tidak ditemukan.",
          ),
        },
      },
      404,
    );
  }
});

profiler.get(
  "/peserta/:id/account",
  requireCapability("profiler.read"),
  async (c) => {
    const id = c.req.param("id");
    const scope = await resolveKtpScope(c);
    if (scope !== null && !scope.includes(id))
      return c.json(
        {
          success: false,
          error: { code: "NOT_FOUND", message: "Peserta tidak ditemukan" },
        },
        404,
      );
    try {
      const data = await getPesertaAccount(id);
      return c.json({ success: true, data });
    } catch (e) {
      console.error("[profiler] linked account lookup failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "SERVER_ERROR",
            message: "Gagal memuat akun aplikasi peserta.",
          },
        },
        500,
      );
    }
  },
);

profiler.post("/peserta", requireCapability("profiler.write"), async (c) => {
  const body = await c.req.json();
  const parsed = z
    .object({
      batch_name: z.string().min(1),
      nama: z.string().min(1),
      tim: z.string().min(1),
      jabatan: z.string().min(1),
      nomor_urut: z.number().int().optional(),
      trainer_id: z.string().optional(),
      foto_url: z.string().nullable().optional(),
      nik_ojk: z.string().nullable().optional(),
      bergabung_date: z.string().nullable().optional(),
      email_ojk: z.string().nullable().optional(),
      no_telepon: z.string().nullable().optional(),
      jenis_kelamin: z.string().nullable().optional(),
      agama: z.string().nullable().optional(),
      tgl_lahir: z.string().nullable().optional(),
      status_perkawinan: z.string().nullable().optional(),
      pendidikan: z.string().nullable().optional(),
      no_ktp: z.string().nullable().optional(),
      no_npwp: z.string().nullable().optional(),
      nomor_rekening: z.string().nullable().optional(),
      nama_bank: z.string().nullable().optional(),
      alamat_tinggal: z.string().nullable().optional(),
      status_tempat_tinggal: z.string().nullable().optional(),
      nama_lembaga: z.string().nullable().optional(),
      jurusan: z.string().nullable().optional(),
      previous_company: z.string().nullable().optional(),
      pengalaman_cc: z.string().nullable().optional(),
      catatan_tambahan: z.string().nullable().optional(),
      keterangan: z.string().nullable().optional(),
    })
    .safeParse(body);
  if (!parsed.success)
    return c.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Data peserta tidak valid",
          details: parsed.error,
        },
      },
      400,
    );
  try {
    const peserta = await profilerService.createPeserta(parsed.data, c.get("user").id);
    await logActivity({
      user_id: c.get("user").id,
      user_name: c.get("user").email ?? "",
      action: `Menambah Peserta: ${parsed.data.nama || "(tanpa nama)"}`,
      module: "KTP",
      type: "add",
    });
    return c.json({ success: true, data: await withProfilerPhotoUrl(peserta) }, 201);
  } catch (e) {
    if (e instanceof ScopeUnavailableError) throw e;
    console.error("[profiler] create peserta failed", e);
    return c.json(
      {
        success: false,
        error: {
          code: "CREATE_ERROR",
          message: publicErrorMessage(
            e,
            "Gagal menambah peserta. Coba lagi beberapa saat lagi.",
          ),
        },
      },
      400,
    );
  }
});

// Photos go through the API; the browser never writes to Storage.
profiler.post("/foto", requireCapability("profiler.write"), async (c) => {
  const parsed = z
    .object({ peserta_id: z.string().uuid(), image: z.string() })
    .safeParse(await c.req.json().catch(() => null));
  try {
    if (!parsed.success) throw new ProfilerPhotoValidationError();
    const url = await uploadProfilerPhoto(
      parsed.data.peserta_id,
      parsed.data.image,
      c.get("user").id,
    );
    return c.json({ success: true, data: { url } }, 201);
  } catch (e) {
    if (e instanceof ProfilerPhotoValidationError)
      return c.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: publicErrorMessage(
              e,
              "Foto harus berupa gambar JPEG, PNG, WebP, atau GIF.",
            ),
          },
        },
        400,
      );
    if (!(e instanceof ProfilerPhotoUploadError)) throw e;
    console.error("[profiler] photo upload failed", e.cause);
    return c.json(
      {
        success: false,
        error: {
          code: "PROFILER_PHOTO_UPLOAD_FAILED",
          message: publicErrorMessage(
            e,
            "Foto peserta gagal diunggah. Silakan coba lagi.",
          ),
        },
      },
      503,
    );
  }
});

profiler.post(
  "/peserta/:id/employment",
  requireCapability("profiler.write"),
  async (c) => {
    const id = c.req.param("id");
    const parsed = employmentChangeSchema.safeParse(await c.req.json());
    if (!parsed.success || !z.string().uuid().safeParse(id).success)
      return c.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Periksa tanggal dan catatan.",
          },
        },
        400,
      );
    const scope = await resolveKtpScope(c);
    if (scope && !scope.includes(id))
      return c.json(
        {
          success: false,
          error: { code: "FORBIDDEN", message: "Peserta tidak dapat diakses." },
        },
        403,
      );
    try {
      const result = await changeEmployment(id, parsed.data, c.get("user").id);
      if (result === "conflict")
        return c.json(
          {
            success: false,
            error: {
              code: "CONFLICT",
              message: "Data telah berubah. Muat ulang profil.",
            },
          },
          409,
        );
      invalidateSidakTemuanCaches();
      return c.json({ success: true, data: { saved: true } });
    } catch (e) {
      return c.json(
        {
          success: false,
          error: {
            code: "EMPLOYMENT_ERROR",
            message: publicErrorMessage(e, "Status gagal disimpan."),
          },
        },
        400,
      );
    }
  },
);
profiler.put("/peserta/:id", requireCapability("profiler.write"), async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json();
  const user = c.get("user");
  try {
    const peserta = await profilerService.updatePeserta(id, body, user.id);
    await logActivity({
      user_id: user.id,
      user_name: user.email ?? "",
      action: `Mengubah Peserta ID: ${id}`,
      module: "KTP",
      type: "edit",
    });
    return c.json({ success: true, data: await withProfilerPhotoUrl(peserta) });
  } catch (e) {
    if (e instanceof ScopeUnavailableError) throw e;
    console.error("[profiler] update peserta failed", e);
    return c.json(
      {
        success: false,
        error: {
          code: "UPDATE_ERROR",
          message: publicErrorMessage(
            e,
            "Gagal menyimpan data peserta. Coba lagi beberapa saat lagi.",
          ),
        },
      },
      400,
    );
  }
});

profiler.delete(
  "/peserta/:id",
  requireCapability("profiler.write"),
  async (c) => {
    const id = c.req.param("id");
    const user = c.get("user");
    try {
      const { photoRemoved } = await profilerService.deletePeserta(id);
      await logActivity({
        user_id: user.id,
        user_name: user.email ?? "",
        action: `Menghapus Peserta ID: ${id}${photoRemoved ? "" : " (file foto belum terhapus)"}`,
        module: "KTP",
        type: "delete",
      });
      return c.json({ success: true, data: null });
    } catch (e) {
      if (e instanceof ScopeUnavailableError) throw e;
      console.error("[profiler] delete peserta failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "DELETE_ERROR",
            message: publicErrorMessage(
              e,
              "Gagal menghapus peserta. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        400,
      );
    }
  },
);

profiler.post(
  "/peserta/bulk",
  requireCapability("profiler.write"),
  async (c) => {
    const body = await c.req.json();
    const parsed = z
      .object({
        items: z
          .array(
            z.object({
              batch_name: z.string().min(1),
              nama: z.string().min(1),
              tim: z.string().min(1),
              jabatan: z.string().min(1),
              nik_ojk: z.string().nullable().optional(),
              bergabung_date: z.string().nullable().optional(),
              email_ojk: z.string().nullable().optional(),
              no_telepon: z.string().nullable().optional(),
              no_telepon_darurat: z.string().nullable().optional(),
              nama_kontak_darurat: z.string().nullable().optional(),
              hubungan_kontak_darurat: z.string().nullable().optional(),
              jenis_kelamin: z.string().nullable().optional(),
              agama: z.string().nullable().optional(),
              tgl_lahir: z.string().nullable().optional(),
              status_perkawinan: z.string().nullable().optional(),
              pendidikan: z.string().nullable().optional(),
              no_ktp: z.string().nullable().optional(),
              no_npwp: z.string().nullable().optional(),
              nomor_rekening: z.string().nullable().optional(),
              nama_bank: z.string().nullable().optional(),
              alamat_tinggal: z.string().nullable().optional(),
              status_tempat_tinggal: z.string().nullable().optional(),
              nama_lembaga: z.string().nullable().optional(),
              jurusan: z.string().nullable().optional(),
              previous_company: z.string().nullable().optional(),
              pengalaman_cc: z.string().nullable().optional(),
              catatan_tambahan: z.string().nullable().optional(),
              keterangan: z.string().nullable().optional(),
            }),
          )
          .min(1),
      })
      .safeParse(body);
    if (!parsed.success)
      return c.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Data tidak valid" },
        },
        400,
      );
    try {
      const result = await profilerService.bulkCreatePeserta(parsed.data.items);
      return c.json({ success: true, data: result }, 201);
    } catch (e) {
      if (e instanceof ScopeUnavailableError) throw e;
      console.error("[profiler] bulk insert peserta failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "BULK_INSERT_ERROR",
            message: publicErrorMessage(
              e,
              "Gagal mengimpor peserta. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        400,
      );
    }
  },
);

profiler.post(
  "/peserta/copy",
  requireCapability("profiler.write"),
  async (c) => {
    const body = await c.req.json();
    const parsed = z
      .object({
        peserta_ids: z.array(z.string().uuid()).min(1),
        target_batch_name: z.string().min(1),
      })
      .safeParse(body);
    if (!parsed.success)
      return c.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Data tidak valid" },
        },
        400,
      );
    try {
      const peserta = await profilerService.copyPesertaToFolder(
        parsed.data.peserta_ids,
        parsed.data.target_batch_name,
      );
      return c.json({ success: true, data: await withProfilerPhotoUrls(peserta) }, 201);
    } catch (e) {
      if (e instanceof ScopeUnavailableError) throw e;
      console.error("[profiler] copy peserta failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "COPY_ERROR",
            message: publicErrorMessage(
              e,
              "Gagal menyalin peserta. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        400,
      );
    }
  },
);

profiler.post(
  "/peserta/move",
  requireCapability("profiler.write"),
  async (c) => {
    const body = await c.req.json();
    const parsed = z
      .object({
        peserta_ids: z.array(z.string().uuid()).min(1),
        target_batch_name: z.string().min(1),
        tim: z.string().trim().min(1).max(100).optional(),
        // null = salah folder, betulkan semua periode.
        effective_from: z
          .object({
            year: z.number().int().min(2000).max(2100),
            month: z.number().int().min(1).max(12),
          })
          .nullable(),
      })
      .safeParse(body);
    if (!parsed.success)
      return c.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Pilih folder tujuan dan periode mulai." },
        },
        400,
      );
    try {
      const { effective_from: start, target_batch_name: target } = parsed.data;
      const moved = await profilerService.movePesertaToBatch({
        pesertaIds: parsed.data.peserta_ids,
        targetBatchName: target,
        tim: parsed.data.tim,
        start,
        actorId: c.get("user").id,
      });
      await logActivity({
        user_id: c.get("user").id,
        user_name: c.get("user").email ?? "",
        action: `Memindahkan ${moved} peserta ke batch: ${target} (${start ? `mulai periode ${start.month}/${start.year}` : "semua periode"})`,
        module: "KTP",
        type: "edit",
      });
      return c.json({ success: true, data: { moved } });
    } catch (e) {
      if (e instanceof ScopeUnavailableError) throw e;
      console.error("[profiler] move peserta failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "MOVE_ERROR",
            message: publicErrorMessage(
              e,
              "Gagal memindahkan peserta. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        400,
      );
    }
  },
);

profiler.put(
  "/peserta/reorder",
  requireCapability("profiler.write"),
  async (c) => {
    const body = await c.req.json();
    const parsed = z
      .object({
        peserta_ids: z.array(z.string().uuid()),
      })
      .safeParse(body);
    if (!parsed.success)
      return c.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Data tidak valid" },
        },
        400,
      );
    try {
      await profilerService.reorderPeserta(parsed.data.peserta_ids);
      return c.json({ success: true, data: null });
    } catch (e) {
      if (e instanceof ScopeUnavailableError) throw e;
      console.error("[profiler] reorder peserta failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "REORDER_ERROR",
            message: publicErrorMessage(
              e,
              "Gagal menyimpan urutan peserta. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        400,
      );
    }
  },
);

profiler.post(
  "/peserta/bulk-reorder",
  requireCapability("profiler.write"),
  async (c) => {
    const body = await c.req.json();
    const parsed = z
      .object({
        updates: z
          .array(
            z.object({
              id: z.string().uuid(),
              nomor_urut: z.number().int().min(1),
            }),
          )
          .min(1),
      })
      .safeParse(body);
    if (!parsed.success)
      return c.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Data tidak valid" },
        },
        400,
      );
    try {
      await profilerService.bulkReorderPeserta(parsed.data.updates);
      return c.json({ success: true, data: null });
    } catch (e) {
      if (e instanceof ScopeUnavailableError) throw e;
      console.error("[profiler] bulk reorder peserta failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "REORDER_ERROR",
            message: publicErrorMessage(
              e,
              "Gagal menyimpan urutan peserta. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        400,
      );
    }
  },
);

profiler.get("/teams", requireCapability("profiler.read"), async (c) => {
  const scope = await resolveKtpScope(c);
  const teams = await profilerService.getTeams(scope);
  return c.json({ success: true, data: teams });
});

profiler.post("/teams", requireCapability("profiler.write"), async (c) => {
  const body = await c.req.json();
  const parsed = z.object({ nama: z.string().min(1) }).safeParse(body);
  if (!parsed.success)
    return c.json(
      {
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Nama tim tidak valid" },
      },
      400,
    );
  try {
    const team = await profilerService.createTeam(parsed.data.nama);
    await logActivity({
      user_id: c.get("user").id,
      user_name: c.get("user").email ?? "",
      action: `Membuat Tim: ${parsed.data.nama}`,
      module: "KTP",
      type: "add",
    });
    return c.json({ success: true, data: team }, 201);
  } catch (e) {
    if (e instanceof ScopeUnavailableError) throw e;
    console.error("[profiler] create team failed", e);
    return c.json(
      {
        success: false,
        error: {
          code: "CREATE_ERROR",
          message: publicErrorMessage(
            e,
            "Gagal membuat tim. Coba lagi beberapa saat lagi.",
          ),
        },
      },
      400,
    );
  }
});

profiler.delete(
  "/teams/:id",
  requireCapability("profiler.write"),
  async (c) => {
    const id = c.req.param("id");
    const user = c.get("user");
    try {
      await profilerService.deleteTeam(id);
      await logActivity({
        user_id: user.id,
        user_name: user.email ?? "",
        action: `Menghapus Tim ID: ${id}`,
        module: "KTP",
        type: "delete",
      });
      return c.json({ success: true, data: null });
    } catch (e) {
      if (e instanceof ScopeUnavailableError) throw e;
      console.error("[profiler] delete team failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "DELETE_ERROR",
            message: publicErrorMessage(
              e,
              "Gagal menghapus tim. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        400,
      );
    }
  },
);

export { profiler };
