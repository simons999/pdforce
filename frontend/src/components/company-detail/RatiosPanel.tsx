import { useMemo, useState } from 'react';
import { ChevronDown, Info } from 'lucide-react';
import { type FieldValue, calcRatios, calcGrowthRatios } from '@/stores/useCompanyDetailStore';
import { formatPct } from '@/lib/formatters';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface Props {
  fields: Record<string, FieldValue>;
  prevFields: Record<string, FieldValue> | null;
}

function RatioItem({ label, value, bold, tooltip }: { label: string; value: string; bold?: boolean; tooltip?: string }) {
  return (
    <div className={`flex items-center justify-between py-1.5 ${bold ? 'border-t border-border pt-3' : ''}`}>
      <span className={`text-sm ${bold ? 'font-semibold text-foreground' : 'text-muted-foreground'} flex items-center gap-1`}>
        {label}
        {tooltip && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Info className="w-3 h-3 text-muted-foreground/50 cursor-help" />
            </TooltipTrigger>
            <TooltipContent><p className="text-xs max-w-[200px]">{tooltip}</p></TooltipContent>
          </Tooltip>
        )}
      </span>
      <span className={`font-mono text-sm ${bold ? 'text-lg font-bold text-foreground' : 'text-foreground'} ${value === '—' ? 'text-muted-foreground' : ''}`}>
        {value}
      </span>
    </div>
  );
}

export function RatiosPanel({ fields, prevFields }: Props) {
  const [open, setOpen] = useState(false);
  const ratios = useMemo(() => calcRatios(fields), [fields]);
  const growth = useMemo(() => calcGrowthRatios(fields, prevFields), [fields, prevFields]);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Card>
        <CollapsibleTrigger asChild>
          <CardHeader className="cursor-pointer hover:bg-muted/30 transition-colors">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Calculated Ratios</CardTitle>
              <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
            </div>
          </CardHeader>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="pt-0">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-1">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">DuPont Components</h4>
                <RatioItem label="Tax Burden" value={formatPct(ratios.taxBurden)} tooltip="Net Income / Income Before Tax" />
                <RatioItem label="Interest Burden" value={formatPct(ratios.interestBurden)} tooltip="Income Before Tax / Operating Income" />
                <RatioItem label="Operating Margin" value={formatPct(ratios.opMargin)} tooltip="Operating Income / Revenue" />
                <RatioItem label="Asset Turnover" value={ratios.assetTurnover != null ? ratios.assetTurnover.toFixed(2) + 'x' : '—'} tooltip="Revenue / Total Assets" />
                <RatioItem label="Equity Multiplier" value={ratios.eqMultiplier != null ? ratios.eqMultiplier.toFixed(2) + 'x' : '—'} tooltip="Total Assets / Total Equity" />
                <RatioItem label="ROE" value={formatPct(ratios.roe)} bold tooltip="Product of all five DuPont components" />
              </div>

              <div className="space-y-1">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Other Ratios</h4>
                <RatioItem label="Net Margin" value={formatPct(ratios.netMargin)} />
                <RatioItem label="ROA" value={formatPct(ratios.roa)} />
                <RatioItem label="Equity Ratio" value={formatPct(ratios.eqRatio)} />
                <RatioItem label="Debt-to-Equity" value={ratios.debtToEquity != null ? ratios.debtToEquity.toFixed(2) + 'x' : '—'} />

                {prevFields && (
                  <>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2 mt-4">Growth</h4>
                    <RatioItem label="Revenue Growth" value={formatPct(growth.revenueGrowth)} />
                    <RatioItem label="Asset Growth" value={formatPct(growth.assetGrowth)} />
                    <RatioItem label="SGR" value={formatPct(growth.sgr)} tooltip="Sustainable Growth Rate = ROE × (1 - payout ratio)" />
                    <RatioItem
                      label="Growth Gap"
                      value={formatPct(growth.growthGap)}
                      tooltip="Revenue growth − SGR. Positive = outgrowing internal financing capacity."
                    />
                  </>
                )}
              </div>
            </div>

            <p className="text-xs text-muted-foreground mt-4 border-t border-border pt-3">
              These ratios are calculated from the values above and will be included in your export.
            </p>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
