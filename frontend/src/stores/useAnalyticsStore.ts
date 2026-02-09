import { create } from 'zustand';
import { useCompanyStore, Company } from './useCompanyStore';
import { useCompanyDetailStore, YearData, calcRatios, calcGrowthRatios } from './useCompanyDetailStore';
import { useSectorStore } from './useSectorStore';

export interface CompanyYearMetrics {
  companyId: string;
  companyName: string;
  sector: string;
  year: number;
  revenue: number | null;
  operatingIncome: number | null;
  netIncome: number | null;
  totalAssets: number | null;
  totalEquity: number | null;
  opMargin: number | null;
  roe: number | null;
  roa: number | null;
  taxBurden: number | null;
  interestBurden: number | null;
  assetTurnover: number | null;
  eqMultiplier: number | null;
  eqRatio: number | null;
  revenueGrowth: number | null;
  sgr: number | null;
  growthGap: number | null;
}

export interface SectorAggregate {
  sector: string;
  sectorLabel: string;
  count: number;
  medianRevenue: number | null;
  meanRevenue: number | null;
  medianOpMargin: number | null;
  medianRoe: number | null;
  medianEqRatio: number | null;
  medianAssetTurnover: number | null;
  medianSgr: number | null;
  medianGrowthGap: number | null;
  // DuPont component aggregates
  dupontMedians: {
    taxBurden: number | null;
    interestBurden: number | null;
    opMargin: number | null;
    assetTurnover: number | null;
    eqMultiplier: number | null;
  };
  dupontMeans: {
    taxBurden: number | null;
    interestBurden: number | null;
    opMargin: number | null;
    assetTurnover: number | null;
    eqMultiplier: number | null;
  };
}

function median(arr: number[]): number | null {
  if (arr.length === 0) return null;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function mean(arr: number[]): number | null {
  if (arr.length === 0) return null;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

function notNull<T>(v: T | null | undefined): v is T {
  return v != null;
}

export function computeAllMetrics(): CompanyYearMetrics[] {
  const companies = useCompanyStore.getState().companies;
  const detailStore = useCompanyDetailStore.getState();
  const results: CompanyYearMetrics[] = [];

  for (const company of companies) {
    const years = company.years_covered.length > 0 ? company.years_covered : [2019, 2020, 2021, 2022];

    // Ensure year data exists
    const yearDataMap: Record<number, YearData> = {};
    for (const year of years) {
      yearDataMap[year] = detailStore.getYearData(company.id, year)!;
    }

    const sortedYears = [...years].sort((a, b) => a - b);

    for (const year of sortedYears) {
      const yd = yearDataMap[year];
      if (!yd) continue;

      const ratios = calcRatios(yd.fields);
      const prevYear = sortedYears[sortedYears.indexOf(year) - 1];
      const prevYd = prevYear ? yearDataMap[prevYear] : null;
      const growth = calcGrowthRatios(yd.fields, prevYd?.fields ?? null);

      results.push({
        companyId: company.id,
        companyName: company.name,
        sector: company.sector,
        year,
        revenue: yd.fields.revenue?.value ?? null,
        operatingIncome: yd.fields.operating_income?.value ?? null,
        netIncome: yd.fields.net_income?.value ?? null,
        totalAssets: yd.fields.total_assets?.value ?? null,
        totalEquity: yd.fields.total_equity?.value ?? null,
        opMargin: ratios.opMargin,
        roe: ratios.roe,
        roa: ratios.roa,
        taxBurden: ratios.taxBurden,
        interestBurden: ratios.interestBurden,
        assetTurnover: ratios.assetTurnover,
        eqMultiplier: ratios.eqMultiplier,
        eqRatio: ratios.eqRatio,
        revenueGrowth: growth.revenueGrowth,
        sgr: growth.sgr,
        growthGap: growth.growthGap,
      });
    }
  }

  return results;
}

export function computeSectorAggregates(metrics: CompanyYearMetrics[]): SectorAggregate[] {
  const sectorStore = useSectorStore.getState();
  const sectorGroups: Record<string, CompanyYearMetrics[]> = {};

  for (const m of metrics) {
    if (!sectorGroups[m.sector]) sectorGroups[m.sector] = [];
    sectorGroups[m.sector].push(m);
  }

  return Object.entries(sectorGroups).map(([sector, items]) => {
    const revenues = items.map((i) => i.revenue).filter(notNull);
    const opMargins = items.map((i) => i.opMargin).filter(notNull);
    const roes = items.map((i) => i.roe).filter(notNull);
    const eqRatios = items.map((i) => i.eqRatio).filter(notNull);
    const assetTurnovers = items.map((i) => i.assetTurnover).filter(notNull);
    const sgrs = items.map((i) => i.sgr).filter(notNull);
    const growthGaps = items.map((i) => i.growthGap).filter(notNull);
    const taxBurdens = items.map((i) => i.taxBurden).filter(notNull);
    const interestBurdens = items.map((i) => i.interestBurden).filter(notNull);
    const eqMultipliers = items.map((i) => i.eqMultiplier).filter(notNull);

    return {
      sector,
      sectorLabel: sectorStore.getSectorLabel(sector),
      count: new Set(items.map((i) => i.companyId)).size,
      medianRevenue: median(revenues),
      meanRevenue: mean(revenues),
      medianOpMargin: median(opMargins),
      medianRoe: median(roes),
      medianEqRatio: median(eqRatios),
      medianAssetTurnover: median(assetTurnovers),
      medianSgr: median(sgrs),
      medianGrowthGap: median(growthGaps),
      dupontMedians: {
        taxBurden: median(taxBurdens),
        interestBurden: median(interestBurdens),
        opMargin: median(opMargins),
        assetTurnover: median(assetTurnovers),
        eqMultiplier: median(eqMultipliers),
      },
      dupontMeans: {
        taxBurden: mean(taxBurdens),
        interestBurden: mean(interestBurdens),
        opMargin: mean(opMargins),
        assetTurnover: mean(assetTurnovers),
        eqMultiplier: mean(eqMultipliers),
      },
    };
  });
}
