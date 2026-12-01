"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Account = { id: string; email: string; name: string | null; role: "USER" | "ADMIN" };

async function send(url: string, method: string, body: unknown) {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error ?? "Opération impossible");
  return data;
}

/** Carte « Mon compte » : nom d'affichage et changement de mot de passe. */
export function AccountCard() {
  const queryClient = useQueryClient();
  const { data: account } = useQuery({
    queryKey: ["account"],
    queryFn: async () => {
      const response = await fetch("/api/account");
      if (!response.ok) throw new Error("Compte introuvable");
      return (await response.json()) as Account;
    },
  });

  const [name, setName] = useState<string | null>(null);
  const [nameSaved, setNameSaved] = useState(false);
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const displayedName = name ?? account?.name ?? "";

  async function saveName() {
    try {
      await send("/api/account", "PATCH", { name: displayedName });
      await queryClient.invalidateQueries({ queryKey: ["account"] });
      setName(null);
      setNameSaved(true);
      window.setTimeout(() => setNameSaved(false), 2000);
    } catch {
      /* ignoré : le champ garde la saisie */
    }
  }

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    setMessage(null);
    if (passwords.next !== passwords.confirm) {
      setMessage({ type: "error", text: "Les deux nouveaux mots de passe ne correspondent pas." });
      return;
    }
    setSaving(true);
    try {
      await send("/api/account/password", "POST", {
        currentPassword: passwords.current,
        newPassword: passwords.next,
      });
      setPasswords({ current: "", next: "", confirm: "" });
      setMessage({ type: "ok", text: "Mot de passe modifié." });
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Échec" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="glass-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-heading">
          <UserRound className="size-5 text-primary" />
          Mon compte
        </CardTitle>
        <CardDescription>
          {account ? (
            <>
              Connecté en tant que <strong>{account.email}</strong>
              {account.role === "ADMIN" ? " · administrateur" : ""}
            </>
          ) : (
            "Chargement…"
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-2">
          <Label htmlFor="account-name">Nom affiché</Label>
          <div className="flex gap-2">
            <Input
              id="account-name"
              value={displayedName}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ton nom"
            />
            <Button variant="outline" onClick={() => void saveName()} disabled={name === null}>
              {nameSaved ? <CheckCircle2 className="size-4" /> : "Enregistrer"}
            </Button>
          </div>
        </div>

        <form onSubmit={changePassword} className="space-y-3 border-t border-border/60 pt-5">
          <p className="text-sm font-medium">Changer de mot de passe</p>
          <Input
            type="password"
            placeholder="Mot de passe actuel"
            autoComplete="current-password"
            required
            value={passwords.current}
            onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              type="password"
              placeholder="Nouveau (8 caractères min.)"
              autoComplete="new-password"
              minLength={8}
              required
              value={passwords.next}
              onChange={(e) => setPasswords({ ...passwords, next: e.target.value })}
            />
            <Input
              type="password"
              placeholder="Confirmation"
              autoComplete="new-password"
              minLength={8}
              required
              value={passwords.confirm}
              onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
            />
          </div>
          {message ? (
            <p className={message.type === "ok" ? "text-sm text-emerald-600" : "text-sm text-destructive"}>
              {message.text}
            </p>
          ) : null}
          <Button type="submit" disabled={saving}>
            {saving ? "Modification..." : "Changer le mot de passe"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
