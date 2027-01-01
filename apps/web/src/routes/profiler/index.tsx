import { getProfilerCurrentYear, wibToday } from "@trainers/types";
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

const showsFolder = (yearId: string, folder: ProfilerFolder) =>
  folder.year_ids?.includes(yearId) ?? folder.year_id === yearId;

const NO_ENTRIES = {};

/** Data per nama folder, terpisah untuk setiap tahun (tanpa id: tahun berjalan). */
function useYearRecord<T>(yearId: string | undefined) {
  const key = yearId ?? "";
  const [byYear, setByYear] = useState<Record<string, Record<string, T>>>({});
  const setRecord = useCallback(
    (
      update:
        Record<string, T> | ((prev: Record<string, T>) => Record<string, T>),
    ) =>
      setByYear((prev) => ({
        ...prev,
        [key]:
          typeof update === "function" ? update(prev[key] ?? {}) : update,
      })),
    [key],
  );
  return [
    byYear[key] ?? (NO_ENTRIES as Record<string, T>),
    setRecord,
    key in byYear,
  ] as const;
}

/** Data Profiler baru dimuat setelah gerbang akses KTP terbuka. */
export default function ProfilerLanding() {
  return (
    <LeaderAccessGate module="ktp" moduleLabel="KTP">
      <ProfilerWorkspacePage />
    </LeaderAccessGate>
  );
}

