import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
  ALL_RLS_TABLES,
  isServiceRoleOnly,
  type Operation,
  type TableRLSConfig,
} from "../../api/src/__tests__/fixtures/rls-config";
import {
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
  type LoopbackEnv,
} from "./helpers/sidakRealBackend";

/**
 * Data uji RLS vs katalog database (usulan A3, plans/evidence/duet-tindak-lanjut-pr186.md).
 *
 * Fixture `apps/api/src/__tests__/fixtures/rls-*-config.ts` selama ini hanya
 * dibandingkan dengan simulator dan dengan teks migration, jadi policy yang
 * sudah di-DROP tetap "ditemukan". Spec ini membaca katalog stack hasil replay
 * migration (read-only, `BEGIN READ ONLY ... ROLLBACK`) dan gagal pada setiap
 * selisih. Supabase lokal sekali pakai saja (`readLoopbackEnv` menolak host
 * non-loopback); tidak pernah ke produksi.
 *
 * Aturan pembacaan fixture:
 * - `serviceRoleOnly()` berarti klien tidak boleh mencapai operasi itu: untuk
 *   authenticated, tidak boleh ada privilege (tabel atau kolom) DAN policy
 *   permissive yang berlaku sekaligus; untuk anon lihat "anon terbuka".
 * - Operasi lain berarti klien boleh: authenticated (dan anon bila anon ada di
 *   `allowedRoles`) punya privilege, dan setiap nama di `sqlPolicyNames`
 *   (atau `policyName`) ada sebagai policy permissive untuk operasi itu.
 * - Arah sebaliknya: policy permissive yang bisa dicapai authenticated (role
 *   public atau authenticated, dengan privilegenya) wajib disebut fixture.
 * - "anon terbuka": anon punya privilege dan ada policy permissive untuk role
 *   anon, atau untuk public dengan kondisi persis `true`. Policy untuk public
 *   yang bersyarat (misalnya `auth.uid() = user_id`) tidak dihitung terbuka
 *   untuk anon, karena spec ini hanya membaca katalog dan tidak menilai
 *   kondisi baris; kondisi baris tetap urusan simulator di apps/api.
 * Policy restrictive diabaikan karena hanya mempersempit akses.
 */

type ClientRole = "anon" | "authenticated";
type CatalogPolicy = {
  name: string;
  cmd: string;
  roles: string[];
  qual: string | null;
  withCheck: string | null;
};
type CatalogTable = {
  table: string;
  exists: boolean;
  privileges: Record<ClientRole, Record<Operation, boolean>>;
  policies: CatalogPolicy[];
};

const OPERATIONS: Operation[] = ["SELECT", "INSERT", "UPDATE", "DELETE"];
const FIX_HINT = [
  "Cara memperbaiki: kalau migration yang benar, ubah apps/api/src/__tests__/fixtures/rls-*-config.ts",
  "sesuai katalog di atas (pakai serviceRoleOnly() untuk operasi tanpa grant atau tanpa policy).",
  "Kalau data uji yang benar, berarti ada migration yang hilang atau salah: perbaiki migration-nya.",
].join("\n");

let env: LoopbackEnv;
test.beforeAll(() => {
  env = readLoopbackEnv();
  installLoopbackFetchGuard();
});

function readCatalog(tables: string[]): CatalogTable[] {
  const list = tables.map((t) => `'${t.replace(/'/g, "''")}'`).join(",");
  const privilege = (role: ClientRole) =>
    `json_build_object(${OPERATIONS.map(
      (op) =>
        `'${op}', c.oid IS NOT NULL AND ${
          op === "DELETE"
            ? `has_table_privilege('${role}', c.oid, 'DELETE')`
            : `has_any_column_privilege('${role}', c.oid, '${op}')`
        }`,
    ).join(", ")})`;
  const query = `SELECT coalesce(json_agg(row_to_json(x) ORDER BY x.table), '[]'::json)
    FROM (
      SELECT t.name AS table,
        c.oid IS NOT NULL AS exists,
        json_build_object('anon', ${privilege("anon")}, 'authenticated', ${privilege("authenticated")}) AS privileges,
        coalesce((
          SELECT json_agg(json_build_object('name', p.policyname, 'cmd', p.cmd, 'roles', p.roles, 'qual', p.qual, 'withCheck', p.with_check) ORDER BY p.policyname)
          FROM pg_policies p
          WHERE p.schemaname = 'public' AND p.tablename = t.name AND p.permissive = 'PERMISSIVE'
        ), '[]'::json) AS policies
      FROM unnest(ARRAY[${list}]::text[]) AS t(name)
      LEFT JOIN pg_class c
        ON c.relname = t.name AND c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
    ) x`;
  return JSON.parse(runSql(env, `BEGIN READ ONLY; ${query}; ROLLBACK;`));
}

function coversOperation(policy: CatalogPolicy, op: Operation): boolean {
  return policy.cmd === op || policy.cmd === "ALL";
}

