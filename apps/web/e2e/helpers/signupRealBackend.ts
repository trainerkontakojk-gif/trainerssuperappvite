import { expect } from "@playwright/test";
import { createAdmin, sqlOne, type LoopbackEnv } from "./sidakRealBackend";

const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;

/** The profile the auth trigger created for this signup email (exactly one). */
export function signupProfile(env: LoopbackEnv, email: string) {
  return JSON.parse(
    sqlOne(
      env,
      `SELECT json_build_object('id', p.id, 'role', p.role, 'status', p.status)
       FROM public.profiles p JOIN auth.users u ON u.id = p.id
       WHERE u.email = ${quoted(email)}`,
    ),
  ) as { id: string; role: string; status: string };
}

/** Delete auth users a spec signed up; their profiles cascade. */
export async function deleteSignedUp(env: LoopbackEnv, ids: string[]) {
  for (const id of ids) {
    const { error } = await createAdmin(env).auth.admin.deleteUser(id);
    expect(error).toBeNull();
  }
}