function ProfilerWorkspacePage() {
  const { isReadOnly: isReadOnlyRole, role } = useProfilerAccess();
  const navigate = useNavigate();
  // Batch aktif hidup di URL (`?batch=`) supaya tahan refresh, back, dan bisa dibagikan.
  const queryParams = useQueryParams();
  const selectedBatch = queryParams.batch ?? "";
  const activeView = parseProfilerBatchView(queryParams.view);
  const showTeams = queryParams.tim === "1";

  const [years, setYears] = useState<ProfilerYear[]>([]);
  const [allFolders, setFolders] = useState<ProfilerFolder[]>([]);
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const [pesertaError, setPesertaError] = useState<string | null>(null);
  const [pesertaReloadKey, setPesertaReloadKey] = useState(0);

  // Tahun hidup di URL (`?tahun_ktp=`), hanya bila bukan tahun berjalan. Folder
  // dari tahun lain membuka tahun terakhir yang masih menampilkannya.
  const currentYear = useMemo(
    () => getProfilerCurrentYear(years, wibToday()),
    [years],
  );
  const urlYear =
    years.find((y) => String(y.year) === queryParams.tahun_ktp) ?? currentYear;
  const selectedYear = useMemo(() => {
    const folder = allFolders.find((f) => f.name === selectedBatch);
    if (!folder || !urlYear || showsFolder(urlYear.id, folder)) return urlYear;
    return (
      [...years]
        .sort((a, b) => b.year - a.year)
        .find((y) => showsFolder(y.id, folder)) ?? urlYear
    );
  }, [allFolders, selectedBatch, urlYear, years]);
  const selectedYearId = selectedYear?.id ?? null;
  const isArchive =
    Boolean(selectedYear && currentYear) &&
    selectedYear!.year < currentYear!.year;
  const isReadOnly = isReadOnlyRole || isArchive;
  /** Dikirim ke API hanya untuk tahun selain tahun berjalan. */
  const yearParam =
    selectedYear && selectedYear.id !== currentYear?.id
      ? selectedYear.id
      : undefined;
  const openYears = useMemo(
    () => (selectedYear ? [selectedYear] : []),
    [selectedYear],
  );
  // Komponen di bawah mengelompokkan folder lewat `year_id`; folder yang
  // berlanjut dari tahun sebelumnya ditampilkan sebagai milik tahun ini.
  const folders = useMemo(
    () =>
      selectedYearId
        ? allFolders
            .filter((folder) => showsFolder(selectedYearId, folder))
            .map((folder) => ({ ...folder, year_id: selectedYearId }))
        : [],
    [allFolders, selectedYearId],
  );

  // Salin peserta boleh mengambil dari folder yang hanya ada di tahun lain.
  const copySources = useMemo(
    () => ({
      years,
      folders: [
        ...folders,
        ...allFolders.filter(({ id }) => !folders.some((f) => f.id === id)),
      ],
    }),
    [years, folders, allFolders],
  );

  // Jumlah dan isi folder per tahun: folder yang sama bisa berbeda isinya.
  const [counts, setCounts, hasCounts] = useYearRecord<number>(yearParam);
  const [pesertaMap, setPesertaMap] =
    useYearRecord<ProfilerPeserta[]>(yearParam);
  const loaded = libraryLoaded && (hasCounts || !selectedYear);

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

  const loadLibrary = useCallback(async () => {
    const [nextYears, nextFolders] = await Promise.all([
      profilerApi.getYears(),
      profilerApi.getFolders(),
    ]);
    setYears(nextYears);
    setFolders(nextFolders);
  }, []);

  useEffect(() => {
    loadLibrary()
      .catch((err) => console.error("Failed to load profiler data:", err))
      .finally(() => setLibraryLoaded(true));
  }, [loadLibrary]);

  useEffect(() => {
    if (!selectedYearId) return;
    let cancelled = false;
    profilerApi
      .getFolderCounts(yearParam)
      .then((next) => {
        if (!cancelled) setCounts(next);
      })
      .catch((err) => {
        console.error("Failed to load profiler counts:", err);
        if (cancelled) return;
        setCounts((prev) => prev);
        notify.error("Jumlah peserta belum termuat. Muat ulang halaman.");
      });
    return () => {
      cancelled = true;
    };
  }, [selectedYearId, yearParam, setCounts]);

  const activeFolder = useMemo(
    () =>
      selectedBatch
        ? (folders.find((f) => f.name === selectedBatch) ?? null)
        : null,
    [folders, selectedBatch],
  );

  // Batch dari URL yang tidak dikenal kembali ke ringkasan.
  useEffect(() => {
    if (loaded && selectedBatch && !activeFolder)
      selectBatch("", { replace: true });
  }, [loaded, selectedBatch, activeFolder, selectBatch]);

  // Tahun yang dipilihkan oleh folder ditulis ke URL supaya tautan lain di
  // halaman ini tetap di tahun itu.
  useEffect(() => {
    if (!loaded || !selectedYear || selectedYear.id === urlYear?.id) return;
    navigate({
      to: "/profiler",
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        tahun_ktp: yearParam ? selectedYear.year : undefined,
      }),
      replace: true,
    });
  }, [loaded, selectedYear, urlYear, yearParam, navigate]);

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
      .getPesertaByBatch(batchName, yearParam)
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
  }, [activeBatchName, pesertaReloadKey, yearParam, setPesertaMap]);

  /** Buka tahun lain; folder aktif ikut bila juga ada di tahun itu. */
  const openYear = (year: ProfilerYear, known = years) => {
    const keepsBatch =
      activeFolder &&
      allFolders.some(
        (f) => f.name === activeFolder.name && showsFolder(year.id, f),
      );
    setIsManageOpen(false);
    navigate({
      to: "/profiler",
      search: {
        ...(keepsBatch && {
          batch: activeFolder.name,
          ...(activeView && { view: activeView }),
        }),
        tahun_ktp:
          year.id === getProfilerCurrentYear(known, wibToday())?.id
            ? undefined
            : year.year,
      },
    });
  };

  const handleAddYear = async () => {
    try {
      const newYear = await profilerApi.createYear(newYearValue);
      // Tim dan peserta tahun baru dihitung server dari tahun sebelumnya.
      await loadLibrary();
      setShowAddYear(false);
      openYear(newYear, [...years, newYear]);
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
        .getFolderCounts(yearParam)
        .then(setCounts)
        .catch(() => notify.error("Gagal memperbarui jumlah peserta."));
    }
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [yearParam, setCounts]);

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
    [setCounts, setPesertaMap],
  );

  const reloadBatch = async (batchName: string) => {
    // Status kepegawaian juga mengubah daftar dan target di SIDAK dan TNA.
    clearRecentData();
    try {
      handlePesertaChange(
        batchName,
        await profilerApi.getPesertaByBatch(batchName, yearParam),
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
      // Folder yang kosong setelah pindah hanya tampil di tahun lamanya.
      void profilerApi
        .getFolders()
        .then(setFolders)
        .catch((err) => console.error("Failed to refresh folders:", err));
    },
    [setCounts, setPesertaMap],
  );
  const upcomingBirthdays = useMemo(
    () =>
      getUpcomingBirthdays(
        (batchPeserta ?? []).filter((p) => p.employment?.status !== "resigned"),
      ),
    [batchPeserta],
  );
  const activeYearLabel = useMemo(() => {
    return selectedYear ? cleanYearLabel(selectedYear.label) : null;
  }, [selectedYear]);

  const libraryNavProps = {
    years,
    folders,
    counts,
    selectedYearId,
    activeBatch: selectedBatch,
    isReadOnly,
    onSelectYear: (id: string) => {
      const year = years.find((y) => y.id === id);
      if (year) openYear(year);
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
        {loaded && isArchive && currentYear && (
          <div
            role="note"
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border bg-muted/40 px-4 py-2 text-label text-fg2 md:px-8"
          >
            <p>
              <span className="font-semibold text-foreground">
                Arsip {activeYearLabel}.
              </span>{" "}
              Susunan tim dan status per 31 Desember {selectedYear?.year}; data
              pribadi mengikuti versi terbaru.
            </p>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="min-h-[44px]"
              onClick={() => openYear(currentYear)}
            >
              Buka {cleanYearLabel(currentYear.label)}
            </Button>
          </div>
        )}
        {loaded && !showsOverview && (
          <div className="flex flex-col gap-3 border-b border-border px-4 py-3 md:px-8">
            <div className="flex flex-col gap-3 empty:hidden sm:flex-row sm:items-center">
              {folders.length > 0 && !task && (
                <div className="min-w-0 sm:flex-1">
                  <ProfilerPersonSearch
                    employment={employmentFilter}
                    yearLabel={activeYearLabel}
                    selectedYearId={selectedYearId}
                    folders={folders}
                    onOpenPeserta={openPeserta}
                  />
                </div>
              )}
              {activeFolder && !task && !queryParams.participant && (
                <label className="flex flex-wrap items-center gap-2 text-label">
                  Status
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
            </div>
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
                Memuat KTP…
              </div>
            ) : task === "tambah" ? (
              <ProfilerAddPage
                key={selectedBatch}
                batchName={activeFolder?.name ?? null}
                mode={queryParams.cara === "salin" ? "salin" : "manual"}
                members={batchPeserta}
                years={openYears}
                copySources={copySources}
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
                years={openYears}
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
                view={activeView}
                participantId={queryParams.participant ?? null}
                layout={queryParams.layout === "tabel" ? "tabel" : "kartu"}
                editing={queryParams.edit === "1"}
                peserta={batchPeserta ?? []}
                folders={folders}
                years={openYears}
                counts={counts}
                yearId={yearParam}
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
                Tambah, ubah nama, duplikat, atau hapus tim dan folder KTP.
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
                Tim dan peserta melanjutkan tahun sebelumnya, kecuali yang
                sudah berhenti sebelum tahun itu. Tahun sebelumnya menjadi
                arsip yang hanya bisa dilihat begitu tahun baru berjalan.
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
          folders={allFolders}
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
              const target = years.find((y) => y.id === newFolder.year_id);
              setDuplicateFolder(null);
              if (target) openYear(target);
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
