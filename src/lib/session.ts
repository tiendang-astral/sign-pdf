import { cookies } from "next/headers";
import { getSessionUser, SESSION_COOKIE } from "./auth";

export async function currentUser() {
  return getSessionUser((await cookies()).get(SESSION_COOKIE)?.value);
}
