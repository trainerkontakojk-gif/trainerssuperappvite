import { wibToday } from "@trainers/types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { profilerApi } from "../../lib/profilerService";
import { clearRecentData } from "../../lib/api/recent-data";
import { notify } from "../../lib/toast";
import { getErrorMessage } from "../../lib/api/unwrap-response";
import type {
  ProfilerYear,
  ProfilerFolder,
  ProfilerPeserta,
} from "@trainers/types";

import ProfilerLibraryNav from "./components/workspace/ProfilerLibraryNav";
import ProfilerYearOverview from "./components/workspace/ProfilerYearOverview";
import ProfilerBatchWorkspace from "./components/workspace/ProfilerBatchWorkspace";
import ProfilerPersonSearch from "./components/workspace/ProfilerPersonSearch";
import ProfilerTeamSwitcher from "./components/workspace/ProfilerTeamSwitcher";
import {
  parseProfilerBatchView,
  type ProfilerBatchView,
} from "./components/workspace/batch-views";
import { cleanYearLabel } from "./components/workspace/workspace-utils";
import DuplicateFolderModal from "./components/DuplicateFolderModal";
import DeleteFolderDialog from "./components/workspace/DeleteFolderDialog";
import ProfilerTeamsDialog from "./components/ProfilerTeamsDialog";
import ProfilerAddPage from "./components/forms/ProfilerAddPage";
import ProfilerImportFlow from "./components/import/ProfilerImportFlow";
import { Cake, Loader2 } from "lucide-react";
import { useProfilerAccess } from "../../hooks/useProfilerAccess";
import { useQueryParams } from "../../hooks/useQueryParams";
import LeaderAccessGate from "../../components/LeaderAccessGate";
import { formatDate, getUpcomingBirthdays } from "./utils/birthday";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Data Profiler baru dimuat setelah gerbang akses KTP terbuka. */
export default function ProfilerLanding() {
  return (
    <LeaderAccessGate module="ktp" moduleLabel="KTP">
      <ProfilerWorkspacePage />
    </LeaderAccessGate>
  );
}

