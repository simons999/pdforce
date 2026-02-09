import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Upload, Search, Building2 } from 'lucide-react';
import { useCompanyStore, type Company } from '@/stores/useCompanyStore';
import { useSectorStore } from '@/stores/useSectorStore';
import { useAppStore } from '@/stores/useAppStore';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CompanyStats } from '@/components/companies/CompanyStats';
import { CompanyTable } from '@/components/companies/CompanyTable';
import { AddCompanyModal } from '@/components/companies/AddCompanyModal';
import { EditCompanyModal } from '@/components/companies/EditCompanyModal';
import { DeleteCompanyDialog } from '@/components/companies/DeleteCompanyDialog';
import { CSVImportModal } from '@/components/companies/CSVImportModal';
import { ManageSectorsPopover } from '@/components/companies/ManageSectorsPopover';

export default function CompaniesPage() {
  const navigate = useNavigate();
  const { companies, search, sectorFilter, setSearch, setSectorFilter, getSectorCounts } =
    useCompanyStore();
  const { sectors } = useSectorStore();
  const { completeStep, advanceToNextStep, setCurrentStep } = useAppStore();

  const [addOpen, setAddOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [editCompany, setEditCompany] = useState<Company | null>(null);
  const [deleteCompany, setDeleteCompany] = useState<Company | null>(null);

  const counts = getSectorCounts();
  const hasCompanies = companies.length > 0;

  const handleContinue = () => {
    completeStep(2);
    advanceToNextStep();
    setCurrentStep(3);
    navigate('/step/3');
  };

  // Empty state
  if (!hasCompanies && !search && sectorFilter === 'all') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-foreground">Company Registry</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Add the companies you're researching. You'll upload their annual reports in the next step.
          </p>
        </div>

        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-muted mb-6">
            <Building2 className="w-8 h-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-semibold text-foreground mb-1">No companies registered yet</h3>
          <p className="text-sm text-muted-foreground mb-6 max-w-sm">
            Start by adding individual companies or import a batch from a CSV file.
          </p>
          <div className="flex gap-3">
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="w-4 h-4 mr-1.5" />
              Add Your First Company
            </Button>
            <Button variant="outline" onClick={() => setCsvOpen(true)}>
              <Upload className="w-4 h-4 mr-1.5" />
              Import from CSV
            </Button>
          </div>
          <div className="mt-4">
            <ManageSectorsPopover />
            <span className="ml-2 text-xs text-muted-foreground">Manage sector categories</span>
          </div>
        </div>

        <AddCompanyModal open={addOpen} onClose={() => setAddOpen(false)} />
        <CSVImportModal open={csvOpen} onClose={() => setCsvOpen(false)} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-foreground">Company Registry</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Add the companies you're researching. You'll upload their annual reports in the next step.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button onClick={() => setAddOpen(true)} className="min-h-[44px] md:min-h-0">
            <Plus className="w-4 h-4 mr-1.5" />
            Add Company
          </Button>
          <Button variant="outline" onClick={() => setCsvOpen(true)} className="min-h-[44px] md:min-h-0">
            <Upload className="w-4 h-4 mr-1.5" />
            Import CSV
          </Button>
        </div>
      </div>

      {/* Stats */}
      <CompanyStats />

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or org number..."
            className="pl-9"
          />
        </div>
        <Select
          value={sectorFilter}
          onValueChange={setSectorFilter}
        >
          <SelectTrigger className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Sectors ({companies.length})</SelectItem>
            {sectors.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                <span className="inline-flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: `hsl(${s.color})` }} />
                  {s.label} ({counts[s.id] || 0})
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <ManageSectorsPopover />
      </div>

      {/* Table */}
      <CompanyTable
        onEdit={(c) => setEditCompany(c)}
        onDelete={(c) => setDeleteCompany(c)}
      />

      {/* Continue */}
      {hasCompanies && (
        <div className="flex items-center justify-end gap-4 pt-2">
          <p className="text-sm text-muted-foreground">You can always come back to add more companies later</p>
          <Button onClick={handleContinue}>Continue to Next Step →</Button>
        </div>
      )}

      {/* Modals */}
      <AddCompanyModal open={addOpen} onClose={() => setAddOpen(false)} />
      <EditCompanyModal open={!!editCompany} company={editCompany} onClose={() => setEditCompany(null)} />
      <DeleteCompanyDialog open={!!deleteCompany} company={deleteCompany} onClose={() => setDeleteCompany(null)} />
      <CSVImportModal open={csvOpen} onClose={() => setCsvOpen(false)} />
    </div>
  );
}
