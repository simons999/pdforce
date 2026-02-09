import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Pencil } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export default function ProjectSetupPage() {
  const navigate = useNavigate();
  const { project, setProject, completeStep, advanceToNextStep, setCurrentStep } = useAppStore();
  const { toast } = useToast();

  const [editing, setEditing] = useState(!project);
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');

  const handleCreate = async () => {
    if (!name.trim()) {
      toast({ title: 'Project name is required', variant: 'destructive' });
      return;
    }

    const projectData = {
      name: name.trim(),
      description: description.trim(),
      createdAt: new Date().toISOString(),
    };

    try {
      await api.createProject({ name: projectData.name, description: projectData.description });
    } catch {
      // Backend not available — saving locally
    }

    setProject(projectData);
    completeStep(1);
    setEditing(false);
    toast({ title: 'Project created successfully' });
  };

  const handleContinue = () => {
    advanceToNextStep();
    setCurrentStep(2);
    navigate('/step/2');
  };

  return (
    <div className="max-w-2xl space-y-6">
      {editing ? (
        <Card>
          <CardContent className="pt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="project-name">Project Name</Label>
              <Input
                id="project-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Swedish Tech Startups DuPont Analysis"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-desc">Description</Label>
              <Textarea
                id="project-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief description of your research project"
                rows={3}
              />
            </div>
            <div className="flex justify-end gap-2">
              {project && (
                <Button variant="outline" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              )}
              <Button onClick={handleCreate}>
                {project ? 'Save Changes' : 'Create Project'}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : project ? (
        <Card className="border-success/30 bg-success/5">
          <CardContent className="pt-6">
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-3">
                <div className="flex items-center justify-center w-8 h-8 rounded-full bg-success/10 mt-0.5">
                  <Check className="w-4 h-4 text-success" />
                </div>
                <div>
                  <h3 className="font-semibold text-foreground">{project.name}</h3>
                  {project.description && (
                    <p className="text-sm text-muted-foreground mt-1">{project.description}</p>
                  )}
                  <p className="text-xs text-muted-foreground mt-2">
                    Created {new Date(project.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                <Pencil className="w-3.5 h-3.5 mr-1.5" />
                Edit
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Continue button */}
      {project && !editing && (
        <div className="flex justify-end">
          <Button onClick={handleContinue}>
            Continue to Next Step →
          </Button>
        </div>
      )}
    </div>
  );
}
