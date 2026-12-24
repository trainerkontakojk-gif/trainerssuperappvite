import { serviceRoleOnly, type TableRLSConfig } from "./rls-config";

export const OWNER_ONLY_TABLES: TableRLSConfig[] = [
  {
    table: "profiles",
    accessPattern: "owner-only",
    policies: [
      {
        operation: "SELECT",
        allowedRoles: ["authenticated", "admin", "trainer"],
        deniedRoles: ["anon"],
        policyName: "profiles_select",
        ownershipField: "id",
      },
      {
        // is_admin() only: a trainer cannot update another profile. The
        // authenticated role may update the full_name column only.
        operation: "UPDATE",
        allowedRoles: ["authenticated", "admin"],
        deniedRoles: ["anon", "trainer"],
        policyName: "profiles_update",
        ownershipField: "id",
      },
    ],
  },
  {
    table: "ketik_history",
    accessPattern: "owner-only",
    policies: [
      {
        operation: "SELECT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "ketik_history_select_own",
        ownershipField: "user_id",
      },
      // No INSERT policy: the backend creates sessions.
      serviceRoleOnly("INSERT", { ownershipField: "user_id" }),
    ],
  },
  {
    table: "ketik_session_reviews",
    accessPattern: "owner-only",
    policies: [
      {
        operation: "SELECT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "ketik_session_reviews_select_own",
        ownershipField: "session_id",
        requiresJoin: true,
      },
    ],
  },
  {
    table: "ketik_typo_findings",
    accessPattern: "owner-only",
    policies: [
      {
        operation: "SELECT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "ketik_typo_findings_select_own",
        ownershipField: "session_id",
        requiresJoin: true,
      },
    ],
  },
  {
    table: "ketik_review_jobs",
    accessPattern: "owner-only",
    policies: [
      {
        // authenticated holds a column-level SELECT grant (no table-level
        // grant), so the owner reads the granted columns of their own jobs.
        operation: "SELECT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "ketik_review_jobs_select_own",
        ownershipField: "session_id",
        requiresJoin: true,
      },
    ],
  },
  {
    table: "pdkt_history",
    accessPattern: "owner-only",
    policies: [
      {
        // authenticated holds a column-level SELECT grant (no table-level
        // grant), so the owner reads the granted columns of their own rows.
        operation: "SELECT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "pdkt_history_select_own",
        ownershipField: "user_id",
      },
      // No INSERT grant: the backend writes sessions.
      serviceRoleOnly("INSERT", { ownershipField: "user_id" }),
    ],
  },
  {
    table: "pdkt_mailbox_items",
    accessPattern: "owner-only",
    policies: [
      {
        // An email belongs to its participant: with PDKT practice open, admins
        // and trainers read every email, others their own and those for their
        // linked participant (20261224160000_simulation_assignments.sql).
        operation: "SELECT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "pdkt_mailbox_select_assigned",
        ownershipField: "user_id",
      },
      {
        operation: "INSERT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "pdkt_mailbox_insert_own",
        ownershipField: "user_id",
      },
      {
        operation: "UPDATE",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "pdkt_mailbox_update_own",
        ownershipField: "user_id",
      },
    ],
  },
  {
    table: "telefun_history",
    accessPattern: "owner-only",
    policies: [
      {
        operation: "SELECT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "telefun_history_select_own",
        ownershipField: "user_id",
      },
      // No INSERT or UPDATE policy: the backend writes sessions.
      serviceRoleOnly("INSERT", { ownershipField: "user_id" }),
      serviceRoleOnly("UPDATE", { ownershipField: "user_id" }),
    ],
  },
  {
    table: "telefun_coaching_summary",
    accessPattern: "owner-only",
    policies: [
      // Production has no client policy; the backend reads with the service
      // role and writes through upsert_telefun_coaching_summary (20261213064947).
      serviceRoleOnly("SELECT", { ownershipField: "user_id" }),
    ],
  },
  {
    table: "telefun_replay_annotations",
    accessPattern: "owner-only",
    policies: [
      // Production has no client policy; the backend reads and writes with the
      // service role (20261213064947).
      serviceRoleOnly("SELECT", { ownershipField: "user_id" }),
      serviceRoleOnly("INSERT", { ownershipField: "user_id" }),
      serviceRoleOnly("DELETE", { ownershipField: "user_id" }),
    ],
  },
  {
    table: "user_settings",
    accessPattern: "owner-only",
    policies: [
      {
        operation: "SELECT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "Users can manage own settings",
        ownershipField: "user_id",
      },
      {
        operation: "INSERT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "Users can manage own settings",
        ownershipField: "user_id",
      },
      {
        operation: "UPDATE",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "Users can manage own settings",
        ownershipField: "user_id",
      },
      {
        operation: "DELETE",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "Users can manage own settings",
        ownershipField: "user_id",
      },
    ],
  },
  {
    table: "report_archives",
    accessPattern: "owner-only",
    policies: [
      {
        operation: "SELECT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "users_view_own_reports",
        ownershipField: "user_id",
      },
      {
        operation: "INSERT",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "users_insert_own_reports",
        ownershipField: "user_id",
      },
      {
        operation: "UPDATE",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "users_update_own_reports",
        ownershipField: "user_id",
      },
      {
        operation: "DELETE",
        allowedRoles: ["authenticated"],
        deniedRoles: ["anon"],
        policyName: "users_delete_own_reports",
        ownershipField: "user_id",
      },
    ],
  },
];
