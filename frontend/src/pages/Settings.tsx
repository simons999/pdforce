import { useState } from 'react';
import { Loader2, Terminal } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function SettingsPage() {
  const { settings, updateSettings } = useAppStore();
  const { toast } = useToast();

  const [localRetries, setLocalRetries] = useState(settings.maxRetries);
  const [localThreshold, setLocalThreshold] = useState(settings.confidenceThreshold);
  const [localAutoLearn, setLocalAutoLearn] = useState(settings.autoLearn);
  const [localModel, setLocalModel] = useState(settings.aiModel);
  const [testing, setTesting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'not-configured' | null>(null);

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      const result = await api.testAIConnection();
      if (result.success) {
        setConnectionStatus('connected');
        toast({
          title: 'AI connected',
          description: `Claude CLI authenticated — using ${result.model}`,
        });
      } else {
        setConnectionStatus('not-configured');
        toast({
          title: 'AI connection failed',
          description: result.error || 'Could not reach Claude CLI.',
          variant: 'destructive',
        });
      }
    } catch {
      setConnectionStatus('not-configured');
      toast({
        title: 'Connection failed',
        description: 'Cannot connect to PDForce backend. Make sure it\'s running.',
        variant: 'destructive',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    updateSettings({
      maxRetries: localRetries,
      confidenceThreshold: localThreshold,
      autoLearn: localAutoLearn,
      aiModel: localModel,
    });

    try {
      await api.updateSettings({
        max_retries: localRetries,
        confidence_threshold: localThreshold,
        auto_learn: localAutoLearn,
        ai_model: localModel,
      });
    } catch {
      // Backend not available — settings saved locally
    }

    toast({ title: 'Settings saved successfully' });
  };

  return (
    <div className="max-w-2xl space-y-6">
      {/* AI Connection */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Claude AI</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              PDForce uses the <code className="font-mono bg-muted px-1 py-0.5 rounded text-xs">claude</code> CLI
              from your local machine to power AI extraction. Make sure you're logged in:
            </p>
            <div className="bg-muted/50 border rounded-md p-3 font-mono text-xs space-y-1">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Terminal className="w-3.5 h-3.5" />
                <span>Terminal</span>
              </div>
              <div>$ npm install -g @anthropic-ai/claude-code</div>
              <div>$ claude <span className="text-muted-foreground"># login with your Max/Pro account</span></div>
            </div>
            <div className="flex items-center gap-3">
              <Button variant="outline" onClick={handleTestConnection} disabled={testing}>
                {testing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Test AI Connection
              </Button>
              {connectionStatus && (
                <div className="flex items-center gap-1.5 text-xs">
                  <div
                    className={`w-2 h-2 rounded-full ${
                      connectionStatus === 'connected' ? 'bg-success' : 'bg-warning'
                    }`}
                  />
                  <span className={connectionStatus === 'connected' ? 'text-success' : 'text-warning'}>
                    {connectionStatus === 'connected' ? 'Connected' : 'Not connected'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Processing Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Processing Settings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="max-retries">Max Retries</Label>
            <Input
              id="max-retries"
              type="number"
              min={1}
              max={10}
              value={localRetries}
              onChange={(e) => setLocalRetries(Math.min(10, Math.max(1, parseInt(e.target.value) || 1)))}
              className="w-32"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="confidence">Confidence Threshold</Label>
            <Input
              id="confidence"
              type="number"
              min={0}
              max={100}
              value={localThreshold}
              onChange={(e) => setLocalThreshold(Math.min(100, Math.max(0, parseInt(e.target.value) || 0)))}
              className="w-32"
            />
            <p className="text-xs text-muted-foreground">
              Fields below this confidence score will be flagged for review.
            </p>
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="auto-learn">Auto-learn</Label>
              <p className="text-xs text-muted-foreground">
                Allow AI to update the knowledge base automatically.
              </p>
            </div>
            <Switch
              id="auto-learn"
              checked={localAutoLearn}
              onCheckedChange={setLocalAutoLearn}
            />
          </div>
        </CardContent>
      </Card>

      {/* AI Model */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">AI Model</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <Label>Model</Label>
            <Select value={localModel} onValueChange={(v) => setLocalModel(v as typeof localModel)}>
              <SelectTrigger className="w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="claude-sonnet-4-5-20250929">Claude Sonnet 4.5</SelectItem>
                <SelectItem value="claude-opus-4-6">Claude Opus 4.6</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSave}>Save Settings</Button>
      </div>
    </div>
  );
}
