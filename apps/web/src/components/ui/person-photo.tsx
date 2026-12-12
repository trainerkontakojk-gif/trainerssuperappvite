import { useMemo } from "react";
import { cn } from "@/lib/utils";
import {
  getPhotoFrame,
  getPhotoImageStyle,
  type PhotoFrame,
} from "@/lib/photo-frame";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  type AvatarSize,
} from "./avatar";

/** Inisial dari dua kata pertama nama, huruf besar; "?" bila nama kosong. */
function personInitials(name: string | null | undefined): string {
  const letters = (name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
  return letters || "?";
}

const INITIALS_TEXT: Record<AvatarSize, string> = {
  xs: "text-caption",
  sm: "text-caption",
  md: "text-label",
  lg: "text-h3",
  xl: "text-h2",
  "2xl": "text-4xl",
  "3xl": "text-5xl",
};

interface PersonPhotoProps {
  /** Nama orang: dipakai untuk inisial dan, bila `alt` tidak diberikan, teks alternatif. */
  name: string | null | undefined;
  src: string | null | undefined;
  /** Id peserta Profiler, untuk posisi foto yang belum tersimpan di perangkat ini. */
  personId?: string | null;
  /** Posisi foto dari Profiler (`photo_frame`). */
  frame?: Partial<PhotoFrame> | null;
  size: AvatarSize;
  /** Teks alternatif. Kosongkan ("") bila nama sudah tertulis di sebelah foto. */
  alt?: string;
  /** Foto di daftar dimuat saat terlihat; kepala halaman langsung. */
  lazy?: boolean;
  className?: string;
}

/**
 * Foto orang dengan skala, bentuk bulat, posisi foto, dan inisial yang sama di
 * seluruh aplikasi (docs/design.md, "Foto orang").
 */
export function PersonPhoto({
  name,
  src,
  personId,
  frame,
  size,
  alt,
  lazy = false,
  className,
}: PersonPhotoProps) {
  const style = useMemo(
    () => getPhotoImageStyle(getPhotoFrame(personId, frame)),
    [personId, frame],
  );
  return (
    <Avatar size={size} className={cn("overflow-hidden", className)}>
      {src ? (
        <AvatarImage
          src={src}
          alt={alt ?? name ?? ""}
          style={style}
          loading={lazy ? "lazy" : undefined}
          decoding="async"
          referrerPolicy="no-referrer"
        />
      ) : null}
      <AvatarFallback
        className={cn("font-display font-semibold", INITIALS_TEXT[size])}
      >
        {personInitials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
