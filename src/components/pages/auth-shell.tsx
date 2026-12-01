import { Network, Radio } from "lucide-react";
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
          <div className="logo-pulse mx-auto mb-3 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-brand text-primary-foreground shadow-lg shadow-primary/25">
            <Network className="size-7" />
          </div>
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
