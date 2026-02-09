import { Outlet, useLocation } from 'react-router-dom';
import { AppSidebar } from '@/components/AppSidebar';
import { useAppStore, PIPELINE_STEPS } from '@/stores/useAppStore';
import { useSidebarStore } from '@/stores/useSidebarStore';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ChatWidget } from '@/components/chat/ChatWidget';

export function AppLayout() {
  const location = useLocation();
  const { currentStep } = useAppStore();
  const toggleMobile = useSidebarStore((s) => s.toggleMobile);

  const stepMatch = location.pathname.match(/^\/step\/(\d+)$/);
  const viewingStep = stepMatch ? parseInt(stepMatch[1]) : currentStep;
  const currentPipelineStep = PIPELINE_STEPS.find((s) => s.number === viewingStep);

  const TITLE_MAP: Record<string, string> = {
    '/settings': 'Settings',
    '/knowledge-base': 'Knowledge Base',
    '/analytics': 'Analytics',
    '/activity-log': 'Activity Log',
    '/data-overview': 'Data Overview',
    '/funding-rounds': 'FundFlow — Funding Rounds',
    '/funding-timeline': 'FundFlow — Timeline',
    '/combined-export': 'FundFlow — Combined Export',
  };

  const pageTitle = TITLE_MAP[location.pathname]
    ?? (currentPipelineStep ? `Step ${currentPipelineStep.number}: ${currentPipelineStep.name}` : 'PDForce');

  return (
    <div className="flex min-h-screen w-full bg-background">
      <AppSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="flex items-center h-14 px-4 md:px-6 lg:px-8 border-b border-border shrink-0 bg-card gap-3">
          <Button
            variant="ghost"
            size="sm"
            className="md:hidden h-9 w-9 p-0"
            onClick={toggleMobile}
          >
            <Menu className="w-5 h-5" />
          </Button>
          <h1 className="text-base md:text-lg font-semibold text-foreground truncate">{pageTitle}</h1>
        </header>

        {/* Page content */}
        <main className="flex-1 p-4 md:p-6 lg:p-8 overflow-x-hidden">
          <Outlet />
        </main>
      </div>
      <ChatWidget />
    </div>
  );
}
