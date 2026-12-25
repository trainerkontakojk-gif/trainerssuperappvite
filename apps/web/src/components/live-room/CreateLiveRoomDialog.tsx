import { useEffect, useReducer, useState, type ReactNode } from "react";
import {
  LIVE_ROOM_MAX_PARTICIPANTS,
  type AssignableParticipant,
  type LiveRoomEntry,
} from "@trainers/types";
import { ApiError } from "@/lib/api";
import { liveRoomsApi } from "@/lib/live-rooms";
import { simulationAssignmentsApi } from "@/lib/simulation-assignments";
import { useAuthStore } from "@/store/authStore";
import { ketikApi } from "@/routes/ketik/ketikApi";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SettingsDropdown } from "@/components/settings/SettingsDropdown";
import {
  checklistClass,
  ParticipantChecklist,
} from "@/components/simulation/assignment/ParticipantChecklist";

type Choices = {
  participants: AssignableParticipant[];
  scenarios: { value: string; label: string }[];
};
type State =
  | { status: "memuat" }
  | { status: "gagal" }
  | { status: "siap"; choices: Choices; error: string | null }
  | { status: "menyimpan"; choices: Choices };
type Event =
  | { type: "reload" }
  | { type: "loaded"; choices: Choices }
  | { type: "load-failed" }
  | { type: "save" }
  | { type: "save-failed"; error: string };

function reducer(state: State, event: Event): State {
  switch (event.type) {
    case "reload":
      return { status: "memuat" };
    case "loaded":
      return { status: "siap", choices: event.choices, error: null };
    case "load-failed":
      return { status: "gagal" };
    case "save":
      return state.status === "siap"
        ? { status: "menyimpan", choices: state.choices }
        : state;
    case "save-failed":
      return state.status === "menyimpan"
        ? { status: "siap", choices: state.choices, error: event.error }
        : state;
  }
}

const ENTRIES: { value: LiveRoomEntry; title: string; detail: string }[] = [
  {
    value: "terbuka",
    title: "Tanpa kode, langsung masuk",
    detail: "Semua akun SuperApp yang sudah login",
  },
  {
    value: "kode",
    title: "Pakai kode",
    detail: "Hanya akun yang diberi kode oleh trainer",
  },
  {
    value: "proyektor",
    title: "Layar proyektor saja",
    detail: "Akun lain tidak bisa masuk",
  },
];

function Choice({
  type,
  name,
  title,
  detail,
  checked,
  onChange,
}: {
  type: "radio" | "checkbox";
  name: string;
  title: string;
  detail: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center gap-3 px-3.5 py-2 hover:bg-muted/50">
      <input
        type={type}
        name={name}
        className="size-[18px] shrink-0 accent-foreground"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="flex min-w-0 flex-col">
        <span className="text-label font-semibold text-foreground">
          {title}
        </span>
        <span className="text-caption text-fg2">{detail}</span>
      </span>
    </label>
  );
}

function Group({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-label font-semibold text-foreground">
        {legend}
      </legend>
      {children}
    </fieldset>
  );
}