function ProfilerWorkspacePage() {
  const { isReadOnly, role } = useProfilerAccess();
  const navigate = useNavigate();
  // Batch aktif hidup di URL (`?batch=`) supaya tahan refresh, back, dan bisa dibagikan.
  const queryParams = useQueryParams();
  const selectedBatch = queryParams.batch ?? "";
  const activeView = parseProfilerBatchView(queryParams.view);
  const showTeams = queryParams.tim === "1";

  const [years, setYears] = useState<ProfilerYear[]>([]);
  const [folders, setFolders] = useState<ProfilerFolder[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loaded, setLoaded] = useState(false);
  const [pesertaMap, setPesertaMap] = useState<
    Record<string, ProfilerPeserta[]>
  >({});
  const [pesertaError, setPesertaError] = useState<string | null>(null);
  const [pesertaReloadKey, setPesertaReloadKey] = useState(0);

  const [selectedYearId, setSelectedYearId] = useState<string | null>(null);
  const [isManageOpen, setIsManageOpen] = useState(false);

  const [showAddYear, setShowAddYear] = useState(false);
  // Galat aksi tahun/folder ditampilkan di dialog yang sedang terbuka.
  const [libraryActionError, setLibraryActionError] = useState<string | null>(
    null,
  );
  const [newYearValue, setNewYearValue] = useState(new Date().getFullYear());
  const [showAddFolder, setShowAddFolder] = useState<{
    yearId: string;
    parentId?: string;
  } | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolder, setRenamingFolder] = useState<ProfilerFolder | null>(
    null,
  );
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteFolder, setConfirmDeleteFolder] =
    useState<ProfilerFolder | null>(null);
  const [duplicateFolder, setDuplicateFolder] = useState<ProfilerFolder | null>(
    null,
  );
  const [showBirthdayModal, setShowBirthdayModal] = useState(false);

  const selectBatch = useCallback(
    (
      name: string,
      options: { replace?: boolean; view?: ProfilerBatchView | null } = {},
    ) => {
      setIsManageOpen(false);
      navigate({
        to: "/profiler",
        search: !name
          ? {}
          : options.view
            ? { batch: name, view: options.view }
            : { batch: name },
        replace: options.replace,
      });
    },
    [navigate],
  );

  useEffect(() => {
    Promise.all([
      profilerApi.getYears(),
      profilerApi.getFolders(),
      profilerApi.getFolderCounts(),
    ])
      .then(([y, f, c]) => {
        setYears(y);
        setFolders(f);
        setCounts(c);
        if (y.length > 0) {
          const currentYear = new Date().getFullYear();
          const sameYear = y.find((yy) => yy.year === currentYear);
          setSelectedYearId(
            sameYear?.id ??
              [...y].sort((a, b) => b.year - a.year)[0]?.id ??
              null,
          );
        }
      })
      .catch((err) => console.error("Failed to load profiler data:", err))
      .finally(() => setLoaded(true));
  }, []);

  const activeFolder = useMemo(
    () =>
      selectedBatch
        ? (folders.find((f) => f.name === selectedBatch) ?? null)
        : null,
    [folders, selectedBatch],
  );

  // Batch dari URL yang tidak dikenal kembali ke ringkasan; yang dikenal
  // menyelaraskan pemilih tahun dengan tahun batch tersebut.
  useEffect(() => {
    if (!loaded || !selectedBatch) return;
    if (!activeFolder) {
      selectBatch("", { replace: true });
      return;
    }
    if (activeFolder.year_id) setSelectedYearId(activeFolder.year_id);
  }, [loaded, selectedBatch, activeFolder, selectBatch]);

  // Leader hanya menerima folder berizin (plus induknya) dan hitungan peserta
  // yang boleh dilihat. Bila tepat satu folder berisi peserta berizin, buka
  // langsung saat halaman pertama dimuat; tombol "Ringkasan tahun" tetap bisa
  // dipakai sesudahnya tanpa dialihkan lagi.
  const autoOpenedRef = useRef(false);
  useEffect(() => {
    if (!loaded || autoOpenedRef.current) return;
    autoOpenedRef.current = true;
    if (role !== "leader" || selectedBatch || showTeams) return;
    const granted = folders.filter((f) => (counts[f.name] ?? 0) > 0);
    if (granted.length === 1) selectBatch(granted[0].name, { replace: true });
  }, [loaded, role, selectedBatch, showTeams, folders, counts, selectBatch]);

  const activeBatchName = activeFolder?.name;
  useEffect(() => {
    if (!activeBatchName) return;
    const batchName = activeBatchName;
    let cancelled = false;
    setPesertaError(null);
    profilerApi
      .getPesertaByBatch(batchName)
      .then((data) => {
        if (!cancelled)
          setPesertaMap((prev) => ({ ...prev, [batchName]: data }));
      })
      .catch((err) => {
        console.error("Failed to fetch peserta:", err);
        if (!cancelled)
          setPesertaError("Gagal memuat peserta folder ini. Coba lagi.");
      });
    return () => {
      cancelled = true;
    };
  }, [activeBatchName, pesertaReloadKey]);

  const handleAddYear = async () => {
    try {
      const newYear = await profilerApi.createYear(newYearValue);
      setYears((prev) => [newYear, ...prev]);
      setSelectedYearId(newYear.id);
      setShowAddYear(false);
      selectBatch("");
    } catch (err) {
      setLibraryActionError(
        `Tahun belum bisa ditambahkan. ${getErrorMessage(err, "Coba lagi.")}`,
      );
    }
  };

  const handleAddFolder = async () => {
    if (!showAddFolder || !newFolderName.trim()) return;
    try {
      const folder = await profilerApi.createFolder({
        name: newFolderName.trim(),
        year_id: showAddFolder.yearId,
        parent_id: showAddFolder.parentId,
      });
      setFolders((prev) => [...prev, folder]);
      setCounts((prev) => ({ ...prev, [folder.name]: 0 }));
      setPesertaMap((prev) => ({ ...prev, [folder.name]: [] }));
      setNewFolderName("");
      setShowAddFolder(null);
      selectBatch(folder.name);
    } catch (err) {
      setLibraryActionError(
        `Folder belum bisa ditambahkan. ${getErrorMessage(err, "Coba lagi.")}`,
      );
    }
  };

  const handleRenameFolder = async () => {
    if (
      !renamingFolder ||
      !renameValue.trim() ||
      renameValue.trim() === renamingFolder.name
    ) {
      setRenamingFolder(null);
      return;
    }
    const newName = renameValue.trim();
    const oldName = renamingFolder.name;
    try {
      await profilerApi.renameFolder(renamingFolder.id, newName);
      setFolders((prev) =>
        prev.map((f) =>
          f.id === renamingFolder.id ? { ...f, name: newName } : f,
        ),
      );
      setCounts((prev) => {
        const next = { ...prev };
        next[newName] = next[oldName] || 0;
        delete next[oldName];
        return next;
      });
      setPesertaMap((prev) => {
        const next = { ...prev };
        next[newName] = next[oldName] || [];
        delete next[oldName];
        return next;
      });
      if (selectedBatch === oldName)
        selectBatch(newName, { replace: true, view: activeView });
      setRenamingFolder(null);
    } catch (err) {
      setLibraryActionError(
        `Nama belum bisa diubah. ${getErrorMessage(err, "Coba lagi.")}`,
      );
    }
  };

  const handleFolderDeleted = (removed: ProfilerFolder[]) => {
    const removedIds = new Set(removed.map((f) => f.id));
    const removedNames = removed.map((f) => f.name);
    setFolders((prev) => prev.filter((f) => !removedIds.has(f.id)));
    setCounts((prev) => {
      const next = { ...prev };
      for (const name of removedNames) delete next[name];
      return next;
    });
    setPesertaMap((prev) => {
      const next = { ...prev };
      for (const name of removedNames) delete next[name];
      return next;
    });
    if (removedNames.includes(selectedBatch))
      selectBatch("", { replace: true });
  };

  const [employmentFilter, setEmploymentFilter] = useState("active");
  const allMembers = activeFolder ? pesertaMap[activeFolder.name] : undefined;
  const batchPeserta = useMemo(
    () =>
      queryParams.participant && !queryParams.view
        ? allMembers
        : allMembers?.filter((person) => {
            const status = person.employment?.status ?? "active";
            return (
              employmentFilter === "all" ||
              (employmentFilter === "active"
                ? status !== "resigned"
                : status === employmentFilter)
            );
          }),
    [allMembers, employmentFilter, queryParams.participant, queryParams.view],
  );
  useEffect(() => {
    let day = wibToday();
    function refresh() {
      if (wibToday() === day) return;
      day = wibToday();
      setPesertaReloadKey((k) => k + 1);
      void profilerApi
        .getFolderCounts()
        .then(setCounts)
        .catch(() => notify.error("Gagal memperbarui jumlah peserta."));
    }
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  // Tambah dan Impor dibuka di area utama; leader tidak punya keduanya, dan
  // Impor butuh folder yang sudah dipilih.
  const task = isReadOnly
    ? null
    : queryParams.view === "tambah"
      ? "tambah"
      : queryParams.view === "impor" && activeFolder
        ? "impor"
        : null;

  /** URL sekarang dengan `extra`, tanpa dialog tim. */
  const searchWith = (extra: Record<string, string | number>) => {
    const next: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(queryParams)) {
      if (key === "tim") continue;
      // `edit` harus angka; string "1" diserialisasi TanStack menjadi "%221%22".
      next[key] = key === "edit" ? 1 : value;
    }
    return { ...next, ...extra };
  };

  const handlePesertaChange = useCallback(
    (batchName: string, next: ProfilerPeserta[]) => {
      setPesertaMap((prev) => ({ ...prev, [batchName]: next }));
      setCounts((prev) => ({
        ...prev,
        [batchName]: next.filter((p) => p.employment?.status !== "resigned")
          .length,
      }));
    },
    [],
  );

  const reloadBatch = async (batchName: string) => {
    // Status kepegawaian juga mengubah daftar dan target di SIDAK dan TNA.
    clearRecentData();
    try {
      handlePesertaChange(
        batchName,
        await profilerApi.getPesertaByBatch(batchName),
      );
    } catch (err) {
      console.error("Failed to reload peserta:", err);
      setPesertaError("Gagal memuat peserta folder ini. Coba lagi.");
    }
  };

  // Peserta yang dipindah keluar dari folder aktif; daftar folder tujuan
  // dimuat ulang saat dibuka supaya urutannya mengikuti server.
  const handleMoved = useCallback(
    (batchName: string, ids: string[], targetFolder: string) => {
      const moved = new Set(ids);
      setPesertaMap((prev) => {
        const next = { ...prev };
        delete next[targetFolder];
        next[batchName] = (prev[batchName] ?? []).filter(
          (p) => !p.id || !moved.has(p.id),
        );
        return next;
      });
      setCounts((prev) => ({
        ...prev,
        [batchName]: Math.max(0, (prev[batchName] ?? 0) - ids.length),
        [targetFolder]: (prev[targetFolder] ?? 0) + ids.length,
      }));
    },
    [],
  );
  const upcomingBirthdays = useMemo(
    () =>
      getUpcomingBirthdays(
        (batchPeserta ?? []).filter((p) => p.employment?.status !== "resigned"),
      ),
    [batchPeserta],
  );
  const activeTeamName = useMemo(() => {
    if (!activeFolder?.parent_id) return null;
    return folders.find((f) => f.id === activeFolder.parent_id)?.name ?? null;
  }, [folders, activeFolder]);
  const activeYearLabel = useMemo(() => {
    const label = years.find((y) => y.id === selectedYearId)?.label;
    return label ? cleanYearLabel(label) : null;
  }, [years, selectedYearId]);

  const libraryNavProps = {
    years,
    folders,
    counts,
    selectedYearId,
    activeBatch: selectedBatch,
    isReadOnly,
    onSelectYear: (id: string) => {
      setSelectedYearId(id);
      if (activeFolder && activeFolder.year_id !== id) selectBatch("");
    },
    // Tab aktif ikut terbawa saat berpindah batch (mis. membandingkan statistik).
    onSelectBatch: (name: string) => selectBatch(name, { view: activeView }),
    onAddYear: () => {
      setLibraryActionError(null);
      setShowAddYear(true);
    },
    onAddFolder: (yearId: string, parentId?: string) => {
      setIsManageOpen(false);
      setLibraryActionError(null);
      setShowAddFolder({ yearId, parentId });
    },
    onRenameFolder: (folder: ProfilerFolder) => {
      setIsManageOpen(false);
      setLibraryActionError(null);
      setRenamingFolder(folder);
      setRenameValue(folder.name);
    },
    onDeleteFolder: (folder: ProfilerFolder) => {
      setIsManageOpen(false);
      setConfirmDeleteFolder(folder);
    },
    onDuplicateFolder: (folder: ProfilerFolder) => {
      setIsManageOpen(false);
      setDuplicateFolder(folder);
    },
  };

  // Beranda memuat daftar tim → folder di area utama, jadi strip tim hanya
  // tampil saat sebuah folder atau task terbuka. Dibaca dari URL supaya strip
  // tidak berkedip selama data dimuat.
  const showsOverview = !task && !selectedBatch;

  const openPeserta = (batchName: string, pesertaId: string) => {
    setIsManageOpen(false);
    navigate({
      to: "/profiler",
      search: { batch: batchName, participant: pesertaId },
    });
  };

  return (
    <>
      <div className="relative flex w-full flex-1 flex-col overflow-hidden bg-background">
        {loaded && !showsOverview && (
          <div className="flex flex-col gap-3 border-b border-border px-4 py-3 md:px-8">
            {folders.length > 0 && !task && (
              <ProfilerPersonSearch
                employment={employmentFilter}
                yearLabel={activeYearLabel}
                selectedYearId={selectedYearId}
                folders={folders}
                onOpenPeserta={openPeserta}
              />
            )}
            {activeFolder && !task && !queryParams.participant && (
              <label className="flex flex-wrap items-center gap-2 text-label">
                Status kepegawaian
                <select
                  className="min-h-[44px] rounded-md border bg-background px-3 any-pointer-coarse:text-[16px]"
                  value={employmentFilter}
                  onChange={(e) => setEmploymentFilter(e.target.value)}
                >
                  <option value="active">Aktif</option>
                  <option value="scheduled">Akan Resign</option>
                  <option value="resigned">Resign</option>
                  <option value="all">Semua</option>
                </select>
              </label>
            )}
            <ProfilerTeamSwitcher
              folders={folders}
              counts={counts}
              selectedYearId={selectedYearId}
              activeBatch={selectedBatch}
              isReadOnly={isReadOnly}
              onSelectBatch={(name) => selectBatch(name, { view: activeView })}
              onShowOverview={() => selectBatch("")}
              onManage={() => setIsManageOpen(true)}
            />
          </div>
        )}

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="min-w-0 flex-1 overflow-y-auto custom-scrollbar">
            {!loaded ? (
              <div
                role="status"
                className="flex min-h-[40vh] items-center justify-center gap-2 text-label text-muted-foreground"
              >
                <Loader2
                  aria-hidden="true"
                  className="size-4 animate-spin motion-reduce:animate-none"
                />
                Memuat Profiler…
              </div>
            ) : task === "tambah" ? (
              <ProfilerAddPage
                key={selectedBatch}
                batchName={activeFolder?.name ?? null}
                mode={queryParams.cara === "salin" ? "salin" : "manual"}
                members={batchPeserta}
                years={years}
                folders={folders}
                onModeChange={(mode) =>
                  navigate({
                    to: "/profiler",
                    search:
                      mode === "impor"
                        ? { batch: activeFolder?.name ?? "", view: "impor" }
                        : mode === "salin"
                          ? {
                              batch: activeFolder?.name ?? "",
                              view: "tambah",
                              cara: "salin",
                            }
                          : activeFolder
                            ? { batch: activeFolder.name, view: "tambah" }
                            : { view: "tambah" },
                    replace: mode !== "impor",
                  })
                }
                onCancel={() => selectBatch(activeFolder?.name ?? "")}
                onSaved={(batchName, created) => {
                  setPesertaMap((prev) =>
                    prev[batchName]
                      ? { ...prev, [batchName]: [...prev[batchName], created] }
                      : prev,
                  );
                  setCounts((prev) => ({
                    ...prev,
                    [batchName]: (prev[batchName] ?? 0) + 1,
                  }));
                  selectBatch(batchName);
                }}
                onCopied={(batchName, created) => {
                  setPesertaMap((prev) =>
                    prev[batchName]
                      ? {
                          ...prev,
                          [batchName]: [...prev[batchName], ...created],
                        }
                      : prev,
                  );
                  setCounts((prev) => ({
                    ...prev,
                    [batchName]: (prev[batchName] ?? 0) + created.length,
                  }));
                  notify.success(
                    `${created.length} peserta disalin ke ${batchName}`,
                  );
                  selectBatch(batchName);
                }}
              />
            ) : task === "impor" && activeFolder ? (
              <ProfilerImportFlow
                key={activeFolder.name}
                batchName={activeFolder.name}
                folders={folders}
                years={years}
                onCancel={() => selectBatch(activeFolder.name)}
                onImported={(count) => {
                  // Muat ulang daftar folder ini supaya urutan dan id dari server.
                  setPesertaMap((prev) => {
                    const next = { ...prev };
                    delete next[activeFolder.name];
                    return next;
                  });
                  setCounts((prev) => ({
                    ...prev,
                    [activeFolder.name]: (prev[activeFolder.name] ?? 0) + count,
                  }));
                }}
                onFinish={() => selectBatch(activeFolder.name)}
              />
            ) : activeFolder ? (
              <ProfilerBatchWorkspace
                employmentFilter={employmentFilter}
                key={activeFolder.name + ":" + employmentFilter}
                batchName={activeFolder.name}
                teamName={activeTeamName}
                view={activeView}
                participantId={queryParams.participant ?? null}
                layout={queryParams.layout === "tabel" ? "tabel" : "kartu"}
                editing={queryParams.edit === "1"}
                peserta={batchPeserta ?? []}
                folders={folders}
                years={years}
                counts={counts}
                onPesertaChange={(next) =>
                  handlePesertaChange(activeFolder.name, [
                    ...next,
                    ...(allMembers ?? []).filter(
                      (p) => !batchPeserta?.includes(p),
                    ),
                  ])
                }
                onMoved={(ids, target) =>
                  handleMoved(activeFolder.name, ids, target)
                }
                onReload={() => reloadBatch(activeFolder.name)}
                loading={!batchPeserta && !pesertaError}
                error={pesertaError}
                onRetry={() => {
                  setPesertaError(null);
                  setPesertaReloadKey((key) => key + 1);
                }}
                isReadOnly={isReadOnly}
                upcomingBirthdays={upcomingBirthdays}
                onShowBirthdays={() => setShowBirthdayModal(true)}
                onPickPeserta={() =>
                  navigate({
                    to: "/profiler",
                    search: {
                      batch: activeFolder.name,
                      view: "tambah",
                      cara: "salin",
                    },
                  })
                }
                onOpenTeams={() =>
                  navigate({ to: "/profiler", search: searchWith({ tim: 1 }) })
                }
              />
            ) : (
              <ProfilerYearOverview
                yearLabel={activeYearLabel}
                navProps={libraryNavProps}
                onOpenPeserta={openPeserta}
              />
            )}
          </div>
        </div>

        <Dialog open={isManageOpen} onOpenChange={setIsManageOpen}>
          <DialogContent
            showCloseButton={false}
            className="inset-y-0 left-0 top-0 h-full w-[min(24rem,calc(100vw-2rem))] max-w-none translate-x-0 translate-y-0 rounded-none bg-card p-0 sm:max-w-none"
          >
            <DialogHeader className="sr-only">
              <DialogTitle>Kelola folder</DialogTitle>
              <DialogDescription>
                Tambah, ubah nama, duplikat, atau hapus tim dan folder Profiler.
              </DialogDescription>
            </DialogHeader>
            <ProfilerLibraryNav
              {...libraryNavProps}
              onShowOverview={() => selectBatch("")}
            />
          </DialogContent>
        </Dialog>

        <Dialog open={showAddYear} onOpenChange={setShowAddYear}>
          <DialogContent className="bg-card sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Tambah tahun</DialogTitle>
              <DialogDescription>
                Buat arsip tahun baru untuk menyusun tim dan folder.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Label htmlFor="profiler-new-year">Tahun</Label>
              <Input
                id="profiler-new-year"
                type="number"
                value={newYearValue}
                onChange={(event) =>
                  setNewYearValue(Number.parseInt(event.target.value, 10))
                }
                min={2000}
                max={2100}
                className="h-[44px]"
                autoFocus
              />
            </div>
            {libraryActionError && (
              <p role="alert" className="text-caption text-destructive-text">
                {libraryActionError}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => setShowAddYear(false)}
                className="min-h-[44px]"
              >
                Batal
              </Button>
              <Button
                type="button"
                size="lg"
                onClick={handleAddYear}
                className="min-h-[44px]"
              >
                Simpan
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={Boolean(showAddFolder)}
          onOpenChange={(open) => {
            if (!open) setShowAddFolder(null);
          }}
        >
          <DialogContent className="bg-card sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>
                Tambah {showAddFolder?.parentId ? "folder" : "tim"}
              </DialogTitle>
              <DialogDescription>
                {showAddFolder?.parentId
                  ? "Tambahkan folder baru di tim yang dipilih."
                  : "Tambahkan tim baru di tahun yang dipilih."}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Label htmlFor="profiler-new-folder">Nama</Label>
              <Input
                id="profiler-new-folder"
                value={newFolderName}
                onChange={(event) => setNewFolderName(event.target.value)}
                placeholder="Contoh: Tim Call"
                className="h-[44px]"
                autoFocus
              />
            </div>
            {libraryActionError && (
              <p role="alert" className="text-caption text-destructive-text">
                {libraryActionError}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => setShowAddFolder(null)}
                className="min-h-[44px]"
              >
                Batal
              </Button>
              <Button
                type="button"
                size="lg"
                onClick={handleAddFolder}
                disabled={!newFolderName.trim()}
                className="min-h-[44px]"
              >
                Simpan
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={Boolean(renamingFolder)}
          onOpenChange={(open) => {
            if (!open) setRenamingFolder(null);
          }}
        >
          <DialogContent className="bg-card sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Ubah nama</DialogTitle>
              <DialogDescription>
                Perbarui nama tim atau folder tanpa mengubah data pesertanya.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Label htmlFor="profiler-rename-folder">Nama baru</Label>
              <Input
                id="profiler-rename-folder"
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                className="h-[44px]"
                autoFocus
              />
            </div>
            {libraryActionError && (
              <p role="alert" className="text-caption text-destructive-text">
                {libraryActionError}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => setRenamingFolder(null)}
                className="min-h-[44px]"
              >
                Batal
              </Button>
              <Button
                type="button"
                size="lg"
                onClick={handleRenameFolder}
                disabled={
                  !renameValue.trim() ||
                  renameValue.trim() === renamingFolder?.name
                }
                className="min-h-[44px]"
              >
                Simpan
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <DeleteFolderDialog
          folder={confirmDeleteFolder}
          folders={folders}
          counts={counts}
          onClose={() => setConfirmDeleteFolder(null)}
          onDeleted={handleFolderDeleted}
        />

        {duplicateFolder && (
          <DuplicateFolderModal
            isOpen={!!duplicateFolder}
            onClose={() => setDuplicateFolder(null)}
            folder={duplicateFolder}
            years={years}
            onSuccess={(newFolder, newPeserta) => {
              setFolders((prev) => [...prev, newFolder]);
              setCounts((prev) => ({
                ...prev,
                [newFolder.name]: newPeserta.length,
              }));
              setPesertaMap((prev) => ({
                ...prev,
                [newFolder.name]: newPeserta as any,
              }));
              // Duplikat bisa bernama sama di tahun lain; tampilkan ringkasan tahun tujuan.
              if (newFolder.year_id) setSelectedYearId(newFolder.year_id);
              selectBatch("");
            }}
          />
        )}

        <ProfilerTeamsDialog
          open={showTeams}
          isReadOnly={isReadOnly}
          onClose={() =>
            navigate({ to: "/profiler", search: searchWith({}), replace: true })
          }
        />

        <Dialog open={showBirthdayModal} onOpenChange={setShowBirthdayModal}>
          <DialogContent className="max-w-md gap-0 overflow-hidden bg-card p-0">
            <DialogHeader className="border-b border-border p-5 sm:p-6">
              <DialogTitle className="flex items-center gap-2 font-outfit text-h3 font-bold">
                <Cake aria-hidden="true" />
                Ulang tahun
              </DialogTitle>
              <DialogDescription>
                Acara mendatang di folder {selectedBatch}.
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-[min(70vh,20rem)] overflow-y-auto p-4 custom-scrollbar sm:p-5">
              {upcomingBirthdays.length === 0 ? (
                <Empty className="min-h-40 p-6">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Cake aria-hidden="true" />
                    </EmptyMedia>
                    <EmptyTitle>Tidak ada data ulang tahun.</EmptyTitle>
                    <EmptyDescription>
                      Data ulang tahun peserta akan muncul di sini.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="flex flex-col gap-2">
                  {upcomingBirthdays.map((birthday, index) => {
                    const isToday = birthday.days === 0;
                    return (
                      <div
                        key={`${birthday.nama}-${birthday.tglLahir}-${index}`}
                        className={
                          isToday
                            ? "flex items-center gap-3 rounded-lg border border-primary bg-primary p-3 text-primary-foreground"
                            : "flex items-center gap-3 rounded-lg border border-border bg-muted/20 p-3"
                        }
                      >
                        <span className="min-w-0 flex-1">
                          <span
                            className={
                              isToday
                                ? "block truncate text-label font-semibold text-primary-foreground"
                                : "block truncate text-label font-semibold text-foreground"
                            }
                          >
                            {birthday.nama}
                          </span>
                          <span
                            className={
                              isToday
                                ? "mt-0.5 block truncate text-caption text-primary-foreground/80"
                                : "mt-0.5 block truncate text-caption text-muted-foreground"
                            }
                          >
                            {formatDate(birthday.tglLahir)} · {birthday.age}{" "}
                            tahun
                          </span>
                        </span>
                        <Badge
                          variant={isToday ? "secondary" : "outline"}
                          className="shrink-0"
                        >
                          {isToday ? "HARI INI" : `${birthday.days} HARI LAGI`}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            {upcomingBirthdays.length > 0 && (
              <div className="border-t border-border px-5 py-3">
                <p className="text-center text-caption text-muted-foreground">
                  Menampilkan 5 data terdekat
                </p>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </>
  );
}
