import { useNavigate, useLocation } from 'react-router-dom';
import { FileText, Settings, Check, Brain, Grid3X3, BarChart3, Clock, X, Coins, LineChart, FileOutput } from 'lucide-react';
import { useAppStore, PIPELINE_STEPS } from '@/stores/useAppStore';
import { useKnowledgeBaseStore } from '@/stores/useKnowledgeBaseStore';
import { useSidebarStore } from '@/stores/useSidebarStore';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const FUNDFLOW_LINKS = [
  { path: '/funding-rounds', icon: Coins, label: 'Funding Rounds', desc: 'Manage funding data' },
  { path: '/funding-timeline', icon: LineChart, label: 'Funding Timeline', desc: 'Visualize funding progression' },
  { path: '/combined-export', icon: FileOutput, label: 'Combined Export', desc: 'Export merged dataset' },
];

const TOOLS_LINKS = [
  { path: '/analytics', icon: BarChart3, label: 'Analytics' },
  { path: '/activity-log', icon: Clock, label: 'Activity Log' },
  { path: '/data-overview', icon: Grid3X3, label: 'Data Overview' },
  { path: '/knowledge-base', icon: Brain, label: 'Knowledge Base', hasBadge: true },
  { path: '/settings', icon: Settings, label: 'Settings' },
];

