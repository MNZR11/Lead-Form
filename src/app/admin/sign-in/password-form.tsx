"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AlertIcon, api, errorText } from "../ui";

export function PasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn(e: FormEvent) {
    e.preventDefault();
    if (!password) return;
    setBusy(true);
    setError("");
    const r = await api("/api/admin/session", { method: "POST", body: { password } });
    if (r.ok) {
      router.replace("/admin");
      router.refresh();
      return;
    }
    setBusy(false);
    setPassword("");
    setError(errorText(r));
  }

  return (
    <form className="form" onSubmit={signIn}>
      {/* Lets password managers save this as the "admin" login. */}
      <input type="text" name="username" autoComplete="username" value="admin" readOnly hidden />
      <div className="fld">
        <label htmlFor="pw">Password</label>
        <input
          id="pw"
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          autoFocus
          required
          maxLength={200}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "pw-err" : undefined}
          onChange={(e) => {
            setPassword(e.target.value);
            setError("");
          }}
        />
      </div>
      {error && (
        <p id="pw-err" className="alert" role="alert">
          <AlertIcon />
          <span>{error}</span>
        </p>
      )}
      <button type="submit" className="abtn red" disabled={busy} style={{ minHeight: 46, width: "100%" }}>
        {busy ? "Signing in…" : "Sign In"}
      </button>
    </form>
  );
}
