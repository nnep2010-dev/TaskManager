import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { one, query } from "./db";

const COOKIE = "tm_session";
const secret = () => {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set to at least 32 characters");
  return new TextEncoder().encode(s);
};

export type SessionUser = {
  id: number;
  display_name: string;
  access: "proprietor" | "head" | "staff";
  employee_id: number | null;
  department_id: number | null; // set for heads and staff
};

export async function createSession(userId: number) {
  const token = await new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export async function currentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return await one<SessionUser>(
      `select u.id, u.display_name, u.access, u.employee_id, e.department_id
         from users u left join employees e on e.id = u.employee_id
        where u.id = $1`,
      [payload.uid],
    );
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

export function canSeeDepartment(user: SessionUser, departmentId: number) {
  return user.access === "proprietor" || (user.access === "head" && user.department_id === departmentId);
}

export function canSeePerson(user: SessionUser, person: { id: number; department_id: number; viewer_ids?: number[] }) {
  return (
    canSeeDepartment(user, person.department_id) ||
    user.employee_id === person.id ||
    (user.employee_id !== null && (person.viewer_ids ?? []).includes(user.employee_id))
  );
}

/** Proprietors edit anyone; others only the people extra_viewers gives them with can_edit. */
export async function canEditPerson(user: SessionUser, employeeId: number) {
  if (user.access === "proprietor") return true;
  if (!user.employee_id) return false;
  const row = await one<{ ok: boolean }>(
    "select true as ok from extra_viewers where viewer_id = $1 and employee_id = $2 and can_edit",
    [user.employee_id, employeeId],
  );
  return !!row;
}

/** Ids of the people this (non-proprietor) user may edit, for showing "Edit tasks" links. */
export async function editableIds(user: SessionUser): Promise<Set<number>> {
  if (!user.employee_id) return new Set();
  const rows = await query<{ employee_id: number }>(
    "select employee_id from extra_viewers where viewer_id = $1 and can_edit",
    [user.employee_id],
  );
  return new Set(rows.map((r) => r.employee_id));
}
