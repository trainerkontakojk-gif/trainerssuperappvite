import {
  isKlasikCaseInQueue,
  type KlasikApplication,
  type KlasikCase,
  type KlasikCaseInput,
  type KlasikPackage,
  type KlasikPackageInput,
  type KlasikPackageOption,
  type KlasikSettings,
} from "@trainers/types";
import { supabaseAdmin } from "../../lib/supabase";
import { fetchAllPages } from "../../lib/supabase-pagination";
import { toApplication } from "./application";
import {
  removeUnusedDocuments,
  requireDocuments,
  signDocuments,
} from "./documents";
import { KlasikError } from "./errors";

const CASE_COLUMNS =
  "id,number,title,channel,debtor_type,data,irregularities,documents,explanation,is_active,version,created_at";
const PACKAGE_COLUMNS = "id,title,case_ids,version";

interface CaseRow {
  id: string;
  number: number;
  title: string;
  channel: string;
  debtor_type: string;
  data: unknown;
  irregularities: string[];
  documents: unknown;
  explanation: string | null;
  is_active: boolean;
  version: number;
  created_at: string;
}
interface PackageRow {
  id: string;
  title: string;
  case_ids: string[];
  version: number;
}

/** The API validated the content before it was stored (`toRow`). */
const toCase = (row: CaseRow) =>
  ({
    id: row.id,
    number: row.number,
    title: row.title,
    channel: row.channel,
    debtorType: row.debtor_type,
    data: row.data,
    irregularities: row.irregularities,
    documents: row.documents,
    explanation: row.explanation,
    isActive: row.is_active,
    version: row.version,
  }) as KlasikCase;
const toRow = (input: KlasikCaseInput, actorId: string) => ({
  title: input.title,
  channel: input.channel,
  debtor_type: input.debtorType,
  data: input.data,
  irregularities: input.irregularities,
  documents: input.documents,
  explanation: input.explanation,
  updated_by: actorId,
  updated_at: new Date().toISOString(),
});
const documentPaths = (items: Pick<KlasikCaseInput, "documents">[]) =>
  items.flatMap(({ documents }) => Object.values(documents));
const toPackage = (row: PackageRow): KlasikPackage => ({
  id: row.id,
  title: row.title,
  caseIds: row.case_ids,
  version: row.version,
});

const listCaseRows = () =>
  fetchAllPages<CaseRow>({
    build: ({ from, to }) =>
      supabaseAdmin
        .from("klasik_cases")
        .select(CASE_COLUMNS)
        .order("number")
        .range(from, to),
  });
const listPackageRows = () =>
  fetchAllPages<PackageRow>({
    build: ({ from, to }) =>
      supabaseAdmin
        .from("klasik_packages")
        .select(PACKAGE_COLUMNS)
        .order("created_at")
        .order("id")
        .range(from, to),
  });

export async function getSettings(): Promise<KlasikSettings> {
  const [caseRows, packages] = await Promise.all([
    listCaseRows(),
    listPackageRows(),
  ]);
  const cases = caseRows.map(toCase);
  const urls = await signDocuments(documentPaths(cases));
  const existing = new Set(cases.map(({ id }) => id));
  return {
    cases,
    documentUrls: Object.fromEntries(urls),
    packages: packages.map((row) => {
      const item = toPackage(row);
      return {
        ...item,
        caseIds: item.caseIds.filter((id) => existing.has(id)),
      };
    }),
  };
}

