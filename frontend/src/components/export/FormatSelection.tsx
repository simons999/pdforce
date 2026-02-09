import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { FileSpreadsheet, FileText, Code, Download, Loader2, ChevronDown, Check } from 'lucide-react';
import { useExportStore } from '@/stores/useExportStore';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useState, useEffect } from 'react';

const FORMAT_OPTIONS = [
  {
    id: 'xlsx',
    icon: FileSpreadsheet,
    title: 'Excel Workbook (.xlsx)',
    description: 'Multi-sheet workbook with financial data, key ratios, company summary, validation log, and data dictionary. Best for analysis in Excel.',
    detail: '7 sheets: Financial Data, By Category, Company Summary, Key Ratios, Validation Log, Metadata, Data Dictionary',
  },
  {
    id: 'csv',
    icon: FileText,
    title: 'CSV Files (for R/Python)',
    description: 'Individual CSV files optimized for statistical analysis. UTF-8 encoded with Swedish character support.',
  },
  {
    id: 'xml',
    icon: Code,
    title: 'XML',
    description: 'Structured XML with full financial data and ratios. Compatible with Excel XML import.',
  },
];

export function FormatSelection() {
  const { config, toggleFormat, updateConfig, updateCsvOptions, generateExport, completeExport, currentExport } = useExportStore();
  const companies = useCompanyStore((s) => s.companies);
  const [companyFilterOpen, setCompanyFilterOpen] = useState(false);
  const { selectAllCompanies, deselectAllCompanies, toggleCompany } = useExportStore();

  // Initialize selected companies
  useEffect(() => {
    if (config.selectedCompanyIds.length === 0 && companies.length > 0) {
      selectAllCompanies(companies.map((c) => c.id));
    }
  }, [companies]);

  const isGenerating = currentExport?.status === 'generating';
  const isReady = currentExport?.status === 'ready';

  const handleGenerate = () => {
    generateExport();
    // Simulate generation
    setTimeout(() => completeExport(), 2000);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Export Configuration</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Format cards */}
        {FORMAT_OPTIONS.map((fmt) => {
          const checked = config.formats.includes(fmt.id);
          return (
            <div
              key={fmt.id}
              className={`rounded-lg border p-4 transition-colors cursor-pointer ${checked ? 'border-primary bg-primary/5' : 'border-border hover:border-muted-foreground/30'}`}
              onClick={() => toggleFormat(fmt.id)}
            >
              <div className="flex items-start gap-3">
                <Checkbox
                  checked={checked}
                  onCheckedChange={() => toggleFormat(fmt.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-0.5"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <fmt.icon className="w-4 h-4 text-muted-foreground" />
                    <span className="text-sm font-medium">{fmt.title}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">{fmt.description}</p>
                  {fmt.detail && checked && (
                    <p className="text-xs text-primary mt-1.5">{fmt.detail}</p>
                  )}
                  {/* CSV sub-options */}
                  {fmt.id === 'csv' && checked && (
                    <div className="mt-3 ml-1 space-y-2">
                      {[
                        { key: 'tidy' as const, label: 'Tidy format (one observation per row — recommended for R tidyverse)' },
                        { key: 'wide' as const, label: 'Wide format (one row per company-year)' },
                        { key: 'keyRatios' as const, label: 'Key ratios (DuPont components and growth metrics)' },
                        { key: 'companyMetadata' as const, label: 'Company metadata' },
                        { key: 'validationLog' as const, label: 'Validation log' },
                      ].map((opt) => (
                        <label key={opt.key} className="flex items-center gap-2 text-xs cursor-pointer" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={config.csvOptions[opt.key]}
                            onCheckedChange={() => updateCsvOptions({ [opt.key]: !config.csvOptions[opt.key] })}
                          />
                          {opt.label}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* Additional options */}
        <div className="space-y-3 pt-2">
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <Checkbox
              checked={config.includeValidationLog}
              onCheckedChange={() => updateConfig({ includeValidationLog: !config.includeValidationLog })}
            />
            Include validation log
          </label>
          <label className="flex items-start gap-2 text-sm cursor-pointer">
            <Checkbox
              checked={config.includeDataDictionary}
              onCheckedChange={() => updateConfig({ includeDataDictionary: !config.includeDataDictionary })}
              className="mt-0.5"
            />
            <div>
              Include data dictionary
              <p className="text-xs text-muted-foreground">Generates a methodology-ready document for your thesis appendix</p>
            </div>
          </label>
        </div>

        {/* Company filter */}
        <Collapsible open={companyFilterOpen} onOpenChange={setCompanyFilterOpen}>
          <CollapsibleTrigger className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors w-full">
            <ChevronDown className={`w-4 h-4 transition-transform ${companyFilterOpen ? 'rotate-180' : ''}`} />
            Filter companies (optional)
            <Badge variant="secondary" className="ml-auto text-xs">
              {config.selectedCompanyIds.length} of {companies.length} selected
            </Badge>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-3">
            <div className="border rounded-lg p-3 space-y-2 max-h-48 overflow-y-auto">
              <label className="flex items-center gap-2 text-sm font-medium cursor-pointer pb-2 border-b">
                <Checkbox
                  checked={config.selectedCompanyIds.length === companies.length}
                  onCheckedChange={(checked) => {
                    if (checked) selectAllCompanies(companies.map((c) => c.id));
                    else deselectAllCompanies();
                  }}
                />
                Select All
              </label>
              {companies.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox
                    checked={config.selectedCompanyIds.includes(c.id)}
                    onCheckedChange={() => toggleCompany(c.id)}
                  />
                  {c.name}
                </label>
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>

        {/* Export button */}
        <div className="pt-4">
          {!isReady ? (
            <Button
              className="w-full"
              size="lg"
              disabled={config.formats.length === 0 || isGenerating}
              onClick={handleGenerate}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating files...
                </>
              ) : (
                'Generate Export'
              )}
            </Button>
          ) : (
            <div className="space-y-3">
              <Button className="w-full" size="lg">
                <Download className="w-4 h-4" />
                Download All (.zip)
              </Button>
              <div className="space-y-1.5">
                {currentExport?.files.map((f) => (
                  <div key={f.name} className="flex items-center justify-between text-xs px-2 py-1.5 rounded bg-muted/50">
                    <span className="text-foreground font-medium">{f.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">{f.size}</span>
                      <Button variant="ghost" size="sm" className="h-6 px-2 text-xs">
                        <Download className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
