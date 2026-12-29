import type { ReactNode } from "react";
import type {
  KlasikApplication,
  KlasikDukcapilRow,
  KlasikField,
} from "@trainers/types";
import { cn } from "@/lib/utils";
import {
  cellClass,
  headRowClass,
  sectionTitleClass,
  stripedClass,
  tableClass,
} from "./idebkuStyles";
import { TableFooter } from "./IdebkuShell";

const dataTableClass = cn(tableClass, stripedClass, "table-fixed");
const rowHeadClass = cn(cellClass, "font-normal");

function DataTable({ fields }: { fields: readonly KlasikField[] }) {
  return (
    <table aria-label="Data Diri" className={dataTableClass}>
      <tbody>
        {fields.map(({ label, value }) => (
          <tr key={label}>
            <th scope="row" className={rowHeadClass}>
              {label}
            </th>
            <td className={cn(cellClass, "wrap-anywhere")}>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DukcapilTable({
  rows,
  checked,
}: {
  rows: readonly KlasikDukcapilRow[];
  checked: boolean;
}) {
  const withValue = rows.some((row) => row.value);
  return (
    <table
      aria-label="Verifikasi Dukcapil"
      aria-live="polite"
      className={dataTableClass}
    >
      <thead>
        <tr className={headRowClass}>
          <th scope="col" className={rowHeadClass}>
            Parameter
          </th>
          {withValue && (
            <th scope="col" className={rowHeadClass}>
              Isi
            </th>
          )}
          <th scope="col" className={rowHeadClass}>
            Hasil Verifikasi Dukcapil
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.parameter}>
            <th scope="row" className={rowHeadClass}>
              {row.parameter}
            </th>
            {withValue && (
              <td className={cn(cellClass, "wrap-anywhere")}>
                {checked && row.value}
              </td>
            )}
            <td className={cellClass}>{checked && row.result}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-2">
      <h2 className={sectionTitleClass}>{title}</h2>
      {children}
    </section>
  );
}

/** Data Diri dan hasil Dukcapil; dipakai latihan dan pratinjau Pengaturan. */
export function ApplicationData({
  item,
  dukcapilChecked,
  dukcapilAction,
}: {
  item: KlasikApplication;
  dukcapilChecked: boolean;
  dukcapilAction?: ReactNode;
}) {
  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:gap-6">
      <Section title="Data Diri">
        <DataTable fields={item.fields} />
      </Section>
      {item.dukcapil && (
        <Section title="Verifikasi Dukcapil">
          <div>
            <DukcapilTable rows={item.dukcapil} checked={dukcapilChecked} />
            <TableFooter total={item.dukcapil.length} />
          </div>
          {dukcapilAction}
        </Section>
      )}
    </div>
  );
}
