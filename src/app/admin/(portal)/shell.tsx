"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, use, useState } from "react";
import type { StaffUser } from "@/server/auth";
import { api } from "../ui";

const StaffContext = createContext<StaffUser | null>(null);

/** The signed-in staff member, for hiding controls their role can't use. The API enforces it too. */
export function useStaff(): StaffUser {
  const user = use(StaffContext);
  if (!user) throw new Error("useStaff must be used inside the portal");
  return user;
}

const NAV = [
  { href: "/admin", label: "Requests", match: (p: string) => p === "/admin" || p.startsWith("/admin/requests") },
  { href: "/admin/new", label: "Add request", match: (p: string) => p === "/admin/new" },
  { href: "/admin/nights", label: "Nights", match: (p: string) => p === "/admin/nights" },
  { href: "/admin/settings", label: "Settings", match: (p: string) => p === "/admin/settings" },
];

export function Shell({ user, children }: { user: StaffUser; children: React.ReactNode }) {
  const path = usePathname();
  const [leaving, setLeaving] = useState(false);

  async function signOut() {
    setLeaving(true);
    await api("/api/admin/session", { method: "DELETE" });
    // A full page load on purpose: it drops every page the browser cached while signed in.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/admin/sign-in");
  }

  return (
    <StaffContext value={user}>
      <header className="adm-top">
        <Link href="/admin" className="adm-brand" aria-label="Hawi JVC admin, requests">
          <Image src="/img/runner.png" alt="" width={280} height={268} />
          <span>Hawi</span>
          <small>JVC admin</small>
        </Link>
        <nav className="adm-nav" aria-label="Admin">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={n.match(path) ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="adm-me">
          <span className="who">
            <b>{user.name}</b> · {user.role === "admin" ? "Admin" : "Staff"}
          </span>
          <button type="button" className="abtn" onClick={signOut} disabled={leaving}>
            Sign out
          </button>
        </div>
      </header>
      <main className="adm-main">{children}</main>
    </StaffContext>
  );
}
