import { Link } from "@tanstack/react-router";
import { Button, buttonVariants } from "@/components/ui/button";
import { SystemPage } from "@/components/ui/system-page";
import { getHomePath } from "../lib/app-config";
import { useAuthStore } from "../store/authStore";

export default function UnauthorizedPage() {
  const home = getHomePath(useAuthStore((s) => s.profile?.role));
  return (
    <SystemPage
      code="403"
      title="Akses Ditolak"
      description="Anda tidak memiliki izin untuk membuka halaman ini. Hubungi admin bila Anda membutuhkan akses."
      actions={
        <>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="min-h-[44px]"
            onClick={() => window.history.back()}
          >
            Kembali
          </Button>
          <Link to={home} className={buttonVariants({ size: "lg", className: "min-h-[44px]" })}>
            {home === "/dashboard" ? "Ke Beranda" : "Ke SIDAK saya"}
          </Link>
        </>
      }
    />
  );
}
