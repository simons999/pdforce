import { useParams } from 'react-router-dom';
import { FileText, Building2, Upload, Cpu, ClipboardCheck, Download } from 'lucide-react';
import { PIPELINE_STEPS } from '@/stores/useAppStore';

const stepIcons = [FileText, Building2, Upload, Cpu, ClipboardCheck, Download];

export default function PlaceholderStep() {
  const { stepNumber } = useParams();
  const num = parseInt(stepNumber || '2');
  const step = PIPELINE_STEPS.find((s) => s.number === num);
  const Icon = stepIcons[num - 1] || FileText;

  if (!step) return null;

  return (
    <div className="flex flex-col items-center justify-center h-[60vh] text-center">
      <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-muted mb-6">
        <Icon className="w-8 h-8 text-muted-foreground" />
      </div>
      <h2 className="text-xl font-semibold text-foreground mb-2">
        Step {step.number}: {step.name}
      </h2>
      <p className="text-muted-foreground">Coming soon</p>
    </div>
  );
}
