import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useReviewStore } from '@/stores/useReviewStore';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { Search } from 'lucide-react';

export function ReviewSummaryBar() {
  const items = useReviewStore((s) => s.items);
  const approvedThisSession = useReviewStore((s) => s.approvedThisSession);
  const reprocessedThisSession = useReviewStore((s) => s.reprocessedThisSession);
  const filterCompany = useReviewStore((s) => s.filterCompany);
  const sortBy = useReviewStore((s) => s.sortBy);
  const searchQuery = useReviewStore((s) => s.searchQuery);
  const setFilterCompany = useReviewStore((s) => s.setFilterCompany);
  const setSortBy = useReviewStore((s) => s.setSortBy);
  const setSearchQuery = useReviewStore((s) => s.setSearchQuery);

  const companies = useCompanyStore((s) => s.companies);
  const pendingCount = items.filter((i) => i.status === 'pending').length;

  const companiesWithReviews = [...new Set(items.filter((i) => i.status === 'pending').map((i) => i.company_id))];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Manual Review</h1>
        <p className="text-muted-foreground">
          {pendingCount > 0
            ? `${pendingCount} item${pendingCount !== 1 ? 's' : ''} need your attention`
            : 'No items need review'}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Badge variant="outline" className="bg-warning/10 text-warning border-warning/30 px-3 py-1">
          Pending Review: {pendingCount}
        </Badge>
        <Badge variant="outline" className="bg-success/10 text-success border-success/30 px-3 py-1">
          Approved This Session: {approvedThisSession}
        </Badge>
        <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 px-3 py-1">
          Sent for Reprocessing: {reprocessedThisSession}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Select value={filterCompany} onValueChange={setFilterCompany}>
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="All Companies" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Companies</SelectItem>
            {companiesWithReviews.map((cId) => {
              const c = companies.find((co) => co.id === cId);
              return (
                <SelectItem key={cId} value={cId}>
                  {c?.name || cId}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>

        <Select value={sortBy} onValueChange={(v) => setSortBy(v as any)}>
          <SelectTrigger className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="recent">Most Recent First</SelectItem>
            <SelectItem value="company">By Company</SelectItem>
            <SelectItem value="error_type">By Error Count</SelectItem>
          </SelectContent>
        </Select>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9 w-[200px]"
            placeholder="Search by company..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}
