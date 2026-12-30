import { useState } from "react";
import type {
  KlasikFile,
  KlasikIdentityCard,
  KlasikPersonPose,
  KlasikPhoto,
  KlasikUpload,
} from "@trainers/types";
import { cn } from "@/lib/utils";
import { DocumentWindows, type ViewerDocument } from "./DocumentWindows";
import { useDocumentWindows } from "./useDocumentWindows";
import {
  cellClass,
  controlLabelClass,
  focusClass,
  headRowClass,
  linkClass,
  tableClass,
} from "./idebkuStyles";

/**
 * Ilustrasi pengganti foto: tidak ada wajah atau KTP orang sungguhan. Warnanya
 * dari token `--photo-*` dan tetap sama di tema gelap, seperti foto.
 */
function IdentityCardArt({
  card,
  zoom,
}: {
  card: KlasikIdentityCard;
  /** Potong tepat di kartunya supaya tulisannya terbaca. */
  zoom?: boolean;
}) {
  const rows = [
    ["NIK", card.nik],
    ["Nama", card.name],
    ["TTL", card.birth],
    ["Kelamin", card.gender],
    ["Alamat", card.street],
    ["RT/RW", card.rtRw],
    ["Kel/Desa", card.village],
    ["Kecamatan", card.district],
  ];
  const hair = card.gender === "PEREMPUAN" ? "panjang" : "pendek";
  return (
    <svg
      role="img"
      aria-label={
        card.blurred
          ? "KTP latihan, tulisannya buram dan tidak terbaca"
          : `KTP latihan. ${rows.map(([label, value]) => `${label} ${value}`).join(", ")}, foto berambut ${hair}`
      }
      viewBox={zoom ? "8 104 228 150" : "0 0 244 352"}
      className="block w-full"
    >
      <path d="M0 0h244v352H0z" className="fill-(--photo-desk)" />
      <path
        d="M0 60 244 30M0 300l244-34M0 188l244-32"
        className="stroke-(--photo-desk-line)"
        strokeWidth="3"
      />
      {/* Telapak di bawah kartu, jempol di atasnya. */}
      <path
        d="M150 352c-8-40-46-58-50-92l96-12c26 14 30 60 32 104z"
        className="fill-(--photo-skin-shade)"
      />
      <rect
        x="14"
        y="110"
        width="216"
        height="138"
        rx="7"
        className="fill-(--photo-card)"
      />
      <g style={card.blurred ? { filter: "blur(3px)" } : undefined}>
        <text
          x="122"
          y="126"
          textAnchor="middle"
          fontSize="8.5"
          fontWeight="700"
          className="fill-(--photo-ink)"
        >
          KTP LATIHAN
        </text>
        {rows.map(([label, value], index) => (
          <text
            key={label}
            x="22"
            y={143 + index * 13}
            fontSize="7"
            className="fill-(--photo-ink)"
          >
            {label}
            <tspan
              x="58"
              fontWeight="600"
              // Empat baris pertama berhenti di pasfoto, sisanya di tepi kartu.
              {...fitText(`: ${value}`, index < 4 ? 118 : 166)}
            >
              : {value}
            </tspan>
          </text>
        ))}
        <rect
          x="180"
          y="134"
          width="42"
          height="54"
          className="fill-(--photo-card-back)"
        />
        {card.gender === "PEREMPUAN" && (
          <path
            d="M188 180c-2-52 28-52 26 0z"
            className="fill-(--photo-hair)"
          />
        )}
        <ellipse
          cx="201"
          cy="155"
          rx="10"
          ry="12"
          className="fill-(--photo-skin)"
        />
        <path
          d="M190 154c-2-20 24-20 22 0-4-8-18-8-22 0z"
          className="fill-(--photo-hair)"
        />
        <path d="M184 188a17 18 0 0 1 34 0z" className="fill-(--photo-shirt)" />
      </g>
      <path
        d="M176 300c-6-26 0-50 12-66 8-9 22-2 18 10-6 18-4 32 2 50z"
        className="fill-(--photo-skin)"
      />
    </svg>
  );
}

/** Rapatkan huruf hanya bila teksnya lebih lebar dari tempatnya. */
const fitText = (text: string, width: number) =>
  text.length * 4.7 > width
    ? { textLength: width, lengthAdjust: "spacingAndGlyphs" as const }
    : {};

/** Telapak menghadap kamera; jari kelima adalah jempol. */
function RaisedHand({ fingers }: { fingers: number }) {
  return (
    <g
      className="fill-(--photo-skin) stroke-(--photo-skin-shade)"
      strokeWidth="1.5"
      strokeLinejoin="round"
    >
      <path d="M32 352c4-30 6-52 4-84h42c0 34 6 56 14 84z" />
      {fingers === 5 && (
        <rect
          x="78"
          y="204"
          width="15"
          height="50"
          rx="7.5"
          transform="rotate(34 85 250)"
        />
      )}
      {Array.from({ length: Math.min(fingers, 4) }, (_, index) => (
        <rect
          key={index}
          x={27 + index * 15}
          y={[172, 160, 164, 182][index]}
          width="14"
          height="80"
          rx="7"
          transform={`rotate(${(index - 1.5) * 5} ${34 + index * 15} 240)`}
        />
      ))}
      <path d="M26 236q0-14 14-14h36q14 0 14 14v26q0 24-20 28H44q-18-6-18-28z" />
      {fingers < 5 && (
        <path d="M84 238c-14 2-26 10-34 22-4 8 6 14 13 8l24-16z" />
      )}
      <path d="M36 262q18-14 40-8" className="fill-none" />
    </g>
  );
}