export function CreateLiveRoomDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const userId = useAuthStore((store) => store.session?.user.id);
  const [state, dispatch] = useReducer(reducer, { status: "memuat" });
  const [name, setName] = useState("");
  const [scenarioId, setScenarioId] = useState<string | null>(null);
  const [people, setPeople] = useState<ReadonlySet<string>>(new Set());
  const [entry, setEntry] = useState<LiveRoomEntry>("terbuka");
  const [guestLink, setGuestLink] = useState(false);
  const [maskNames, setMaskNames] = useState(true);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const loading = state.status === "memuat";
  const saving = state.status === "menyimpan";

  useEffect(() => {
    if (!loading) return;
    let cancelled = false;
    Promise.all([
      simulationAssignmentsApi.participants(),
      ketikApi.getSettings(userId),
    ])
      .then(([participants, settings]) => {
        if (cancelled) return;
        dispatch({
          type: "loaded",
          choices: {
            participants,
            scenarios: settings.scenarios.map(({ id, title }) => ({
              value: id,
              label: title,
            })),
          },
        });
      })
      .catch(() => {
        if (!cancelled) dispatch({ type: "load-failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [loading, userId]);

  const complete = name.trim() !== "" && scenarioId !== null && people.size > 0;
  const create = async () => {
    if (state.status !== "siap" || !complete) return;
    dispatch({ type: "save" });
    try {
      const { id } = await liveRoomsApi.create({
        name: name.trim(),
        scenarioId,
        participantIds: [...people],
        entry,
        guestLink,
        maskNames,
      });
      onCreated(id);
    } catch (error) {
      dispatch({
        type: "save-failed",
        error:
          error instanceof ApiError
            ? error.message
            : "Ruang belum terbuat. Coba lagi.",
      });
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-busy={loading || saving}
        className="flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-xl flex-col gap-0 overflow-hidden bg-background p-0 sm:max-w-xl"
      >
        <header className="shrink-0 border-b border-border bg-card px-5 py-4 sm:px-6">
          <DialogTitle className="text-h3 tracking-tight">
            Buat ruang nonton
          </DialogTitle>
          <DialogDescription className="text-caption text-fg2">
            Simulasi KETIK pertama yang dimulai peserta ini otomatis masuk ke
            ruang.
          </DialogDescription>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
          {state.status === "memuat" && (
            <p role="status" className="text-body text-fg2">
              Memuat peserta dan skenario…
            </p>
          )}
          {state.status === "gagal" && (
            <div role="alert" className="flex flex-col items-start gap-3">
              <p className="text-body">
                Peserta dan skenario belum bisa dimuat.
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-4"
                onClick={() => dispatch({ type: "reload" })}
              >
                Coba lagi
              </Button>
            </div>
          )}
          {"choices" in state && (
            <>
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="nama-ruang"
                  className="text-label font-semibold text-foreground"
                >
                  Nama ruang
                </label>
                <Input
                  id="nama-ruang"
                  value={name}
                  maxLength={80}
                  placeholder="Latihan Batch 12"
                  onChange={(event) => setName(event.target.value)}
                  className="h-[44px] bg-background"
                />
              </div>
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="skenario-ruang"
                  className="text-label font-semibold text-foreground"
                >
                  Skenario KETIK
                </label>
                <SettingsDropdown
                  id="skenario-ruang"
                  label="Skenario KETIK"
                  value={scenarioId}
                  options={state.choices.scenarios}
                  onValueChange={setScenarioId}
                  placeholder="Pilih skenario"
                  container={container}
                />
              </div>
              <Group
                legend={`Peserta yang tampil (${people.size} dari ${LIVE_ROOM_MAX_PARTICIPANTS})`}
              >
                <div className="[&_ul]:max-h-72 [&_ul]:overflow-y-auto">
                  <ParticipantChecklist
                    id="ruang"
                    participants={state.choices.participants}
                    selected={people}
                    limit={LIVE_ROOM_MAX_PARTICIPANTS}
                    disabled={saving}
                    container={container}
                    onToggle={(id) => {
                      const next = new Set(people);
                      if (!next.delete(id)) next.add(id);
                      setPeople(next);
                    }}
                  />
                </div>
              </Group>
              <Group legend="Yang bisa menonton">
                <div className={checklistClass}>
                  {ENTRIES.map(({ value, title, detail }) => (
                    <Choice
                      key={value}
                      type="radio"
                      name="cara-masuk"
                      title={title}
                      detail={detail}
                      checked={entry === value}
                      onChange={() => setEntry(value)}
                    />
                  ))}
                </div>
              </Group>
              <Group legend="Tamu tanpa akun">
                <div className={checklistClass}>
                  <Choice
                    type="checkbox"
                    name="tautan-tamu"
                    title="Buat tautan tamu"
                    detail="Untuk undangan yang tidak punya akun"
                    checked={guestLink}
                    onChange={setGuestLink}
                  />
                  <Choice
                    type="checkbox"
                    name="samarkan-nama"
                    title="Samarkan nama peserta bagi tamu"
                    detail="Tamu melihat Peserta 1, Peserta 2. Nama yang diketik di dalam chat tetap terlihat."
                    checked={maskNames}
                    onChange={setMaskNames}
                  />
                </div>
              </Group>
            </>
          )}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-card px-5 py-3 sm:px-6">
          {state.status === "siap" && state.error && (
            <p
              role="alert"
              className="min-w-0 flex-1 basis-full text-label text-destructive-text sm:basis-0"
            >
              {state.error}
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px] px-4"
            disabled={saving}
            onClick={onClose}
          >
            Batal
          </Button>
          <Button
            type="button"
            className="min-h-[44px] px-4 max-sm:flex-1"
            disabled={state.status !== "siap" || !complete}
            onClick={() => void create()}
          >
            {saving ? "Membuka…" : "Buka ruang"}
          </Button>
        </footer>
        <div ref={setContainer} className="contents" />
      </DialogContent>
    </Dialog>
  );
}
