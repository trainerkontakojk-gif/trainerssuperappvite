import { AssignmentDialog } from "@/components/simulation/assignment/AssignmentDialog";
import { klasikApi } from "@/lib/klasik";

const load = async () => {
  const [assignments, packages] = await Promise.all([
    klasikApi.assignments(),
    klasikApi.packages(),
  ]);
  return {
    assignments,
    options: packages.map(({ id, title, caseCount }) => ({
      id,
      title,
      detail: caseCount ? `${caseCount} kasus` : "Belum ada kasus aktif",
      disabled: caseCount === 0,
    })),
  };
};

/** Paket kasus verifikasi per peserta: plans/markdown/klasik-penugasan.md. */
export function KlasikAssignmentDialog({ onClose }: { onClose: () => void }) {
  return (
    <AssignmentDialog
      title="Penugasan KLASIK"
      description="Paket kasus melekat ke peserta resmi dan terpakai otomatis di perangkat mana pun."
      optionsTitle="2. Pilih satu paket kasus"
      optionsLabel="Paket kasus"
      optionsNote="Paket dipakai untuk verifikasi. Walk-in tidak memakai paket, jadi selalu bisa dipilih."
      removeNote="Peserta tidak bisa memulai Verifikasi saja sampai ditugaskan lagi. Riwayat latihannya tetap ada."
      single
      load={load}
      onAssign={(participantIds, [packageId]) =>
        klasikApi.assignPackage({ participantIds, packageId })
      }
      onRemove={klasikApi.removeAssignments}
      onClose={onClose}
    />
  );
}
