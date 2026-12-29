"use client";

import React, { useState } from "react";
import { BrandMark } from "@/components/ui/BrandMark";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { loginTarget } from "@/lib/client/loginTarget";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Login gagal");
      }

      window.location.replace(loginTarget(window.location.search, window.location.origin));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login gagal. Coba lagi.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col bg-brand-bg px-4 py-[max(2rem,var(--pwa-safe-top))] sm:items-center sm:justify-center">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-3">
          <BrandMark width={72} />
          <span className="text-2xl font-bold leading-[1.05] tracking-tight text-brand-text" aria-hidden="true">
            Arvello
            <br />
            Creative
          </span>
        </div>
        <h1 className="mt-8 font-serif text-3xl font-bold text-brand-text">Masuk ke ruang kerja</h1>
        <p className="mt-2 text-base text-brand-muted">
          Klien, proyek, invoice, dan keuangan Arvello Creative ada di sini.
        </p>

        <form onSubmit={handleSubmit} className="mt-8 space-y-4">
          {error && (
            <p role="alert" className="rounded-lg border border-brand-danger/25 bg-brand-danger/10 p-3 text-sm text-brand-danger">
              {error}
            </p>
          )}
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
          <Input
            label="Kata sandi"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />
          <Button type="submit" size="lg" className="w-full" loading={loading} loadingText="Memeriksa...">
            Masuk
          </Button>
        </form>
      </div>
    </main>
  );
}
