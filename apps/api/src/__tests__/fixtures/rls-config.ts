export type AccessPattern =
  | "owner-only"
  | "role-based"
  | "service-role-insert"
  | "mixed";
export type Operation = "SELECT" | "INSERT" | "UPDATE" | "DELETE";
export type Role =
  | "anon"
  | "authenticated"
  | "admin"
  | "trainer"
  | "leader"
  | "user"
  | "service_role";

export interface TableRLSConfig {
  table: string;
  accessPattern: AccessPattern;
  policies: PolicyExpectation[];
}

export interface PolicyExpectation {
  operation: Operation;
  allowedRoles: Role[];
  deniedRoles: Role[];
  policyName: string;
  sqlPolicyNames?: string[];
  ownershipField?: string;
  requiresJoin?: boolean;
}

export interface RLSTestFailure {
  table: string;
  policyName: string;
  operation: Operation;
  role: Role;
  issue: "incorrectly_granted" | "incorrectly_denied";
  details: string;
}

/**
 * No client access for this operation: the database grants it to neither
 * anon nor authenticated, or no permissive policy allows it. Only the
 * backend's service role reaches it.
 */
export function serviceRoleOnly(
  operation: Operation,
  extra: Partial<PolicyExpectation> = {},
): PolicyExpectation {
  return {
    operation,
    allowedRoles: ["service_role"],
    deniedRoles: [
      "anon",
      "authenticated",
      "admin",
      "trainer",
      "leader",
      "user",
    ],
    policyName: "service_role_only",
    sqlPolicyNames: [],
    ...extra,
  };
}

export function isServiceRoleOnly(policy: PolicyExpectation): boolean {
  return (
    policy.allowedRoles.length === 1 &&
    policy.allowedRoles[0] === "service_role"
  );
}

export { OWNER_ONLY_TABLES } from "./rls-owner-only-config";
export { ROLE_BASED_TABLES, SERVICE_ROLE_INSERT_TABLES } from "./rls-role-based-config";
export { MIXED_ACCESS_TABLES } from "./rls-mixed-access-config";

import { OWNER_ONLY_TABLES } from "./rls-owner-only-config";
import { ROLE_BASED_TABLES, SERVICE_ROLE_INSERT_TABLES } from "./rls-role-based-config";
import { MIXED_ACCESS_TABLES } from "./rls-mixed-access-config";

export const ALL_RLS_TABLES: TableRLSConfig[] = [
  ...OWNER_ONLY_TABLES,
  ...ROLE_BASED_TABLES,
  ...SERVICE_ROLE_INSERT_TABLES,
  ...MIXED_ACCESS_TABLES,
];
