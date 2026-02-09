import { useEffect, useMemo } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Download, RotateCcw } from 'lucide-react';
import { KBStatsCards } from '@/components/kb/KBStatsCards';
import { TermMappingsTab } from '@/components/kb/TermMappingsTab';
import { LessonsTab } from '@/components/kb/LessonsTab';
import { ErrorPatternsTab } from '@/components/kb/ErrorPatternsTab';
import { TemplatesTab } from '@/components/kb/TemplatesTab';
import { useKnowledgeBaseStore } from '@/stores/useKnowledgeBaseStore';
import { toast } from 'sonner';

export default function KnowledgeBasePage() {
  const initialize = useKnowledgeBaseStore((s) => s.initialize);
  const resetToDefaults = useKnowledgeBaseStore((s) => s.resetToDefaults);
  const terms = useKnowledgeBaseStore((s) => s.terms);
  const lessons = useKnowledgeBaseStore((s) => s.lessons);
  const errorPatterns = useKnowledgeBaseStore((s) => s.errorPatterns);
  const templates = useKnowledgeBaseStore((s) => s.templates);

  useEffect(() => { initialize(); }, [initialize]);

  const stats = useMemo(() => ({
    terms_learned: terms.filter((t) => t.source !== 'default').length,
    lessons_recorded: lessons.length,
    error_patterns: errorPatterns.length,
    templates_identified: templates.length,
    processing_accuracy: 87,
  }), [terms, lessons, errorPatterns, templates]);

  const handleExport = () => {
    const data = { terms, lessons, errorPatterns, templates, exported_at: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pdforce-knowledge-base-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Knowledge base exported');
  };

  const handleReset = () => {
    resetToDefaults();
    toast.success('Knowledge base reset to defaults');
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Knowledge Base</h1>
          <p className="text-muted-foreground">Inspect and tune the AI&apos;s learned knowledge.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Export
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="sm" className="text-destructive border-destructive/30 hover:bg-destructive/10">
                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                Reset to Defaults
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Reset Knowledge Base?</AlertDialogTitle>
                <AlertDialogDescription>
                  This will clear all learned terms, lessons, and templates. Default entries will be kept. Are you sure?
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleReset} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Reset</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      <KBStatsCards stats={stats} />

      <Tabs defaultValue="terms">
        <TabsList>
          <TabsTrigger value="terms">Term Mappings</TabsTrigger>
          <TabsTrigger value="lessons">Lessons Learned</TabsTrigger>
          <TabsTrigger value="errors">Error Patterns</TabsTrigger>
          <TabsTrigger value="templates">Templates</TabsTrigger>
        </TabsList>

        <TabsContent value="terms" className="mt-4">
          <TermMappingsTab />
        </TabsContent>
        <TabsContent value="lessons" className="mt-4">
          <LessonsTab />
        </TabsContent>
        <TabsContent value="errors" className="mt-4">
          <ErrorPatternsTab />
        </TabsContent>
        <TabsContent value="templates" className="mt-4">
          <TemplatesTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
