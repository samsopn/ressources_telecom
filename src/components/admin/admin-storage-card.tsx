"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ExternalLink, HardDrive, RefreshCw, Trash2 } from "lucide-react";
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

type OrphanFile = {
  url: string;
  pathname: string;
  size: number;
  uploadedAt: string;
  ownerEmail: string | null;
};

type StorageAudit = {
  configured: boolean;
  scanned: number;
  truncated: boolean;
  usedCount: number;
  recentSkipped: number;
  orphans: OrphanFile[];
  orphanBytes: number;
};

type DeleteResult = { deleted: number; freedBytes: number; skipped: number };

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

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} Go`;
}

function fileNameOf(pathname: string) {
  return pathname.split("/").pop() ?? pathname;
}

/** Fichiers du stockage qu'aucune ressource n'utilise plus : liste d'abord, suppression sur confirmation. */
export function AdminStorageCard() {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<DeleteResult | null>(null);

  const audit = useQuery({
    queryKey: ["admin-storage"],
    queryFn: () => api<StorageAudit>("/api/admin/storage"),
    enabled: false,
    retry: false,
  });

  const cleanup = useMutation({
    mutationFn: (urls: string[]) => api<DeleteResult>("/api/admin/storage", "POST", { urls }),
    onSuccess: (data) => {
      setResult(data);
      setConfirmOpen(false);
      audit.refetch();
    },
  });

  const data = audit.data;
  const orphans = data?.orphans ?? [];

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <HardDrive className="size-4" />
              Fichiers orphelins
            </h2>
            <p className="text-sm text-muted-foreground">
              Fichiers encore stockés en ligne alors qu&apos;aucune ressource ne les utilise. L&apos;analyse ne
              supprime rien.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => {
              setResult(null);
              cleanup.reset();
              audit.refetch();
            }}
            disabled={audit.isFetching}
          >
            <RefreshCw data-icon="inline-start" className={audit.isFetching ? "animate-spin" : undefined} />
            {audit.isFetching ? "Analyse..." : data ? "Relancer l'analyse" : "Analyser le stockage"}
          </Button>
        </div>

        {result ? (
          <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm">
            {result.deleted} fichier(s) supprimé(s), {formatBytes(result.freedBytes)} libéré(s).
            {result.skipped ? ` ${result.skipped} fichier(s) gardé(s) car de nouveau utilisé(s).` : ""}
          </p>
        ) : null}

        {audit.error ? (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {(audit.error as Error).message}
          </p>
        ) : null}

        {data && !data.configured ? (
          <p className="text-sm text-muted-foreground">
            Le stockage Vercel Blob n&apos;est pas configuré ici : rien à analyser.
          </p>
        ) : null}

        {data?.configured ? (
          <>
            <p className="text-sm text-muted-foreground">
              {data.scanned} fichier(s) examiné(s) · {data.usedCount} utilisé(s) ·{" "}
              <strong className="text-foreground">
                {orphans.length} orphelin(s) ({formatBytes(data.orphanBytes)})
              </strong>
              {data.recentSkipped
                ? ` · ${data.recentSkipped} envoyé(s) il y a moins de 24 h, ignoré(s) par prudence`
                : ""}
              {data.truncated ? " · analyse limitée aux 10 000 premiers fichiers" : ""}
            </p>

            {orphans.length ? (
              <>
                <div className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border">
                  {orphans.map((file) => (
                    <div key={file.url} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{fileNameOf(file.pathname)}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {file.ownerEmail ?? "compte supprimé ou inconnu"} · envoyé le{" "}
                          {new Date(file.uploadedAt).toLocaleDateString("fr-FR")}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(file.size)}</span>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Ouvrir ${fileNameOf(file.pathname)}`}
                        render={<a href={file.url} target="_blank" rel="noreferrer" />}
                      >
                        <ExternalLink />
                      </Button>
                    </div>
                  ))}
                </div>
                <Button variant="destructive" onClick={() => setConfirmOpen(true)}>
                  <Trash2 data-icon="inline-start" />
                  Supprimer les {orphans.length} fichier(s)
                </Button>
              </>
            ) : (
              <p className="text-sm">Aucun fichier orphelin : le stockage est propre.</p>
            )}
          </>
        ) : null}
      </CardContent>

      <Dialog open={confirmOpen} onOpenChange={(open) => !cleanup.isPending && setConfirmOpen(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Supprimer définitivement ?</DialogTitle>
            <DialogDescription>
              {orphans.length} fichier(s) ({formatBytes(data?.orphanBytes ?? 0)}) seront effacés du stockage, sans
              retour possible. Chaque fichier est revérifié juste avant : ceux qui seraient de nouveau utilisés
              sont gardés.
            </DialogDescription>
          </DialogHeader>
          {cleanup.error ? <p className="text-sm text-destructive">{(cleanup.error as Error).message}</p> : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={cleanup.isPending}>
              Annuler
            </Button>
            <Button
              variant="destructive"
              disabled={cleanup.isPending}
              onClick={() => cleanup.mutate(orphans.map((file) => file.url))}
            >
              {cleanup.isPending ? "Suppression..." : "Supprimer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