function reachesRole(policy: CatalogPolicy, role: ClientRole): boolean {
  return policy.roles.includes("public") || policy.roles.includes(role);
}

/** Policies an authenticated client can use for an operation. */
function reachable(table: CatalogTable, op: Operation): CatalogPolicy[] {
  if (!table.privileges.authenticated[op]) return [];
  return table.policies.filter(
    (p) => coversOperation(p, op) && reachesRole(p, "authenticated"),
  );
}

function unconditional(policy: CatalogPolicy, op: Operation): boolean {
  const expressions =
    op === "INSERT"
      ? [policy.withCheck]
      : op === "UPDATE"
        ? [policy.qual, policy.withCheck ?? policy.qual]
        : [policy.qual];
  return expressions.every((e) => e === "true");
}

/** Policies that open an operation to anon (see the header for the rule). */
function openToAnon(table: CatalogTable, op: Operation): CatalogPolicy[] {
  if (!table.privileges.anon[op]) return [];
  return table.policies.filter(
    (p) =>
      coversOperation(p, op) &&
      (p.roles.includes("anon") ||
        (p.roles.includes("public") && unconditional(p, op))),
  );
}

function names(policies: CatalogPolicy[]): string {
  return policies.length === 0
    ? "tidak ada policy permissive"
    : policies.map((p) => `"${p.name}"`).join(", ");
}

function compareFixtureWithCatalog(
  configs: TableRLSConfig[],
  catalog: CatalogTable[],
): string[] {
  const byTable = new Map(catalog.map((t) => [t.table, t]));
  const problems: string[] = [];

  for (const config of configs) {
    const table = byTable.get(config.table);
    if (!table?.exists) {
      problems.push(
        `${config.table}: data uji menyebut tabel ini, katalog: tabel tidak ada.`,
      );
      continue;
    }
    const named = new Set<string>();

    for (const expectation of config.policies) {
      const op = expectation.operation;
      const label = `${config.table} ${op}`;
      const expectedNames =
        expectation.sqlPolicyNames ?? [expectation.policyName];
      expectedNames.forEach((n) => named.add(`${op}:${n}`));

      if (isServiceRoleOnly(expectation)) {
        const open: Array<[ClientRole, CatalogPolicy[]]> = [
          ["authenticated", reachable(table, op)],
          ["anon", openToAnon(table, op)],
        ];
        for (const [role, policies] of open) {
          if (policies.length > 0)
            problems.push(
              `${label}: data uji mengharapkan hanya backend, katalog: ${role} punya privilege dan policy ${names(policies)}.`,
            );
        }
        continue;
      }

      const anonAllowed = expectation.allowedRoles.includes("anon");
      const rolesThatMustReach: ClientRole[] = anonAllowed
        ? ["anon", "authenticated"]
        : ["authenticated"];
      for (const role of rolesThatMustReach) {
        if (!table.privileges[role][op])
          problems.push(
            `${label}: data uji mengizinkan ${role}, katalog: ${role} tidak punya privilege ${op}.`,
          );
      }
      if (!anonAllowed) {
        const open = openToAnon(table, op);
        if (open.length > 0)
          problems.push(
            `${label}: data uji menolak anon, katalog: anon punya privilege dan policy ${names(open)}.`,
          );
      }
      const forOperation = table.policies.filter((p) =>
        coversOperation(p, op),
      );
      for (const name of expectedNames) {
        if (!forOperation.some((p) => p.name === name))
          problems.push(
            `${label}: data uji mengharapkan policy "${name}", katalog: ${names(forOperation)}.`,
          );
      }
    }

    for (const op of OPERATIONS) {
      for (const policy of reachable(table, op)) {
        const key = `${op}:${policy.name}`;
        if (named.has(key)) continue;
        named.add(key);
        problems.push(
          `${config.table} ${op}: katalog punya policy "${policy.name}" untuk ${policy.roles.join("/")}, data uji tidak menyebutnya.`,
        );
      }
    }
  }
  return problems;
}

test("data uji RLS cocok dengan katalog stack hasil replay migration", async () => {
  const tables = [...new Set(ALL_RLS_TABLES.map((c) => c.table))];
  const catalog = readCatalog(tables);
  const path = test.info().outputPath("rls-catalog.json");
  writeFileSync(path, JSON.stringify(catalog, null, 2));
  await test.info().attach("rls-catalog.json", {
    path,
    contentType: "application/json",
  });

  expect(catalog.length, "katalog harus membaca setiap tabel data uji").toBe(
    tables.length,
  );
  const problems = compareFixtureWithCatalog(ALL_RLS_TABLES, catalog);
  expect(
    problems,
    problems.length === 0
      ? ""
      : `Data uji RLS tidak cocok dengan katalog stack lokal (${problems.length} selisih):\n  ${problems.join("\n  ")}\n${FIX_HINT}`,
  ).toEqual([]);
});
