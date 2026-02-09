import { Card, CardContent } from '@/components/ui/card';
import { BookOpen, GraduationCap, AlertTriangle, LayoutTemplate, Target } from 'lucide-react';
import type { KBStats } from '@/components/kb/types';

interface KBStatsCardsProps {
  stats: {
    terms_learned: number;
    lessons_recorded: number;
    error_patterns: number;
    templates_identified: number;
    processing_accuracy: number;
  };
}

export function KBStatsCards({ stats }: KBStatsCardsProps) {
  const items = [
    { label: 'Terms Learned', value: stats.terms_learned, icon: BookOpen, color: 'text-primary' },
    { label: 'Lessons Recorded', value: stats.lessons_recorded, icon: GraduationCap, color: 'text-primary' },
    { label: 'Error Patterns', value: stats.error_patterns, icon: AlertTriangle, color: 'text-warning' },
    { label: 'Templates Identified', value: stats.templates_identified, icon: LayoutTemplate, color: 'text-primary' },
    { label: 'Processing Accuracy', value: `${stats.processing_accuracy}%`, icon: Target, color: 'text-success' },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
      {items.map((item) => (
        <Card key={item.label}>
          <CardContent className="p-4 flex items-center gap-3">
            <item.icon className={`h-5 w-5 ${item.color} shrink-0`} />
            <div>
              <p className="text-2xl font-bold text-foreground tabular-nums">{item.value}</p>
              <p className="text-xs text-muted-foreground">{item.label}</p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
