import { beforeEach, describe, expect, it, vi } from "vitest";
import { authorizeProfilerPhotoAttachment, canonicalProfilerPhotoUrl, validateProfilerPhotoUrl } from "../services/profiler-photo-storage";

const { exists, from } = vi.hoisted(() => ({ exists: vi.fn(), from: vi.fn() }));
vi.mock("../lib/env", () => ({ env: {
  VITE_SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "fixture-photo-secret",
} }));
vi.mock("../lib/supabase", () => ({ supabaseAdmin: { storage: { from } } }));

const base = "https://project.supabase.co/storage/v1/object";

describe("profiler-photo-storage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    from.mockImplementation((bucket: string) => ({
      exists,
      getPublicUrl: (path: string) => ({ data: { publicUrl: `${base}/public/${bucket}/${path}` } }),
    }));
  });

  it("keeps a stable path when a signed photo is submitted", () => {
    expect(canonicalProfilerPhotoUrl(`${base}/sign/profiler-foto/avatar.jpg?token=fixture`))
      .toBe(`${base}/public/profiler-foto/avatar.jpg`);
  });

  it("checks canonical profiler-foto objects through backend Storage", async () => {
    exists.mockResolvedValue({ data: true, error: null });
    const path = "peserta-1/avatar.jpg";
    const url = authorizeProfilerPhotoAttachment(`${base}/sign/profiler-foto/${path}?token=fixture`, "trainer", path);
    await expect(validateProfilerPhotoUrl(url, { actorId: "trainer" }))
      .resolves.toBe(`${base}/public/profiler-foto/${path}`);
    expect(from).toHaveBeenCalledWith("profiler-foto");
    expect(exists).toHaveBeenCalledWith("peserta-1/avatar.jpg");
  });

  it("keeps an already attached legacy foto-avatar reference", async () => {
    const url = `${base}/public/foto-avatar/peserta-1/avatar.jpg`;
    await expect(validateProfilerPhotoUrl(url, { actorId: "trainer", currentPhoto: async () => url }))
      .resolves.toBe(url);
    expect(from).toHaveBeenCalledWith("foto-avatar");
    expect(exists).not.toHaveBeenCalled();
  });

  it("rejects a missing canonical photo", async () => {
    exists.mockResolvedValue({ data: false });
    const path = "peserta-1/missing.jpg";
    const url = authorizeProfilerPhotoAttachment(`${base}/sign/profiler-foto/${path}?token=fixture`, "trainer", path);
    await expect(validateProfilerPhotoUrl(url, { actorId: "trainer" }))
      .rejects.toThrow("Avatar tidak ditemukan di storage");
  });
});
