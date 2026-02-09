import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useKnowledgeBaseStore } from '@/stores/useKnowledgeBaseStore';

export function TemplatesTab() {
  const templates = useKnowledgeBaseStore((s) => s.templates);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Templates are identified automatically as PDFs are processed. They help the extraction engine optimize for known layouts.</p>

      {templates.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">No templates identified yet. Templates will be discovered as the pipeline processes PDFs.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {templates.map((tmpl) => (
            <Card key={tmpl.id}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{tmpl.name}</CardTitle>
                <p className="text-xs text-muted-foreground">{tmpl.description}</p>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {tmpl.characteristics.map((c) => (
                    <Badge key={c} variant="outline" className="text-xs">{c}</Badge>
                  ))}
                </div>

                <div>
                  <p className="text-xs text-muted-foreground mb-1">Companies using this template:</p>
                  <div className="flex flex-wrap gap-1">
                    {tmpl.companies.slice(0, 5).map((c) => (
                      <Badge key={c} variant="secondary" className="text-xs">{c}</Badge>
                    ))}
                    {tmpl.companies.length > 5 && (
                      <Badge variant="secondary" className="text-xs">+{tmpl.companies.length - 5} more</Badge>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t text-xs text-muted-foreground">
                  <span>Success rate: <span className="font-semibold text-foreground">{tmpl.success_rate}%</span></span>
                  <span>{tmpl.total_uses} uses</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