function HeldCard() {
  return (
    <g>
      <path
        d="M26 352c2-30 10-48 26-64l40 6c10 18 12 38 12 58z"
        className="fill-(--photo-skin-shade)"
      />
      <g transform="rotate(-4 66 262)">
        <rect
          x="16"
          y="230"
          width="98"
          height="62"
          rx="4"
          className="fill-(--photo-card)"
        />
        <path
          d="M24 244h46M24 253h38M24 262h44M24 271h34"
          className="stroke-(--photo-ink)"
          strokeWidth="2"
          opacity="0.6"
        />
        <rect
          x="84"
          y="240"
          width="22"
          height="28"
          className="fill-(--photo-card-back)"
        />
        <ellipse
          cx="95"
          cy="252"
          rx="6"
          ry="7"
          className="fill-(--photo-skin)"
        />
      </g>
      <path
        d="M52 318c-4-16 0-30 10-40 7-5 15 1 12 9-5 12-4 20 0 30z"
        className="fill-(--photo-skin)"
      />
    </g>
  );
}

function PersonArt({ pose }: { pose: KlasikPersonPose }) {
  const long = pose.hair === "long";
  const who = `Ilustrasi pemohon berambut ${long ? "panjang" : "pendek"}${pose.glasses ? " dan berkacamata" : ""}`;
  return (
    <svg
      role="img"
      aria-label={
        pose.fingers
          ? `${who} memperagakan angka ${pose.fingers} di samping wajah`
          : `${who} memegang KTP di samping wajah`
      }
      viewBox="0 0 244 352"
      className="block w-full"
    >
      <path d="M0 0h244v352H0z" className="fill-(--photo-wall)" />
      <path d="M0 0h70v352H0z" className="fill-(--photo-wall-shade)" />
      {long && (
        <path
          d="M92 150c-4-60 20-98 60-98s66 38 62 98l8 120H84z"
          className="fill-(--photo-hair)"
        />
      )}
      <path
        d="M58 352c2-62 24-88 66-98h56c42 10 60 36 64 98z"
        className="fill-(--photo-shirt)"
      />
      <path
        d="M130 216h44v40q-22 26-44 0z"
        className="fill-(--photo-skin-shade)"
      />
      <ellipse
        cx="104"
        cy="158"
        rx="8"
        ry="14"
        className="fill-(--photo-skin-shade)"
      />
      <ellipse
        cx="200"
        cy="158"
        rx="8"
        ry="14"
        className="fill-(--photo-skin-shade)"
      />
      <path
        d="M104 142c0-44 20-66 48-66s48 22 48 66c0 52-20 92-48 92s-48-40-48-92z"
        className="fill-(--photo-skin)"
      />
      <path
        d={
          long
            ? "M98 160c-6-62 18-98 54-98s60 36 54 98c-8-26-24-48-46-56-22 6-50 20-62 56z"
            : "M100 142c-8-52 16-82 54-82s56 32 50 82c-4-16-8-26-16-34-24 4-52 2-70-4-10 10-14 22-18 38z"
        }
        className="fill-(--photo-hair)"
      />
      <path
        d="M120 141q10-6 20-1M164 140q10-5 20 1"
        className="fill-none stroke-(--photo-hair)"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <ellipse cx="131" cy="155" rx="8" ry="4.5" className="fill-white" />
      <ellipse cx="173" cy="155" rx="8" ry="4.5" className="fill-white" />
      <circle cx="131" cy="155" r="4" className="fill-(--photo-hair)" />
      <circle cx="173" cy="155" r="4" className="fill-(--photo-hair)" />
      {pose.glasses && (
        <path
          d="M118 155a13 11 0 1 0 26 0a13 11 0 1 0-26 0M160 155a13 11 0 1 0 26 0a13 11 0 1 0-26 0M144 153q8-4 16 0M118 153l-14-3M186 153l14-3"
          className="fill-none stroke-(--photo-ink)"
          strokeWidth="3"
        />
      )}
      <path
        d="M151 158c-1 12-6 18-6 22 2 5 12 5 15 0"
        className="fill-none stroke-(--photo-skin-shade)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M136 202q16-6 32 0-16 12-32 0z" className="fill-(--photo-lip)" />
      {pose.fingers ? <RaisedHand fingers={pose.fingers} /> : <HeldCard />}
    </svg>
  );
}

function LostUpload() {
  return (
    <span className="block max-w-[320px] p-4 text-body text-fg2">
      Berkas tidak bisa dibuka. Muat ulang halaman; bila tetap gagal, unggah
      ulang di Pengaturan.
    </span>
  );
}