async function findCaseRow(id: string): Promise<CaseRow> {
  const { data, error } = await supabaseAdmin
    .from("klasik_cases")
    .select(CASE_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new KlasikError("KLASIK_CASE_NOT_FOUND");
  return data;
}

/** The case as the participant opened it. */
export async function getCaseAtVersion(
  id: string,
  version: number,
): Promise<KlasikCase> {
  const row = await findCaseRow(id);
  if (row.version !== version) throw new KlasikError("KLASIK_CASE_CHANGED");
  return toCase(row);
}

export async function createCase(
  input: KlasikCaseInput,
  actorId: string,
): Promise<KlasikCase> {
  await requireDocuments(documentPaths([input]));
  const { data, error } = await supabaseAdmin
    .from("klasik_cases")
    .insert(toRow(input, actorId))
    .select(CASE_COLUMNS)
    .single();
  if (error) throw error;
  return toCase(data);
}

export async function updateCase(
  id: string,
  version: number,
  input: KlasikCaseInput,
  actorId: string,
): Promise<KlasikCase> {
  const previous = await getCaseAtVersion(id, version);
  await requireDocuments(documentPaths([input]));
  const { data, error } = await supabaseAdmin
    .from("klasik_cases")
    .update({ ...toRow(input, actorId), version: version + 1 })
    .eq("id", id)
    .eq("version", version)
    .select(CASE_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new KlasikError("KLASIK_CASE_CHANGED");
  await removeUnusedDocuments(documentPaths([previous]));
  return toCase(data);
}

/** Switching a case on or off does not change what it contains. */
export async function setCaseActive(
  id: string,
  isActive: boolean,
  actorId: string,
): Promise<KlasikCase> {
  const { data, error } = await supabaseAdmin
    .from("klasik_cases")
    .update({
      is_active: isActive,
      updated_by: actorId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select(CASE_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new KlasikError("KLASIK_CASE_NOT_FOUND");
  return toCase(data);
}

export async function deleteCase(id: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from("klasik_cases")
    .delete()
    .eq("id", id)
    .select(CASE_COLUMNS);
  if (error) throw error;
  await removeUnusedDocuments(documentPaths(data.map(toCase)));
}

async function requireCases(ids: string[]): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from("klasik_cases")
    .select("id")
    .in("id", ids);
  if (error) throw error;
  if (data.length !== ids.length)
    throw new KlasikError("KLASIK_PACKAGE_CASE_MISSING");
}

const packageRow = (input: KlasikPackageInput, actorId: string) => ({
  title: input.title,
  case_ids: input.caseIds,
  updated_by: actorId,
  updated_at: new Date().toISOString(),
});

export async function createPackage(
  input: KlasikPackageInput,
  actorId: string,
): Promise<KlasikPackage> {
  await requireCases(input.caseIds);
  const { data, error } = await supabaseAdmin
    .from("klasik_packages")
    .insert(packageRow(input, actorId))
    .select(PACKAGE_COLUMNS)
    .single();
  if (error) throw error;
  return toPackage(data);
}

export async function findPackageRow(id: string): Promise<PackageRow> {
  const { data, error } = await supabaseAdmin
    .from("klasik_packages")
    .select(PACKAGE_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new KlasikError("KLASIK_PACKAGE_NOT_FOUND");
  return data;
}

export async function updatePackage(
  id: string,
  version: number,
  input: KlasikPackageInput,
  actorId: string,
): Promise<KlasikPackage> {
  await requireCases(input.caseIds);
  const { data, error } = await supabaseAdmin
    .from("klasik_packages")
    .update({ ...packageRow(input, actorId), version: version + 1 })
    .eq("id", id)
    .eq("version", version)
    .select(PACKAGE_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  if (data) return toPackage(data);
  await findPackageRow(id);
  throw new KlasikError("KLASIK_PACKAGE_CHANGED");
}

export async function deletePackage(id: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("klasik_packages")
    .delete()
    .eq("id", id);
  if (error) throw error;
}

export async function listPackageOptions(): Promise<KlasikPackageOption[]> {
  const [cases, packages] = await Promise.all([
    listCaseRows(),
    listPackageRows(),
  ]);
  const inQueue = new Set(
    cases
      .map(toCase)
      .filter(isKlasikCaseInQueue)
      .map(({ id }) => id),
  );
  return packages.map(toPackage).map(({ id, title, caseIds }) => ({
    id,
    title,
    caseCount: caseIds.filter((caseId) => inQueue.has(caseId)).length,
  }));
}

/** The practice queue of a package, in its order and without the answers. */
export async function listApplications(
  packageId: string,
): Promise<KlasikApplication[]> {
  const { case_ids: ids } = await findPackageRow(packageId);
  const { data, error } = await supabaseAdmin
    .from("klasik_cases")
    .select(CASE_COLUMNS)
    .in("id", ids);
  if (error) throw error;
  const rows = new Map(data.map((row) => [row.id, row]));
  const queue = ids.flatMap((id) => {
    const row = rows.get(id);
    if (!row) return [];
    const item = toCase(row);
    return isKlasikCaseInQueue(item) ? [{ item, at: row.created_at }] : [];
  });
  const urls = await signDocuments(
    documentPaths(queue.map(({ item }) => item)),
  );
  return queue.map(({ item, at }) => toApplication(item, item, at, urls));
}

/** An unsaved case the way the participant will see it. */
export async function previewApplication(
  number: number | null,
  input: KlasikCaseInput,
): Promise<KlasikApplication> {
  return toApplication(
    input,
    { id: "pratinjau", number, version: 1 },
    new Date().toISOString(),
    await signDocuments(documentPaths([input])),
  );
}