export function AppSidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { getStepStatus, canNavigateToStep, setCurrentStep } = useAppStore();
  const mobileOpen = useSidebarStore((s) => s.mobileOpen);
  const setMobileOpen = useSidebarStore((s) => s.setMobileOpen);

  const kbTerms = useKnowledgeBaseStore((s) => s.terms);
  const kbLessons = useKnowledgeBaseStore((s) => s.lessons);
  const kbCount = kbTerms.filter((t) => t.source !== 'default').length + kbLessons.length;

  const handleStepClick = (stepNumber: number) => {
    if (!canNavigateToStep(stepNumber)) return;
    setCurrentStep(stepNumber);
    navigate(`/step/${stepNumber}`);
    setMobileOpen(false);
  };

  const handleNavClick = (path: string) => {
    navigate(path);
    setMobileOpen(false);
  };

  const isActive = (path: string) => location.pathname === path;

  // Render a nav link button (full or collapsed)
  const renderNavBtn = (link: { path: string; icon: any; label: string; hasBadge?: boolean; desc?: string }, collapsed: boolean) => {
    const Icon = link.icon;
    const active = isActive(link.path);
    const showBadge = link.hasBadge && kbCount > 0;

    const btn = (
      <button
        key={link.path}
        onClick={() => handleNavClick(link.path)}
        className={cn(
          'flex items-center w-full rounded-lg text-sm transition-colors',
          collapsed ? 'justify-center p-2' : 'gap-2.5 px-3 py-2',
          active
            ? 'bg-sidebar-accent text-sidebar-accent-foreground'
            : 'text-sidebar-muted hover:bg-sidebar-accent/50 hover:text-sidebar-foreground',
        )}
      >
        <Icon className="w-4 h-4 shrink-0" />
        {!collapsed && (
          <>
            <span className="truncate">{link.label}</span>
            {showBadge && (
              <span className="ml-auto text-xs bg-sidebar-primary/20 text-sidebar-primary px-1.5 py-0.5 rounded-full tabular-nums">
                {kbCount}
              </span>
            )}
          </>
        )}
      </button>
    );

    if (collapsed) {
      return (
        <Tooltip key={link.path}>
          <TooltipTrigger asChild>{btn}</TooltipTrigger>
          <TooltipContent side="right" className="text-xs">{link.label}</TooltipContent>
        </Tooltip>
      );
    }
    return btn;
  };

  const sidebarContent = (collapsed: boolean) => (
    <>
      {/* Logo */}
      <div className={cn(
        'flex items-center border-b border-sidebar-border shrink-0',
        collapsed ? 'justify-center px-2 py-4' : 'gap-2.5 px-5 py-5'
      )}>
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-sidebar-primary shrink-0">
          <FileText className="w-4 h-4 text-sidebar-primary-foreground" />
        </div>
        {!collapsed && (
          <span className="text-lg font-semibold tracking-tight text-sidebar-foreground">PDForce</span>
        )}
        {mobileOpen && !collapsed && (
          <button onClick={() => setMobileOpen(false)} className="ml-auto p-1 rounded hover:bg-sidebar-accent">
            <X className="w-5 h-5 text-sidebar-muted" />
          </button>
        )}
      </div>

      {/* Scrollable nav area */}
      <div className={cn('flex-1 overflow-y-auto py-3 space-y-1', collapsed ? 'px-1.5' : 'px-3')}>
        {/* Section 1: Extraction Pipeline */}
        {!collapsed && (
          <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-widest text-sidebar-muted">Extraction Pipeline</p>
        )}
        {PIPELINE_STEPS.map((step) => {
          const status = getStepStatus(step.number);
          const canNav = canNavigateToStep(step.number);

          const indicator = (
            <div className={cn(
              'flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold shrink-0',
              status === 'completed' && 'bg-success text-success-foreground',
              status === 'current' && 'bg-sidebar-primary text-sidebar-primary-foreground',
              status === 'upcoming' && 'bg-sidebar-border text-sidebar-muted',
            )}>
              {status === 'completed' ? <Check className="w-3.5 h-3.5" /> : step.number}
            </div>
          );

          const btn = (
            <button
              key={step.number}
              onClick={() => handleStepClick(step.number)}
              disabled={!canNav}
              className={cn(
                'flex items-center w-full rounded-lg text-left transition-colors',
                collapsed ? 'justify-center p-2' : 'items-start gap-3 px-3 py-2.5',
                status === 'current' && 'bg-sidebar-accent text-sidebar-accent-foreground cursor-pointer',
                status === 'completed' && canNav && 'hover:bg-sidebar-accent/50 cursor-pointer',
                status === 'upcoming' && 'opacity-40 cursor-not-allowed',
              )}
            >
              {indicator}
              {!collapsed && (
                <div className="min-w-0">
                  <div className={cn(
                    'text-sm font-medium leading-tight',
                    status === 'upcoming' ? 'text-sidebar-muted' : 'text-sidebar-foreground',
                  )}>
                    {step.name}
                  </div>
                  <div className="text-xs text-sidebar-muted mt-0.5 leading-tight">{step.description}</div>
                </div>
              )}
            </button>
          );

          if (collapsed) {
            return (
              <Tooltip key={step.number}>
                <TooltipTrigger asChild>{btn}</TooltipTrigger>
                <TooltipContent side="right" className="text-xs">{step.name}</TooltipContent>
              </Tooltip>
            );
          }
          return btn;
        })}

        {/* Divider + Section 2: FundFlow */}
        <div className="border-t border-sidebar-border my-3" />
        {!collapsed && (
          <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-widest text-sidebar-muted">Funding Tracker</p>
        )}
        {FUNDFLOW_LINKS.map((link) => renderNavBtn(link, collapsed))}

        {/* Divider + Section 3: Tools */}
        <div className="border-t border-sidebar-border my-3" />
        {!collapsed && (
          <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-widest text-sidebar-muted">Tools</p>
        )}
        {TOOLS_LINKS.map((link) => renderNavBtn(link, collapsed))}
      </div>
    </>
  );

  return (
    <>
      {/* Desktop: full sidebar */}
      <aside className="hidden lg:flex flex-col w-[260px] min-h-screen bg-sidebar text-sidebar-foreground border-r border-sidebar-border shrink-0">
        {sidebarContent(false)}
      </aside>

      {/* Tablet: icon rail */}
      <aside className="hidden md:flex lg:hidden flex-col w-[60px] min-h-screen bg-sidebar text-sidebar-foreground border-r border-sidebar-border shrink-0">
        {sidebarContent(true)}
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <>
          <div className="fixed inset-0 bg-black/50 z-40 md:hidden" onClick={() => setMobileOpen(false)} />
          <aside className="fixed inset-y-0 left-0 w-[280px] z-50 flex flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border md:hidden overflow-y-auto">
            {sidebarContent(false)}
          </aside>
        </>
      )}
    </>
  );
}
