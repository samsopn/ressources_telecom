"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import { AppHeader } from "@/components/layout/app-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AdminStorageCard } from "@/components/admin/admin-storage-card";

type AdminUser = {
  id: string;
  email: string;
  name: string | null;
  role: "USER" | "ADMIN";
  createdAt: string;
  _count: { resources: number; categories: number };
};

async function api<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error ?? "Opération impossible");
  return data as T;
}

/** Mot de passe provisoire lisible, à transmettre à l'utilisateur. */
function generatePassword() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const values = new Uint32Array(12);
  crypto.getRandomValues(values);
  return Array.from(values, (v) => alphabet[v % alphabet.length]).join("");
}

export function AdminUsersPageClient() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [resetFor, setResetFor] = useState<AdminUser | null>(null);
  const [deleteFor, setDeleteFor] = useState<AdminUser | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const { data: users = [], isLoading, error } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => api<AdminUser[]>("/api/admin/users"),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin-users"] });

  const updateRole = useMutation({
    mutationFn: (payload: { id: string; role: "USER" | "ADMIN" }) =>
      api(`/api/admin/users/${payload.id}`, "PATCH", { role: payload.role }),
    onSuccess: refresh,
    onError: (err: Error) => setNotice(err.message),
  });

  const deleteUser = useMutation({
    mutationFn: (id: string) => api(`/api/admin/users/${id}`, "DELETE"),
    onSuccess: () => {
      setDeleteFor(null);
      refresh();
    },
    onError: (err: Error) => setNotice(err.message),
  });

  return (
    <>
      <AppHeader title="Comptes" description="Crée et gère les comptes des utilisateurs." />

      <div className="max-w-4xl space-y-4 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Users className="size-4" />
            {users.length} compte(s) · chacun ne voit que ses propres données.
          </p>
          <Button onClick={() => setCreateOpen(true)}>
            <UserPlus data-icon="inline-start" />
            Nouveau compte
          </Button>
        </div>

        {notice ? (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{notice}</p>
        ) : null}

        {error ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              {(error as Error).message === "Accès refusé"
                ? "Cette page est réservée aux administrateurs."
                : (error as Error).message}
            </CardContent>
          </Card>
        ) : isLoading ? (
          <div className="h-40 animate-shimmer rounded-xl" />
        ) : (
          <Card className="overflow-hidden p-0">
            <div className="divide-y divide-border">
              {users.map((user) => {
                const isMe = user.id === session?.user?.id;
                return (
                  <div key={user.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                      {(user.name || user.email).slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        <span className="truncate">{user.name || user.email}</span>
                        {user.role === "ADMIN" ? (
                          <Badge className="gap-1">
                            <ShieldCheck className="size-3" />
                            Admin
                          </Badge>
                        ) : null}
                        {isMe ? <Badge variant="outline">Toi</Badge> : null}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {user.email} · {user._count.resources} ressource(s) · créé le{" "}
                        {new Date(user.createdAt).toLocaleDateString("fr-FR")}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {!isMe ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={updateRole.isPending}
                          onClick={() => {
                            setNotice(null);
                            updateRole.mutate({
                              id: user.id,
                              role: user.role === "ADMIN" ? "USER" : "ADMIN",
                            });
                          }}
                        >
                          {user.role === "ADMIN" ? "Retirer admin" : "Rendre admin"}
                        </Button>
                      ) : null}
                      <Button size="sm" variant="outline" onClick={() => setResetFor(user)}>
                        <KeyRound className="size-3.5" />
                        Mot de passe
                      </Button>
                      {!isMe ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-destructive"
                          onClick={() => setDeleteFor(user)}
                          aria-label={`Supprimer ${user.email}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {!error ? <AdminStorageCard /> : null}
      </div>

      <CreateUserDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={() => {
          refresh();
        }}
      />

      <ResetPasswordDialog user={resetFor} onClose={() => setResetFor(null)} />

      <Dialog open={!!deleteFor} onOpenChange={(open) => !open && setDeleteFor(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Supprimer ce compte ?</DialogTitle>
            <DialogDescription>
              Le compte <strong>{deleteFor?.email}</strong> et <strong>toutes ses données</strong>{" "}
              ({deleteFor?._count.resources ?? 0} ressource(s), {deleteFor?._count.categories ?? 0}{" "}
              dossier(s), ses tags et collections) seront supprimés définitivement.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteFor(null)}>
              Annuler
            </Button>
            <Button
              variant="destructive"
              disabled={deleteUser.isPending}
              onClick={() => deleteFor && deleteUser.mutate(deleteFor.id)}
            >
              <Trash2 data-icon="inline-start" />
              Supprimer le compte
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CreateUserDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "USER" as "USER" | "ADMIN" });
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);

  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) {
      setForm({ name: "", email: "", password: generatePassword(), role: "USER" });
      setError(null);
      setCreated(null);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await api("/api/admin/users", "POST", form);
      setCreated({ email: form.email.trim().toLowerCase(), password: form.password });
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Création impossible");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{created ? "Compte créé" : "Nouveau compte"}</DialogTitle>
          <DialogDescription>
            {created
              ? "Transmets ces identifiants à la personne. Elle pourra changer son mot de passe dans Paramètres."
              : "La personne n'aura accès qu'à ses propres données."}
          </DialogDescription>
        </DialogHeader>

        {created ? (
          <div className="space-y-2 rounded-lg bg-muted/60 p-3 font-mono text-sm">
            <p>Email : {created.email}</p>
            <p>Mot de passe : {created.password}</p>
          </div>
        ) : (
          <form id="create-user" onSubmit={submit} className="space-y-3">
            <div className="grid gap-1.5">
              <Label htmlFor="new-name">Nom</Label>
              <Input
                id="new-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-email">Email</Label>
              <Input
                id="new-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-password">Mot de passe provisoire</Label>
              <div className="flex gap-2">
                <Input
                  id="new-password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="font-mono"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setForm({ ...form, password: generatePassword() })}
                >
                  Générer
                </Button>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.role === "ADMIN"}
                onChange={(e) => setForm({ ...form, role: e.target.checked ? "ADMIN" : "USER" })}
              />
              Administrateur (peut gérer les comptes)
            </label>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </form>
        )}

        <DialogFooter>
          {created ? (
            <Button onClick={() => onOpenChange(false)}>Terminé</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Annuler
              </Button>
              <Button type="submit" form="create-user" disabled={loading}>
                {loading ? "Création..." : "Créer le compte"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ user, onClose }: { user: AdminUser | null; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [prevUser, setPrevUser] = useState(user);

  if (prevUser !== user) {
    setPrevUser(user);
    if (user) {
      setPassword(generatePassword());
      setError(null);
      setDone(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      await api(`/api/admin/users/${user.id}`, "PATCH", { password });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Réinitialisation impossible");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={!!user} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nouveau mot de passe</DialogTitle>
          <DialogDescription>{user?.email}</DialogDescription>
        </DialogHeader>
        {done ? (
          <div className="space-y-2 rounded-lg bg-muted/60 p-3 text-sm">
            <p>Mot de passe modifié. À transmettre :</p>
            <p className="font-mono">{password}</p>
          </div>
        ) : (
          <form id="reset-password" onSubmit={submit} className="space-y-2">
            <div className="flex gap-2">
              <Input
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="font-mono"
                aria-label="Nouveau mot de passe"
              />
              <Button type="button" variant="outline" onClick={() => setPassword(generatePassword())}>
                Générer
              </Button>
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </form>
        )}
        <DialogFooter>
          {done ? (
            <Button onClick={onClose}>Terminé</Button>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>
                Annuler
              </Button>
              <Button type="submit" form="reset-password" disabled={loading}>
                Enregistrer
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
