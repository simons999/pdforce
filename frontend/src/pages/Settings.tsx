import { useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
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

  const [showToken, setShowToken] = useState(false);
  const [localToken, setLocalToken] = useState(settings.claudeToken);
  const [localRetries, setLocalRetries] = useState(settings.maxRetries);
  const [localThreshold, setLocalThreshold] = useState(settings.confidenceThreshold);
  const [localAutoLearn, setLocalAutoLearn] = useState(settings.autoLearn);
  const [localModel, setLocalModel] = useState(settings.aiModel);
  const [testing, setTesting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'not-configured' | null>(
    settings.claudeToken ? 'connected' : 'not-configured'
  );

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      // Save the token to the backend first so the test can use it
      if (localToken) {
        await api.updateSettings({ oauth_token: localToken });
      }
      const result = await api.testAIConnection();
      if (result.success) {
        setConnectionStatus('connected');
        toast({
          title: 'AI connection successful',
          description: `Connected via ${result.mode} using ${result.model}`,
        });
      } else {
        setConnectionStatus('not-configured');
        toast({
          title: 'AI connection failed',
          description: result.error || 'Could not reach Claude API.',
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
      claudeToken: localToken,
      maxRetries: localRetries,
      confidenceThreshold: localThreshold,
      autoLearn: localAutoLearn,
      aiModel: localModel,
    });

    try {
      await api.updateSettings({
        oauth_token: localToken,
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
      {/* AI Configuration */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">AI Configuration</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="claude-token">Claude OAuth Token</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  id="claude-token"
                  type={showToken ? 'text' : 'password'}
                  value={localToken}
                  onChange={(e) => setLocalToken(e.target.value)}
                  placeholder="Enter your Claude OAuth token"
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowToken(!showToken)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <Button variant="outline" onClick={handleTestConnection} disabled={testing}>
                {testing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Test Connection
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Generate this by running <code className="font-mono bg-muted px-1 py-0.5 rounded text-xs">claude oauth token</code> in your terminal.
            </p>
            {connectionStatus && (
              <div className="flex items-center gap-1.5 text-xs">
                <div
                  className={`w-2 h-2 rounded-full ${
                    connectionStatus === 'connected' ? 'bg-success' : 'bg-warning'
                  }`}
                />
                <span className={connectionStatus === 'connected' ? 'text-success' : 'text-warning'}>
                  {connectionStatus === 'connected' ? 'Connected' : 'Not configured'}
                </span>
              </div>
            )}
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
                <SelectItem value="claude-sonnet-4-5">Claude Sonnet 4.5</SelectItem>
                <SelectItem value="claude-opus-4-5">Claude Opus 4.5</SelectItem>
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
