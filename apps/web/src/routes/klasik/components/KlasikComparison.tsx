import { useEffect, useReducer } from "react";
import type { KlasikReportRow, KlasikHistoryItem } from "@trainers/types";
import { Button } from "@/components/ui/button";
import { klasikApi } from "@/lib/klasik";
import { apiErrorMessage } from "@/lib/api";

type ComparisonState =
  | { status: "loading" }
  | { status: "failed"; message: string }
  | { status: "ready"; rows: [KlasikReportRow, KlasikReportRow][] };
export function Comparison({
  pair,
  back,
}: {
  pair: [KlasikHistoryItem, KlasikHistoryItem];
  back: () => void;
}) {
  const [state, dispatch] = useReducer(
    (_: ComparisonState, next: ComparisonState) => next,
    { status: "loading" },
  );
  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const [first, second] = await Promise.all(
          pair.map((item) => klasikApi.report(item.id)),
        );
        if (!current) return;
        const lookup = new Map(second.map((row) => [row.caseId, row]));
        const rows: [KlasikReportRow, KlasikReportRow][] = [];
        for (const row of first) {
          const match = lookup.get(row.caseId);
          if (match?.version === row.version) rows.push([row, match]);
        }
        if (
          rows.length !== first.length ||
          rows.length !== second.length ||
          rows.length !== pair[0].total ||
          rows.length !== pair[1].total
        ) {
          dispatch({
            status: "failed",
            message:
              "Isi atau versi kasus berbeda. Pilih dua latihan dengan kasus yang sama.",
          });
          return;
        }
        dispatch({ status: "ready", rows });
      } catch (error) {
        if (current)
          dispatch({
            status: "failed",
            message: apiErrorMessage(error, "Perbandingan belum bisa dimuat."),
          });
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, [pair]);
  return (
    <section className="grid min-w-0 gap-3">
      <Button className="justify-self-start" variant="outline" onClick={back}>
        Kembali ke riwayat
      </Button>
      {state.status === "loading" && <p role="status">Memuat perbandingan…</p>}
      {state.status === "failed" && <p role="alert">{state.message}</p>}
      {state.status === "ready" && (
        <table className="w-full table-fixed text-left text-body wrap-anywhere">
          <caption className="pb-3 text-left font-semibold">
            {pair[0].title}
          </caption>
          <thead>
            <tr>
              <th scope="col">Kasus</th>
              {pair.map((item) => (
                <th key={item.id} scope="col" className="p-1 align-top">
                  {item.participantName ?? "Anda"}
                  <span className="block text-caption font-normal text-fg2">
                    {new Date(item.updatedAt).toLocaleString("id-ID", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="bg-muted">
              <th scope="row" className="py-2">
                Tepat
              </th>
              {pair.map((item, i) => (
                <td className="p-1 font-semibold" key={item.id}>
                  {state.rows.filter((row) => row[i].passed).length} dari{" "}
                  {state.rows.length}
                </td>
              ))}
            </tr>
            {state.rows.map((row) => (
              <tr className="border-b" key={row[0].caseId}>
                <th scope="row" className="py-3 font-normal">
                  {row[0].title}
                </th>
                {row.map((entry, i) => (
                  <td className="p-1" key={pair[i].id}>
                    {entry.passed ? "Tepat" : "Belum tepat"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
