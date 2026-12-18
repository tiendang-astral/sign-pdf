import { redirect } from "next/navigation";
import { SignWorkspace } from "@/features/sign/sign-workspace";
import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/session";

export default async function HomePage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { has } = getDb()
    .prepare("SELECT signature IS NOT NULL AS has FROM users WHERE id = ?")
    .get(user.id) as { has: number };
  return <SignWorkspace username={user.username} hasSignature={has === 1} />;
}
