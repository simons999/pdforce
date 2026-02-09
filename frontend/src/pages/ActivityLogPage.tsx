import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { Clock, Download, X, Search } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import {
  useActivityLogStore,
  ACTION_TYPE_CONFIG,
  STATUS_CONFIG,
  LogActionType,
  LogStatus,
  LogEntry,
} from '@/stores/useActivityLogStore';

const ACTION_TYPES = Object.keys(ACTION_TYPE_CONFIG) as LogActionType[];
const PER_PAGE = 50;

const QUICK_RANGES = [
  { label: 'Today', days: 0 },
  { label: 'Last 7 days', days: 7 },
  { label: 'Last 30 days', days: 30 },
  { label: 'All time', days: -1 },
];

export default function ActivityLogPage() {
  const entries = useActivityLogStore((s) => s.entries);
  const navigate = useNavigate();

  // Filters
  const [selectedTypes, setSelectedTypes] = useState<LogActionType[]>([...ACTION_TYPES]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState<Date | undefined>(undefined);
  const [dateTo, setDateTo] = useState<Date | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  // Unique companies for filter
  const companyOptions = useMemo(() => {
    const map = new Map<string, string>();
    entries.forEach((e) => {
      if (e.companyId && e.companyName) map.set(e.companyId, e.companyName);
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [entries]);

  // Filter
  const filtered = useMemo(() => {
    let result = entries;

    result = result.filter((e) => selectedTypes.includes(e.type));

    if (statusFilter !== 'all') {
      result = result.filter((e) => e.status === statusFilter);
    }
    if (companyFilter !== 'all') {
      result = result.filter((e) => e.companyId === companyFilter);
    }
    if (dateFrom) {
      const from = new Date(dateFrom);
      from.setHours(0, 0, 0, 0);
      result = result.filter((e) => new Date(e.timestamp) >= from);
    }
    if (dateTo) {
      const to = new Date(dateTo);
      to.setHours(23, 59, 59, 999);
      result = result.filter((e) => new Date(e.timestamp) <= to);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (e) =>
          e.detail.toLowerCase().includes(q) ||
          e.action.toLowerCase().includes(q) ||
          (e.companyName?.toLowerCase().includes(q) ?? false)
      );
    }

    result.sort((a, b) => {
      const diff = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
      return sortDir === 'desc' ? -diff : diff;
    });

    return result;
  }, [entries, selectedTypes, statusFilter, companyFilter, dateFrom, dateTo, search, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const pageEntries = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  // Stats
  const errorCount = filtered.filter((e) => e.status === 'error').length;
  const manualEdits = filtered.filter((e) => e.type === 'manual_edit').length;
  const aiCorrections = filtered.filter((e) => e.type === 'ai_verification').length;

  const toggleType = (t: LogActionType) => {
    setSelectedTypes((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
    );
    setPage(1);
  };

  const clearFilters = () => {
    setSelectedTypes([...ACTION_TYPES]);
    setStatusFilter('all');
    setCompanyFilter('all');
    setSearch('');
    setDateFrom(undefined);
    setDateTo(undefined);
    setPage(1);
  };

  const applyQuickRange = (days: number) => {
    if (days < 0) {
      setDateFrom(undefined);
      setDateTo(undefined);
    } else {
      const to = new Date();
      const from = new Date();
      from.setDate(from.getDate() - days);
      from.setHours(0, 0, 0, 0);
      setDateFrom(from);
      setDateTo(to);
    }
    setPage(1);
  };

  const exportCSV = () => {
    const header = 'timestamp,type,company_name,fiscal_year,action,status,detail';
    const rows = filtered.map((e) =>
      [
        e.timestamp,
        e.type,
        e.companyName ?? '',
        e.year ?? '',
        e.action,
        e.status,
        `"${e.detail.replace(/"/g, '""')}"`,
      ].join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pdforce-activity-log-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (entries.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-center">
        <Clock className="w-16 h-16 text-muted-foreground/30 mb-4" />
        <h2 className="text-xl font-semibold mb-2">No activity recorded yet</h2>
        <p className="text-muted-foreground max-w-md">
          Activity will appear here as you use PDForce. Every upload, extraction, edit, and export is logged automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Activity Log</h1>
        <p className="text-muted-foreground mt-1">Complete audit trail of all actions in PDForce</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Total Actions', value: filtered.length, className: '' },
          { label: 'Errors', value: errorCount, className: errorCount > 0 ? 'text-destructive' : '' },
          { label: 'Manual Edits', value: manualEdits, className: '' },
          { label: 'AI Corrections', value: aiCorrections, className: '' },
        ].map((s) => (
          <Card key={s.label}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{s.label}</p>
              <p className={cn('text-2xl font-bold tabular-nums', s.className)}>{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 p-4 rounded-lg border bg-card">
        {/* Date quick presets */}
        <div className="flex gap-1">
          {QUICK_RANGES.map((r) => (
            <Button key={r.label} variant="outline" size="sm" className="h-7 text-xs" onClick={() => applyQuickRange(r.days)}>
              {r.label}
            </Button>
          ))}
        </div>

        {/* Date from */}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-7 text-xs">
              {dateFrom ? format(dateFrom, 'MMM d') : 'From'}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar mode="single" selected={dateFrom} onSelect={setDateFrom} className="p-3 pointer-events-auto" />
          </PopoverContent>
        </Popover>

        {/* Date to */}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-7 text-xs">
              {dateTo ? format(dateTo, 'MMM d') : 'To'}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar mode="single" selected={dateTo} onSelect={setDateTo} className="p-3 pointer-events-auto" />
          </PopoverContent>
        </Popover>

        {/* Action type multi-select */}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-7 text-xs gap-1">
              Types
              {selectedTypes.length < ACTION_TYPES.length && (
                <Badge variant="secondary" className="text-[10px] px-1 py-0">{selectedTypes.length}</Badge>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-56" align="start">
            <div className="space-y-1.5">
              {ACTION_TYPES.map((t) => {
                const cfg = ACTION_TYPE_CONFIG[t];
                return (
                  <label key={t} className="flex items-center gap-2 text-sm cursor-pointer">
                    <Checkbox checked={selectedTypes.includes(t)} onCheckedChange={() => toggleType(t)} />
                    <span>{cfg.icon}</span>
                    {cfg.label}
                  </label>
                );
              })}
            </div>
          </PopoverContent>
        </Popover>

        {/* Company filter */}
        <Select value={companyFilter} onValueChange={(v) => { setCompanyFilter(v); setPage(1); }}>
          <SelectTrigger className="w-36 h-7 text-xs">
            <SelectValue placeholder="All Companies" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Companies</SelectItem>
            {companyOptions.map(([id, name]) => (
              <SelectItem key={id} value={id}>{name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Status */}
        <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
          <SelectTrigger className="w-28 h-7 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="success">Success</SelectItem>
            <SelectItem value="warning">Warning</SelectItem>
            <SelectItem value="error">Error</SelectItem>
            <SelectItem value="info">Info</SelectItem>
          </SelectContent>
        </Select>

        {/* Search */}
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search log entries..."
            className="h-7 pl-7 text-xs"
          />
        </div>

        {/* Export + Clear */}
        <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={exportCSV}>
          <Download className="w-3 h-3" />
          Export Log
        </Button>
      </div>

      {/* Count + Clear */}
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          Showing <span className="font-semibold text-foreground">{filtered.length}</span> entries
        </span>
        <button onClick={clearFilters} className="text-xs text-primary hover:underline flex items-center gap-1">
          <X className="w-3 h-3" /> Clear Filters
        </button>
      </div>

      {/* Table */}
      <Card className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead
                className="cursor-pointer select-none w-40"
                onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
              >
                Timestamp {sortDir === 'desc' ? '↓' : '↑'}
              </TableHead>
              <TableHead className="w-32">Type</TableHead>
              <TableHead className="w-28">Company</TableHead>
              <TableHead className="w-16">Year</TableHead>
              <TableHead>Action</TableHead>
              <TableHead className="w-24">Status</TableHead>
              <TableHead>Detail</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageEntries.map((entry) => (
              <ActivityRow
                key={entry.id}
                entry={entry}
                expanded={expandedRow === entry.id}
                onToggle={() => setExpandedRow(expandedRow === entry.id ? null : entry.id)}
                onNavigate={navigate}
              />
            ))}
            {pageEntries.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                  No entries match your filters
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}

function ActivityRow({
  entry,
  expanded,
  onToggle,
  onNavigate,
}: {
  entry: LogEntry;
  expanded: boolean;
  onToggle: () => void;
  onNavigate: (path: string) => void;
}) {
  const typeCfg = ACTION_TYPE_CONFIG[entry.type];
  const statusCfg = STATUS_CONFIG[entry.status];

  return (
    <>
      <TableRow
        className={cn(
          'cursor-pointer transition-colors',
          entry.status === 'error' && 'border-l-2 border-l-destructive',
          expanded && 'bg-muted/30'
        )}
        onClick={onToggle}
      >
        <TableCell className="font-mono text-xs tabular-nums whitespace-nowrap">
          {format(new Date(entry.timestamp), 'MMM d, HH:mm:ss')}
        </TableCell>
        <TableCell>
          <Badge variant="outline" className={cn('text-xs gap-1', typeCfg.colorClass)}>
            <span>{typeCfg.icon}</span>
            {typeCfg.label}
          </Badge>
        </TableCell>
        <TableCell>
          {entry.companyName ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (entry.companyId) onNavigate(`/companies/${entry.companyId}`);
              }}
              className="text-sm font-medium text-primary hover:underline"
            >
              {entry.companyName}
            </button>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </TableCell>
        <TableCell className="text-sm tabular-nums">{entry.year ?? '—'}</TableCell>
        <TableCell className="text-sm">{entry.action}</TableCell>
        <TableCell>
          <Badge variant="outline" className={cn('text-xs', statusCfg.colorClass)}>
            {statusCfg.label}
          </Badge>
        </TableCell>
        <TableCell className="text-sm text-muted-foreground max-w-[300px] truncate">
          {entry.detail}
        </TableCell>
      </TableRow>
      {expanded && (
        <TableRow className="bg-muted/20">
          <TableCell colSpan={7} className="py-3">
            <div className="space-y-2 text-sm pl-4">
              <p>{entry.detail}</p>
              {entry.metadata && Object.keys(entry.metadata).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {Object.entries(entry.metadata).map(([k, v]) => (
                    <span key={k} className="inline-flex items-center gap-1 text-xs bg-muted px-2 py-1 rounded">
                      <span className="text-muted-foreground">{k}:</span>
                      <span className="font-mono">{v}</span>
                    </span>
                  ))}
                </div>
              )}
              {entry.companyId && (
                <button
                  onClick={() => onNavigate(`/companies/${entry.companyId}`)}
                  className="text-xs text-primary hover:underline"
                >
                  View in Context →
                </button>
              )}
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
