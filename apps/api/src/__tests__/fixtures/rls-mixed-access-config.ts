import type { TableRLSConfig } from "./rls-config";

export const MIXED_ACCESS_TABLES: TableRLSConfig[] = [
  {
    table: "leader_access_requests",
    accessPattern: "mixed",
    policies: [
      {
        operation: "SELECT",
        allowedRoles: ["admin", "trainer", "leader"],
        deniedRoles: ["anon"],
        policyName: "leader_access_requests_select",
        ownershipField: "leader_user_id",
      },
      {
        operation: "INSERT",
        allowedRoles: ["leader", "admin", "trainer"],
        deniedRoles: ["anon", "user"],
        policyName: "leader_access_requests_insert",
      },
      {
        operation: "UPDATE",
        allowedRoles: ["admin", "trainer"],
        deniedRoles: ["anon", "user", "leader"],
        policyName: "leader_access_requests_update",
      },
      {
        operation: "DELETE",
        allowedRoles: ["admin", "trainer"],
        deniedRoles: ["anon", "user", "leader"],
        policyName: "leader_access_requests_delete",
      },
    ],
  },
  {
    table: "leader_access_request_groups",
    accessPattern: "mixed",
    policies: [
      {
        operation: "SELECT",
        allowedRoles: ["admin", "trainer", "leader"],
        deniedRoles: ["anon"],
        policyName: "leader_access_request_groups_select",
      },
      {
        operation: "INSERT",
        allowedRoles: ["admin", "trainer"],
        deniedRoles: ["anon", "user"],
        policyName: "leader_access_request_groups_insert",
      },
      {
        operation: "UPDATE",
        allowedRoles: ["admin", "trainer"],
        deniedRoles: ["anon", "user", "leader"],
        policyName: "leader_access_request_groups_update",
      },
      {
        operation: "DELETE",
        allowedRoles: ["admin", "trainer"],
        deniedRoles: ["anon", "user", "leader"],
        policyName: "leader_access_request_groups_delete",
      },
    ],
  },
  {
    table: "ai_pricing_settings",
    accessPattern: "mixed",
    policies: [
      {
        operation: "SELECT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "ai_pricing_settings_select",
      },
    ],
  },
  {
    table: "ai_billing_settings",
    accessPattern: "mixed",
    policies: [
      {
        operation: "SELECT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "ai_billing_settings_select",
      },
    ],
  },
];
