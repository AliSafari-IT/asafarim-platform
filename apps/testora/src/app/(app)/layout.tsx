import { SidebarNav } from "@/components/sidebar-nav";
import { RunProvider } from "@/components/run-provider";
import { ScrollNav } from "@/components/scroll-nav";
import { AppBadge } from "@/components/app-badge";
import { PlatformHeader } from "@/components/platform-header";
import { getActiveProjectId } from "@/lib/active-project";
import { CanManageProvider } from "@/components/viewer-role";
import { canManageCatalog, canRunTests } from "@/lib/viewer-role";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [activeProject, canManage, mayRunTests] = await Promise.all([
    getActiveProjectId(),
    canManageCatalog(),
    canRunTests(),
  ]);
  return (
    <CanManageProvider value={canManage} canRunTests={mayRunTests}>
    <div className="flex h-[calc(100vh_-_var(--asafarim-env-banner-height,0px))] flex-col">
      {/* Shared platform header on desktop; on mobile the sidebar's own top
          bar (with the menu toggle) takes over, so hide this to avoid two bars. */}
      <div className="hidden md:block">
        <PlatformHeader />
      </div>
      <div className="flex min-h-0 flex-1">
        <RunProvider initialProject={activeProject}>
          <SidebarNav />
          {/* pt accounts for the fixed mobile top bar (h-14); reset from md up. */}
          <main className="flex-1 overflow-y-auto p-8 pt-20 md:pt-8">{children}</main>
          <AppBadge />
          <ScrollNav />
        </RunProvider>
      </div>
    </div>
    </CanManageProvider>
  );
}
