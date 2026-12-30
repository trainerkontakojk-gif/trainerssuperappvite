import type { Page } from "@playwright/test";
import {
  isKlasikCaseInQueue,
  type KlasikSession,
  type KlasikSubmission,
  type KlasikCase,
  type KlasikCaseInput,
  type KlasikDecision,
  type KlasikPackage,
  type KlasikPackageInput,
  type CreateKlasikWalkin,
  type KlasikWalkin,
  type VerifyKlasikWalkin,
} from "@trainers/types";
import { toApplication } from "../../../api/src/services/klasik/application";
import { toWalkinApplication } from "../../../api/src/services/klasik/walkin-application";
import { reviewDecision } from "../../../api/src/services/klasik/review";
import { companyCase, deceasedCase, personCase } from "./klasikCases";

const idOf = (n: number) =>
  `5a1c0000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CREATED_AT = "2026-12-29T01:12:00.000Z";

const person = personCase().data;
const inputs: KlasikCaseInput[] = [
  personCase({
    title: "Data lengkap, alamat ditulis lengkap",
    data: {
      ...person,
      name: "Sari Wulandari",
      gender: "PEREMPUAN",
      addressStyle: "lengkap",
    },
  }),
  personCase({ title: "Foto KTP buram", irregularities: ["ktp-buram"] }),
  personCase({
    title: "Peragaan jari salah",
    data: { ...person, name: "Dewi Anggraini", gender: "PEREMPUAN" },
    irregularities: ["jari-salah"],
    explanation: "Pemohon memperagakan angka 2, padahal diminta angka 4.",
  }),
  personCase({
    title: "Nama berbeda di KTP",
    data: { ...person, name: "Dimas Prasetyo" },
    irregularities: ["nama-beda"],
  }),
  deceasedCase({ title: "Ahli waris, dokumen lengkap" }),
  companyCase({ title: "PT dengan akta lengkap" }),
];

/**
 * API KLASIK di memori untuk spec layar. Tampilan permohonan dan penilaiannya
 * memakai kode server yang sama; penyimpanannya diuji di `klasik-api.spec.ts`.
 */
export function createKlasikApi() {
  let cases: KlasikCase[] = inputs.map((input, index) => ({
    ...input,
    id: idOf(index + 1),
    number: index + 1,
    isActive: true,
    version: 1,
    createdAt: CREATED_AT,
  }));
  let packages: KlasikPackage[] = [
    {
      id: idOf(1),
      title: "Dasar verifikasi",
      caseIds: [1, 2, 3].map(idOf),
      version: 1,
    },
    {
      id: idOf(2),
      title: "Lengkap semua jenis",
      caseIds: [1, 2, 3, 4, 5, 6].map(idOf),
      version: 1,
    },
  ];
  /** Berkas unggahan dijawab dengan data URL-nya sendiri. */
  const documentUrls: Record<string, string> = {};
  const urls = () => new Map(Object.entries(documentUrls));
  const sessions = new Map<string, KlasikSession>();
  const walkins = new Map<string, KlasikWalkin>();
  const assigned = new Map<string, string>();
  const calls: string[] = [];
  /** Jawaban galat untuk permintaan yang cocok. */
  let failure: {
    call: string;
    status: number;
    message: string;
    once: boolean;
  } | null = null;

  const packageOptions = () =>
    packages.map(({ id, title, caseIds }) => ({
      id,
      title,
      caseCount: cases.filter(
        (entry) => caseIds.includes(entry.id) && isKlasikCaseInQueue(entry),
      ).length,
    }));

  const answer = (
    method: string,
    path: string,
    body: unknown,
    participantId: string | null = null,
  ): unknown => {
    const [resource, id, action] = path.split("/").filter(Boolean);
    if (resource === "practice-package")
      return (
        packageOptions().find((item) =>
          participantId
            ? item.id === assigned.get(participantId)
            : item.caseCount > 0,
        ) ?? null
      );
    if (resource === "assignments") {
      if (method === "GET")
        return [...assigned].map(([participantId, packageId]) => ({
          participantId,
          scenarios: packages
            .filter((item) => item.id === packageId)
            .map(({ id, title }) => ({ id, title })),
          assignedAt: CREATED_AT,
        }));
      const input = body as { participantIds: string[]; packageId: string };
      for (const person of input.participantIds)
        if (id === "remove") assigned.delete(person);
        else assigned.set(person, input.packageId);
      return null;
    }
    const save = (input: KlasikCaseInput, current?: KlasikCase): KlasikCase => {
      const saved: KlasikCase = {
        ...input,
        id: current?.id ?? idOf(cases.length + 1),
        number: current?.number ?? cases.length + 1,
        isActive: current?.isActive ?? true,
        version: (current?.version ?? 0) + 1,
        createdAt: current?.createdAt ?? CREATED_AT,
      };
      cases = current
        ? cases.map((item) => (item.id === saved.id ? saved : item))
        : [...cases, saved];
      return saved;
    };
    const current = cases.find((item) => item.id === id);
    if (resource === "sessions") {
      if (!id) return [...sessions.values()];
      if (action === "report")
        return sessions.get(id)?.entries.map((entry) => {
          const item = cases.find((c) => c.id === entry.caseId)!;
          return {
            ...entry,
            title: item.title,
            ...reviewDecision(item, {
              decision: entry.decision,
              dukcapilChecked: entry.dukcapilChecked,
              reasons: entry.rejections.map((r) => r.reason),
            }),
          };
        });
      if (method === "GET") return sessions.get(id);
      const { packageId, participantName, ...answer } =
        body as KlasikSubmission;
      const pack = packages.find((p) => p.id === packageId)!;
      const queue = pack.caseIds.flatMap((key) =>
        cases
          .filter((c) => c.id === key && isKlasikCaseInQueue(c))
          .map(({ id, version }) => ({ id, version })),
      );
      const entry = { ...answer, reviewedAt: new Date().toISOString() };
      const entries = [...(sessions.get(id)?.entries ?? []), entry];
      sessions.set(id, {
        id,
        packageId,
        participantName,
        queue,
        entries,
        completed: entries.length,
        total: queue.length,
        title: pack.title,
        updatedAt: entry.reviewedAt,
      });
      return entry;
    }
    if (resource === "walkins") {
      if (!id)
        return {
          items: [...walkins.values()].reverse().map((item) => {
            const { application: _a, verification: _v, ...rest } = item;
            return rest;
          }),
          next: null,
        };
      const walkin = walkins.get(id);
      if (method === "DELETE") return walkins.delete(id) && null;
      if (method === "GET") return walkin;
      if (action === "verification") {
        const verification = {
          ...(body as VerifyKlasikWalkin),
          reviewedAt: new Date().toISOString(),
        };
        walkins.set(id, { ...walkin!, status: "verified", verification });
        return verification;
      }
      const { data, photos, ...rest } = body as CreateKlasikWalkin;
      const registration = "WI/PS/DPLK/301226/42475248444342";
      const createdAt = new Date().toISOString();
      walkins.set(id, {
        ...rest,
        id,
        status: "registered",
        ownerName: "Admin Contoh",
        isOwner: true,
        registration,
        debtorName: data.namaLengkap,
        createdAt,
        application: toWalkinApplication(
          { id, registration, data, registeredAt: createdAt },
          new Map(
            Object.entries(photos).map(([slot, url]) => [
              `${id}/${slot}.jpg`,
              url,
            ]),
          ),
        ),
        verification: null,
      });
      return { id, registration };
    }
    if (resource === "settings") return { cases, packages, documentUrls };
    if (resource === "documents") {
      const { dataUrl } = body as { dataUrl: string };
      const count = Object.keys(documentUrls).length + 1;
      const file = `${idOf(count)}.${dataUrl.includes("/pdf;") ? "pdf" : "jpg"}`;
      documentUrls[file] = dataUrl;
      return { path: file, url: dataUrl };
    }
    if (resource === "cases") {
      if (method === "DELETE") {
        cases = cases.filter((item) => item.id !== id);
        return null;
      }
      if (id === "preview") {
        const { number, input } = body as {
          number: number | null;
          input: KlasikCaseInput;
        };
        return toApplication(
          input,
          { id: "pratinjau", number, version: 1 },
          CREATED_AT,
          urls(),
        );
      }
      if (!id) return save(body as KlasikCaseInput);
      if (action === "review")
        return reviewDecision(current!, body as KlasikDecision);
      if (action === "active") {
        const next = { ...current!, ...(body as { isActive: boolean }) };
        cases = cases.map((item) => (item.id === id ? next : item));
        return next;
      }
      return save((body as { input: KlasikCaseInput }).input, current);
    }
    const target = packages.find((item) => item.id === id);
    if (action === "applications")
      return target!.caseIds.flatMap((caseId) => {
        const item = cases.find((entry) => entry.id === caseId);
        return item && isKlasikCaseInQueue(item)
          ? [toApplication(item, item, CREATED_AT, urls())]
          : [];
      });
    if (method === "GET") return packageOptions();
    if (method === "DELETE") {
      packages = packages.filter((item) => item.id !== id);
      return null;
    }
    const saved: KlasikPackage = target
      ? {
          ...target,
          ...(body as { input: KlasikPackageInput }).input,
          version: target.version + 1,
        }
      : {
          ...(body as KlasikPackageInput),
          id: idOf(packages.length + 1),
          version: 1,
        };
    packages = target
      ? packages.map((item) => (item.id === id ? saved : item))
      : [...packages, saved];
    return saved;
  };

  return {
    calls,
    walkins: () => [...walkins.values()],
    seedWalkin: (id: string, input: CreateKlasikWalkin) =>
      answer("POST", "/walkins/" + id, input),
    seedDecision: (id: string, input: KlasikSubmission) =>
      answer("POST", "/sessions/" + id, input),
    assign(participantIds: string[], title: string) {
      const target = packages.find((item) => item.title === title)!;
      for (const person of participantIds) assigned.set(person, target.id);
    },
    cases: () => cases,
    packages: () => packages,
    /** Latihan memakai paket pertama; sisakan paket yang diuji. */
    keepOnlyPackage(title: string) {
      packages = packages.filter((item) => item.title === title);
    },
    failNext(call: string, status: number, message: string) {
      failure = { call, status, message, once: true };
    },
    /** Gagal terus sampai `recover`; React di dev memuat data dua kali. */
    failUntilRecovered(call: string, status: number, message: string) {
      failure = { call, status, message, once: false };
    },
    recover() {
      failure = null;
    },
    install: async (page: Page) => {
      await page.route("**/api/v1/klasik/**", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname.replace("/api/v1/klasik", "");
        const call = `${request.method()} ${path}`;
        calls.push(call);
        if (failure && call.startsWith(failure.call)) {
          const { status, message } = failure;
          if (failure.once) failure = null;
          await route.fulfill({
            status,
            json: { success: false, error: { code: "KLASIK_FAILED", message } },
          });
          return;
        }
        await route.fulfill({
          json: {
            success: true,
            data: answer(
              request.method(),
              path,
              request.postDataJSON(),
              url.searchParams.get("participantId"),
            ),
          },
        });
      });
    },
  };
}
export type KlasikApi = ReturnType<typeof createKlasikApi>;
