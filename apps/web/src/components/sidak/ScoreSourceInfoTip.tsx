import { InfoTip } from "./InfoTip";

/** Tombol ⓘ di setiap skor bulanan SIDAK: asal skor dan bedanya dengan Control Monitoring QA. */
export function ScoreSourceInfoTip({ className }: { className?: string }) {
  return (
    <InfoTip label="Tentang skor ini" className={className}>
      Skor ini dihitung SuperApp dari temuan SIDAK, yaitu rata-rata 5 tiket
      dengan pengurang skor terbesar di bulan itu. Skor Control Monitoring QA
      memakai tiket yang dipilih berdasarkan keputusan internal QA, jadi
      angkanya bisa berbeda.
    </InfoTip>
  );
}