/** Berkas unggahan trainer, apa adanya. */
function UploadedImage({
  upload,
  label,
  zoom,
}: {
  upload: KlasikUpload;
  label: string;
  zoom?: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!upload.url || failedUrl === upload.url) return <LostUpload />;
  return (
    <img
      src={upload.url}
      alt={label}
      onError={() => setFailedUrl(upload.url)}
      className={cn(
        "block",
        zoom
          ? "max-w-none"
          : "aspect-[244/352] w-full bg-(--photo-desk) object-contain",
      )}
    />
  );
}

function PhotoArt({ photo, zoom }: { photo: KlasikPhoto; zoom?: boolean }) {
  if (photo.kind === "upload")
    return <UploadedImage upload={photo} label={photo.label} zoom={zoom} />;
  return photo.kind === "identity" ? (
    <IdentityCardArt card={photo.card} zoom={zoom} />
  ) : (
    <PersonArt pose={photo.pose} />
  );
}

function FileContent({ file }: { file: KlasikFile }) {
  if (file.kind === "upload")
    return <UploadedImage upload={file} label={file.label} zoom />;
  const fields = (
    <dl
      className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 border border-border p-5 text-body"
      style={file.blurred ? { filter: "blur(5px)" } : undefined}
    >
      {file.fields.map(({ label, value }) => (
        <div key={label} className="contents">
          <dt className="text-fg2">{label}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
  return file.blurred ? (
    <div
      role="img"
      aria-label={`${file.label}, tulisannya buram dan tidak terbaca`}
      className="select-none"
    >
      {fields}
    </div>
  ) : (
    fields
  );
}

const isPdf = (file: KlasikFile) =>
  file.kind === "upload" && file.format === "pdf" && Boolean(file.url);

/** PDF dibuka di tab baru; yang lain di jendela dokumen. */
function FileLink({ file, onOpen }: { file: KlasikFile; onOpen: () => void }) {
  const className = cn(
    linkClass,
    "inline-flex min-h-[44px] items-center text-left lg:min-h-[32px]",
  );
  return file.kind === "upload" && isPdf(file) ? (
    <a
      href={file.url ?? undefined}
      target="_blank"
      rel="noreferrer"
      className={className}
    >
      {file.file}
    </a>
  ) : (
    <button type="button" onClick={onOpen} className={className}>
      {file.file}
    </button>
  );
}

/** Ilustrasi digambar selebar ini; unggahan memakai ukuran aslinya. */
const photoDocument = (photo: KlasikPhoto): ViewerDocument => ({
  label: photo.label,
  portrait: photo.kind !== "identity" && photo.kind !== "upload",
  content: (
    <div className={photo.kind === "upload" ? undefined : "w-[488px]"}>
      <PhotoArt photo={photo} zoom />
    </div>
  ),
});

const fileDocument = (file: KlasikFile): ViewerDocument => ({
  label: file.label,
  portrait: false,
  content: (
    <div
      className={
        file.kind === "upload" ? undefined : "w-[488px] bg-surface-elevated"
      }
    >
      <FileContent file={file} />
    </div>
  ),
});

export function ApplicantDocuments({
  photos,
  files = [],
}: {
  photos: readonly KlasikPhoto[];
  files?: readonly KlasikFile[];
}) {
  const viewer = useDocumentWindows();
  const viewable = files.filter((file) => !isPdf(file));
  const documents = [
    ...photos.map(photoDocument),
    ...viewable.map(fileDocument),
  ];
  return (
    <section
      aria-label="Dokumen permohonan"
      className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
    >
      {photos.map((photo, index) => (
        <figure key={photo.label} className="flex flex-col gap-2">
          <figcaption
            className={cn(controlLabelClass, "flex flex-1 items-end")}
          >
            {photo.label}
          </figcaption>
          <button
            type="button"
            aria-label={`Perbesar ${photo.label}`}
            onClick={() => viewer.open(index)}
            className={cn("cursor-zoom-in border border-border", focusClass)}
          >
            <PhotoArt photo={photo} />
            <span className="flex min-h-[32px] items-center px-2 text-caption text-(--idebku-link)">
              {photo.file}
            </span>
          </button>
        </figure>
      ))}
      {files.length > 0 && (
        <div className="flex flex-col gap-5">
          {files.map((file) => (
            <div key={file.file}>
              <p className={cn(controlLabelClass, "mb-2")}>{file.label}</p>
              <table className={tableClass}>
                <thead>
                  <tr className={cn(headRowClass, "text-left")}>
                    <th scope="col" className={cn(cellClass, "font-normal")}>
                      Nama File
                    </th>
                    <th
                      scope="col"
                      className={cn(cellClass, "w-20 text-right font-normal")}
                    >
                      Size
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className={cn(cellClass, "py-0")}>
                      <FileLink
                        file={file}
                        onOpen={() =>
                          viewer.open(photos.length + viewable.indexOf(file))
                        }
                      />
                    </td>
                    <td className={cn(cellClass, "text-right align-middle")}>
                      {file.kind === "sample" ? file.size : "-"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
      <DocumentWindows documents={documents} viewer={viewer} />
    </section>
  );
}
