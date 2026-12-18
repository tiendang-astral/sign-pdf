import { redirect } from "next/navigation";
import { LoginForm } from "@/features/auth/login-form";
import { currentUser } from "@/lib/session";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <LoginForm />
    </main>
  );
}
