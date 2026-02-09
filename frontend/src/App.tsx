import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import ProjectSetup from "@/pages/ProjectSetup";
import CompaniesPage from "@/pages/CompaniesPage";
import ImportPDFsPage from "@/pages/ImportPDFsPage";
import ExtractDataPage from "@/pages/ExtractDataPage";
import ReviewPage from "@/pages/ReviewPage";
import ExportPage from "@/pages/ExportPage";
import KnowledgeBasePage from "@/pages/KnowledgeBasePage";
import CompanyDetailPage from "@/pages/CompanyDetailPage";
import DataOverviewPage from "@/pages/DataOverviewPage";
import AnalyticsPage from "@/pages/AnalyticsPage";
import ActivityLogPage from "@/pages/ActivityLogPage";
import FundingRoundsPage from "@/pages/FundingRoundsPage";
import FundingTimelinePage from "@/pages/FundingTimelinePage";
import CombinedExportPage from "@/pages/CombinedExportPage";
import PlaceholderStep from "@/pages/PlaceholderStep";
import Settings from "@/pages/Settings";
import NotFound from "@/pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<Navigate to="/step/1" replace />} />
            <Route path="/step/1" element={<ProjectSetup />} />
            <Route path="/step/2" element={<CompaniesPage />} />
            <Route path="/companies/:companyId" element={<CompanyDetailPage />} />
            <Route path="/step/3" element={<ImportPDFsPage />} />
            <Route path="/step/4" element={<ExtractDataPage />} />
            <Route path="/step/5" element={<ReviewPage />} />
            <Route path="/step/6" element={<ExportPage />} />
            <Route path="/step/:stepNumber" element={<PlaceholderStep />} />
            <Route path="/knowledge-base" element={<KnowledgeBasePage />} />
            <Route path="/data-overview" element={<DataOverviewPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/activity-log" element={<ActivityLogPage />} />
            <Route path="/funding-rounds" element={<FundingRoundsPage />} />
            <Route path="/funding-timeline" element={<FundingTimelinePage />} />
            <Route path="/combined-export" element={<CombinedExportPage />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
