import { Radio } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Cadre commun des pages de connexion et d'installation. */
export function AuthShell({
  subtitle,
  children,
  wide,
}: {
  subtitle: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="mesh-bg relative flex min-h-screen items-center justify-center p-4">
      <Card
        className={`glass-card relative w-full animate-scale-in border-primary/15 shadow-xl shadow-primary/5 ${
          wide ? "max-w-lg" : "max-w-md"
        }`}
      >
        <CardHeader className="text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="Ressources Telecom"
            className="mx-auto mb-3 size-16 rounded-2xl object-cover shadow-lg shadow-primary/20 ring-1 ring-border"
          />
          <CardTitle className="font-heading text-2xl">Ressources Telecom</CardTitle>
          <CardDescription className="flex items-center justify-center gap-1.5">
            <Radio className="size-3.5 text-brand" />
            {subtitle}
          </CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </div>
  );
}
