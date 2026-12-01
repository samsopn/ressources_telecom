"use client";

import { useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/pages/auth-shell";

type SetupResult = {
  email: string;
  claimed: { folders: number; tags: number; collections: number; resources: number };
};

export function SetupPageClient() {
  const [form, setForm] = useState({
    legacyPassword: "",
    name: "",
    email: "",
    password: "",
    confirm: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState<SetupResult | null>(null);

  const { data: status, isLoading } = useQuery({
    queryKey: ["setup-status"],
    queryFn: async () => {
      const response = await fetch("/api/setup");
      return (await response.json()) as { needed: boolean };
    },
  });

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (form.password !== form.confirm) {
      setError("Les deux mots de passe ne correspondent pas.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          legacyPassword: form.legacyPassword,
          name: form.name,
          email: form.email,
          password: form.password,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error ?? "Installation impossible");
      setDone(data as SetupResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Installation impossible");
    } finally {
      setLoading(false);
    }
  }

  async function goToApp() {
    await signIn("credentials", {
      email: form.email,
      password: form.password,
      callbackUrl: "/",
    });
  }

  if (isLoading) {
    return <AuthShell subtitle="Première installation">{null}</AuthShell>;
  }

  if (done) {
    const c = done.claimed;
    return (
      <AuthShell subtitle="Installation terminée">
        <div className="space-y-4 text-sm">
          <p className="flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-5" />
            Compte administrateur créé : {done.email}
          </p>
          <div className="rounded-lg bg-muted/60 p-3">
            <p className="mb-1 font-medium">Données récupérées dans ton compte :</p>
            <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
              <li>{c.resources} ressource(s)</li>
              <li>{c.folders} dossier(s)</li>
              <li>{c.collections} collection(s)</li>
              <li>{c.tags} tag(s)</li>
            </ul>
          </div>
          <Button className="h-11 w-full" onClick={() => void goToApp()}>
            Accéder à mon espace
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (!status?.needed) {
    return (
      <AuthShell subtitle="Première installation">
        <p className="mb-4 text-center text-sm text-muted-foreground">
          L&apos;installation est déjà faite : connecte-toi avec ton compte.
        </p>
        <Button className="w-full" render={<Link href="/login" />}>
          Aller à la connexion
        </Button>
      </AuthShell>
    );
  }

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((current) => ({ ...current, [key]: e.target.value })),
  });

  return (
    <AuthShell subtitle="Première installation : crée le compte administrateur" wide>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
          <Label htmlFor="legacy" className="mb-2 flex items-center gap-1.5">
            <KeyRound className="size-4 text-amber-600" />
            Ancien mot de passe admin
          </Label>
          <Input id="legacy" type="password" autoComplete="off" required {...field("legacyPassword")} />
          <p className="mt-1.5 text-xs text-muted-foreground">
            Celui que tu utilisais jusqu&apos;ici (variable <code>AUTH_PASSWORD</code> sur Vercel). Il
            prouve que tu es le propriétaire : toutes les données existantes seront rattachées à ton
            nouveau compte.
          </p>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="name">Nom (optionnel)</Label>
          <Input id="name" autoComplete="name" {...field("name")} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" required {...field("email")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="password">Nouveau mot de passe</Label>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              {...field("password")}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="confirm">Confirmation</Label>
            <Input
              id="confirm"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              {...field("confirm")}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">8 caractères minimum.</p>

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        <Button type="submit" className="h-11 w-full" disabled={loading}>
          {loading ? "Installation..." : "Créer le compte administrateur"}
        </Button>
      </form>
    </AuthShell>
  );
}
