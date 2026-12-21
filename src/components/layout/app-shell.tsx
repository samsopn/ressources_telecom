"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { AppSidebar, SidebarNav, SidebarSettingsNav } from "@/components/layout/app-sidebar";
import { FestiveBanner } from "@/components/layout/festive-banner";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useSidebar } from "@/providers/sidebar-provider";
import { Menu } from "lucide-react";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { mobileOpen, setMobileOpen } = useSidebar();
  // Changer de page change la clé : l'animation d'entrée se rejoue
  const pathname = usePathname();

  return (
    <div className="mesh-bg flex min-h-screen bg-background">
      <Suspense fallback={<div className="hidden w-64 border-r md:block" />}>
        {/* Le conteneur est sticky (et non l'aside) : sinon la barre défile avec la page */}
        <div className="animate-slide-in-left sticky top-0 hidden h-dvh shrink-0 self-start md:block">
          <AppSidebar />
        </div>
      </Suspense>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="app-nav w-72 bg-sidebar p-0 text-sidebar-foreground">
          <SheetHeader className="border-b border-sidebar-border px-4 py-4">
            <SheetTitle>Ressources Telecom</SheetTitle>
          </SheetHeader>
          <div className="overflow-y-auto px-3 py-4">
            <Suspense fallback={null}>
              <SidebarNav onNavigate={() => setMobileOpen(false)} />
            </Suspense>
            <div className="mt-5 border-t border-sidebar-border pt-3">
              <SidebarSettingsNav onNavigate={() => setMobileOpen(false)} />
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <FestiveBanner />
        <main key={pathname} className="page-enter flex min-w-0 flex-1 flex-col">
          {children}
        </main>
      </div>
    </div>
  );
}

export function MobileMenuButton() {
  const { setMobileOpen } = useSidebar();

  return (
    <button
      type="button"
      className="inline-flex size-9 items-center justify-center rounded-lg border border-border/60 transition-all duration-200 hover:scale-105 hover:border-primary/40 hover:bg-primary/5 md:hidden"
      onClick={() => setMobileOpen(true)}
      aria-label="Ouvrir le menu"
    >
      <Menu className="size-4" />
    </button>
  );
}
