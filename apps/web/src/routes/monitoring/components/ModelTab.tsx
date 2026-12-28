import { useState, useEffect } from "react";
import {
  AiModelPolicyItem,
  AiModelPolicyAuditEntry,
  can,
  normalizeRole,
} from "@trainers/types";
import { Button } from "../../../components/ui/button";
import { aiClient, unwrapResponse } from "../../../lib/api";
import { notify } from "../../../lib/toast";
import { ConfirmDialog } from "../../dashboard/components/management/ConfirmDialog";
import { ModelEditDialog } from "./ModelEditDialog";
import { useAuthStore } from "../../../store/authStore";
import { formatPricingDate, mapError } from "../utils/formatting";
import { ThinkingPolicySection } from "./ThinkingPolicySection";

interface ModelTabProps {
  onNavigateToPricing: () => void;
}

export function ModelTab({ onNavigateToPricing }: ModelTabProps) {
  const profile = useAuthStore((s) => s.profile);
  const canWrite = can(normalizeRole(profile?.role), "monitoring.models.write");

  const [policies, setPolicies] = useState<AiModelPolicyItem[]>([]);
  const [audits, setAudits] = useState<AiModelPolicyAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [editingPolicy, setEditingPolicy] = useState<AiModelPolicyItem | null>(null);
  const [revertingPolicy, setRevertingPolicy] = useState<AiModelPolicyItem | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [modelsRes, auditRes] = await Promise.all([
        unwrapResponse(await aiClient["monitoring/models"].$get()),
        unwrapResponse(await aiClient["monitoring/models/audit"].$get()),
      ]);
      setPolicies(modelsRes.items);
      setAudits(auditRes.items);
    } catch (err) {
      notify.error("Gagal memuat pengaturan model.", mapError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleSaveModel = async (task: string, modelId: string) => {
    try {
      setBusy(true);
      await unwrapResponse(
        await aiClient["monitoring/models/:task"].$put({
          param: { task },
          json: { modelId },
        }),
      );
      notify.success("Model berhasil diperbarui.");
      setEditingPolicy(null);
      await fetchData();
    } catch (err) {
      notify.error("Gagal menyimpan model.", mapError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevertToDefault = async () => {
    if (!revertingPolicy) return;
    try {
      setBusy(true);
      await unwrapResponse(
        await aiClient["monitoring/models/:task"].$delete({
          param: { task: revertingPolicy.task },
        }),
      );
      notify.success("Pengaturan dikembalikan ke bawaan sistem.");
      setRevertingPolicy(null);
      await fetchData();
    } catch (err) {
      notify.error("Gagal mengembalikan ke bawaan.", mapError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-label font-semibold text-foreground">
            Model AI per tugas
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-label max-sm:block">
            <thead className="border-b border-border bg-muted/40 text-caption max-sm:sr-only text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Tugas</th>
                <th className="px-4 py-2.5 font-medium">Model aktif</th>
                <th className="px-4 py-2.5">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border max-sm:block">
              {policies.map((p) => {
                const isCustom = p.source === "policy";
                return (
                  <tr
                    key={p.task}
                    className="hover:bg-muted/20 max-sm:grid max-sm:gap-y-2 max-sm:px-4 max-sm:py-3"
                  >
                    <td className="px-4 py-2.5 max-sm:p-0">
                      <div className="font-medium text-foreground">{p.label}</div>
                      <div className="mt-0.5 text-caption text-muted-foreground">
                        {p.description}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 max-sm:p-0">
                      <div className="font-mono text-caption font-semibold text-foreground">
                        {p.modelId}
                      </div>
                      <div className="text-caption text-muted-foreground">
                        {isCustom
                          ? `Diubah ${p.updatedAt ? formatPricingDate(p.updatedAt) : "admin"} · bawaan ${p.codeDefault}`
                          : "Bawaan sistem"}
                      </div>
                    </td>
                    <td className="px-4 py-2 text-right max-sm:p-0">
                      <div className="flex items-center justify-end gap-2 max-sm:flex-row-reverse">
                        {isCustom && canWrite && (
                          <Button
                            type="button"
                            variant="ghost"
                            className="min-h-[44px]"
                            onClick={() => setRevertingPolicy(p)}
                            disabled={busy}
                          >
                            Pakai bawaan
                          </Button>
                        )}
                        {canWrite && (
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-[44px]"
                            onClick={() => setEditingPolicy(p)}
                            disabled={busy}
                          >
                            Ubah
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {policies.length === 0 && !loading && (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">
                    Belum ada data konfigurasi model.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ThinkingPolicySection canWrite={canWrite} />

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border px-4 py-3">
          <h3 className="text-label font-semibold text-foreground">
            20 perubahan model terakhir
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-caption max-sm:block">
            <thead className="border-b border-border/80 bg-muted/40 text-muted-foreground max-sm:sr-only">
              <tr>
                <th className="px-4 py-2 font-medium">Waktu</th>
                <th className="px-4 py-2 font-medium">Tugas</th>
                <th className="px-4 py-2 font-medium">Model lama → baru</th>
                <th className="px-4 py-2 font-medium">Oleh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border max-sm:block">
              {audits.map((a) => (
                <tr key={a.id} className="max-sm:block max-sm:px-4 max-sm:py-2.5">
                  <td className="px-4 py-2 text-muted-foreground max-sm:p-0 max-sm:inline max-sm:mr-2">
                    {formatPricingDate(a.changedAt)}
                  </td>
                  <td className="px-4 py-2 font-medium text-foreground max-sm:p-0 max-sm:block">
                    {policies.find((p) => p.task === a.task)?.label ?? a.task}
                  </td>
                  <td className="px-4 py-2 font-mono text-caption max-sm:p-0 max-sm:block">
                    <span className="text-muted-foreground">{a.oldModelId || "-"}</span>
                    {" → "}
                    <span className="font-semibold text-foreground">{a.newModelId}</span>
                  </td>
                  <td className="px-4 py-2 text-muted-foreground max-sm:p-0 max-sm:inline max-sm:mr-2">
                    {a.changedByName || a.changedBy || "Sistem"}
                  </td>
                </tr>
              ))}
              {audits.length === 0 && !loading && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
                    Belum ada riwayat perubahan model.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ModelEditDialog
        policy={editingPolicy}
        open={Boolean(editingPolicy)}
        onOpenChange={(open) => !open && setEditingPolicy(null)}
        onSave={handleSaveModel}
        onNavigateToPricing={onNavigateToPricing}
        busy={busy}
      />

      <ConfirmDialog
        open={Boolean(revertingPolicy)}
        onOpenChange={(open) => !open && setRevertingPolicy(null)}
        title="Kembalikan ke bawaan sistem?"
        description={`Model untuk "${revertingPolicy?.label}" akan dikembalikan ke model bawaan (${revertingPolicy?.codeDefault}).`}
        confirmLabel="Kembalikan"
        onConfirm={handleRevertToDefault}
      />
    </div>
  );
}
