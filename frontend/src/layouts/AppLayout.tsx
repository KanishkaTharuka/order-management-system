import { ReactNode } from 'react';
import { Sidebar, NavCounts, NavSectionId } from '@/components/layout/Sidebar';
import { TopHeader } from '@/components/layout/TopHeader';

interface AppLayoutProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  counts: NavCounts;
  title: string;
  subtitle: string;
  companyName?: string;
  companyLogoUrl?: string | null;
  onOpenAbout?: () => void;
  backendConnected: boolean;
  dbConnected: boolean;
  isRefreshing: boolean;
  lastSyncedAt: string;
  onRefresh: () => void;
  onLockApp: () => void;
  children: ReactNode;
}

export function AppLayout({
  activeSection,
  onSelectSection,
  counts,
  title,
  subtitle,
  companyName,
  companyLogoUrl,
  onOpenAbout,
  backendConnected,
  dbConnected,
  isRefreshing,
  lastSyncedAt,
  onRefresh,
  onLockApp,
  children,
}: AppLayoutProps) {
  return (
    <div className="flex h-screen w-full overflow-hidden bg-background">
      <Sidebar
        activeSection={activeSection}
        onSelect={onSelectSection}
        counts={counts}
        dbConnected={dbConnected}
        companyName={companyName}
        companyLogoUrl={companyLogoUrl}
        onOpenAbout={onOpenAbout}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopHeader
          title={title}
          subtitle={subtitle}
          companyName={companyName}
          companyLogoUrl={companyLogoUrl}
          backendConnected={backendConnected}
          dbConnected={dbConnected}
          isRefreshing={isRefreshing}
          lastSyncedAt={lastSyncedAt}
          onRefresh={onRefresh}
          onLockApp={onLockApp}
        />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </div>
  );
}
