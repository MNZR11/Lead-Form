import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { adminSignInReady, currentStaff } from "@/server/auth";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="signin">
      <div className="card">
        <div className="brand">
          <Image src="/img/runner.png" alt="" width={280} height={268} />
          <span className="wm" aria-hidden="true">
            <span className="ar" lang="ar">هاويّ</span>
            <span className="en">Hawi</span>
          </span>
        </div>
        <h1>Admin sign-in</h1>
        <Suspense fallback={<p className="muted">Loading…</p>}>
          <SignInOptions />
        </Suspense>
      </div>
    </main>
  );
}

async function SignInOptions() {
  if (await currentStaff()) redirect("/admin");
  if (!adminSignInReady()) return <p className="muted">Admin sign-in isn’t set up on this site yet.</p>;
  return <PasswordForm />;
}
