"use client";

import { signIn } from "next-auth/react";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/pages/auth-shell";

export function LoginPageClient() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Tant qu'aucun compte n'existe, on propose la première installation
  const { data: setup } = useQuery({
    queryKey: ["setup-status"],
    queryFn: async () => {
      const response = await fetch("/api/setup");
      return (await response.json()) as { needed: boolean };
    },
  });

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const result = await signIn("credentials", {
      email,
      password,
      redirect: false,
      callbackUrl: searchParams.get("callbackUrl") ?? "/",
    });

    setLoading(false);

    if (result?.error) {
      setError("Email ou mot de passe incorrect");
      return;
    }

    window.location.href = result?.url ?? "/";
  }

  return (
    <AuthShell subtitle="Connecte-toi pour accéder à ton espace">
      {setup?.needed ? (
        <Link
          href="/setup"
          className="mb-5 flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm hover:bg-primary/10"
        >
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>
            <span className="font-medium">Première installation</span>
            <br />
            <span className="text-muted-foreground">
              Crée le compte administrateur et récupère tes données existantes →
            </span>
          </span>
        </Link>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            className="h-10"
            required
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="password">Mot de passe</Label>
          <Input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            className="h-10"
            required
          />
        </div>
        {error ? <p className="animate-fade-in text-sm text-destructive">{error}</p> : null}
        <Button
          type="submit"
          className="btn-shine h-11 w-full bg-gradient-to-r from-primary to-brand text-base"
          disabled={loading}
        >
          {loading ? "Connexion..." : "Se connecter"}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          Pas de compte ? Demande à l&apos;administrateur de t&apos;en créer un.
        </p>
      </form>
    </AuthShell>
  );
}
