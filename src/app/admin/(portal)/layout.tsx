import { redirect } from "next/navigation";
import { Suspense } from "react";
import { currentStaff } from "@/server/auth";
import { Shell } from "./shell";

/** Every portal page sits behind this check. Pages render once the session is confirmed. */
export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<main className="adm-main" aria-busy="true" />}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  const user = await currentStaff();
  if (!user) redirect("/admin/sign-in");
  return <Shell user={user}>{children}</Shell>;
}
