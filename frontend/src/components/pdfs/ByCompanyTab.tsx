import { useState, useCallback } from 'react';
import { Badge } from '@/components/ui/badge';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useSectorStore } from '@/stores/useSectorStore';
import { usePDFStore, type PDFFile } from '@/stores/usePDFStore';
import { toast } from '@/hooks/use-toast';
import { CompanySelector } from './CompanySelector';
import { DropZone } from './DropZone';
import { UploadFileRow } from './UploadFileRow';
import { CompanyPDFTable } from './CompanyPDFTable';

export function ByCompanyTab() {
  const { companies } = useCompanyStore();
  const { getSectorLabel, getSectorColor } = useSectorStore();
  const {
    lastSelectedCompanyId, setLastSelectedCompanyId,
    addPDF, updatePDF, deletePDF, getCompanyPDFs, getCompanyYears,
  } = usePDFStore();

  const [recentUploads, setRecentUploads] = useState<PDFFile[]>([]);
  const selectedCompany = companies.find((c) => c.id === lastSelectedCompanyId);
  const companyPDFs = selectedCompany ? getCompanyPDFs(selectedCompany.id) : [];
  const coveredYears = selectedCompany ? getCompanyYears(selectedCompany.id) : [];

  const handleFiles = useCallback(
    (files: File[]) => {
      if (!selectedCompany) return;
      const newPdfs: PDFFile[] = files.map((f) => {
        // Try to detect year from filename
        const yearMatch = f.name.match(/(20\d{2})/);
        const detectedYear = yearMatch ? parseInt(yearMatch[1]) : null;
        const pdf: PDFFile = {
          id: crypto.randomUUID(),
          company_id: selectedCompany.id,
          filename: f.name,
          year: detectedYear,
          page_count: Math.floor(Math.random() * 80) + 20, // simulated
          tables_detected: Math.floor(Math.random() * 15) + 2, // simulated
          status: 'uploading',
          uploaded_at: new Date().toISOString(),
        };
        addPDF(pdf);
        // Simulate upload completing
        setTimeout(() => {
          updatePDF(pdf.id, { status: 'uploaded' });
        }, 1000 + Math.random() * 1500);
        return pdf;
      });
      setRecentUploads((prev) => [...newPdfs, ...prev]);
      toast({ title: `Uploading ${files.length} file(s)` });
    },
    [selectedCompany, addPDF, updatePDF]
  );

  const handleYearChange = useCallback(
    (id: string, year: number | null) => {
      updatePDF(id, { year });
      setRecentUploads((prev) =>
        prev.map((p) => (p.id === id ? { ...p, year } : p))
      );
    },
    [updatePDF]
  );

  return (
    <div className="space-y-5">
      <CompanySelector
        companies={companies}
        selectedId={lastSelectedCompanyId}
        onSelect={setLastSelectedCompanyId}
      />

      {selectedCompany && (
        <>
          {/* Company card */}
          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-foreground">{selectedCompany.name}</h3>
                <p className="text-sm text-muted-foreground font-mono">{selectedCompany.org_number}</p>
              </div>
              <div className="flex items-center gap-3">
                <Badge
                  variant="secondary"
                  style={{ backgroundColor: `hsl(${getSectorColor(selectedCompany.sector)} / 0.1)`, color: `hsl(${getSectorColor(selectedCompany.sector)})` }}
                >
                  {getSectorLabel(selectedCompany.sector)}
                </Badge>
                <span className="text-sm text-muted-foreground">
                  {companyPDFs.length} PDF{companyPDFs.length !== 1 ? 's' : ''}
                </span>
              </div>
            </div>
            {coveredYears.length > 0 && (
              <div className="flex gap-1.5 mt-3 flex-wrap">
                {coveredYears.map((y) => (
                  <Badge key={y} variant="secondary" className="bg-success/10 text-success text-xs">
                    {y}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          {/* Upload zone */}
          <DropZone onFiles={handleFiles} />

          {/* Recent uploads */}
          {recentUploads.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-medium text-foreground">Recent Uploads</h4>
              {recentUploads.map((pdf) => (
                <UploadFileRow
                  key={pdf.id}
                  pdf={usePDFStore.getState().pdfs.find((p) => p.id === pdf.id) || pdf}
                  onYearChange={handleYearChange}
                  existingYears={coveredYears}
                />
              ))}
            </div>
          )}

          {/* Existing PDFs table */}
          <div>
            <h4 className="text-sm font-medium text-foreground mb-2">Uploaded Files</h4>
            <CompanyPDFTable
              pdfs={companyPDFs.filter((p) => p.status !== 'uploading')}
              onDelete={deletePDF}
            />
          </div>
        </>
      )}

      {!selectedCompany && companies.length > 0 && (
        <div className="text-center py-12 text-sm text-muted-foreground">
          Select a company above to start uploading PDFs.
        </div>
      )}

      {companies.length === 0 && (
        <div className="text-center py-12 text-sm text-muted-foreground">
          No companies registered. Go to Step 2 to add companies first.
        </div>
      )}
    </div>
  );
}
