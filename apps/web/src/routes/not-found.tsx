import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@/components/ui/button";
import { SystemPage } from "@/components/ui/system-page";

export default function NotFoundPage() {
  return (
    <SystemPage
      code="404"
      title="Halaman tidak ditemukan"
      description="Alamat ini tidak ada atau sudah dipindahkan. Kembali ke Beranda untuk melanjutkan."
      actions={
        <Link to="/" className={buttonVariants({ size: "lg", className: "min-h-[44px]" })}>
          Kembali ke Beranda
        </Link>
      }
    />
  );
}
