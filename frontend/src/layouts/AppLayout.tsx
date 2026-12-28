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
  onOpenCommandPalette?: () => void;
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
  onOpenCommandPalette,
  children,
}: AppLayoutProps) {
  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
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
          counts={counts}
          onRefresh={onRefresh}
          onLockApp={onLockApp}
          onOpenCommandPalette={onOpenCommandPalette}
          onOpenPending={() => onSelectSection('pending')}
          onOpenSettings={() => onSelectSection('settings')}
          onOpenAbout={onOpenAbout}
        />
        <main className="flex-1 overflow-y-auto overflow-x-hidden px-5 py-6 lg:px-8 lg:py-7">
          <div className="mx-auto w-full max-w-[1540px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
