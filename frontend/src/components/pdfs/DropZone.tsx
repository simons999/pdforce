import { useCallback, useState, type DragEvent, type ChangeEvent } from 'react';
import { Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from '@/hooks/use-toast';

interface DropZoneProps {
  onFiles: (files: File[]) => void;
  multiple?: boolean;
  maxFiles?: number;
  label?: string;
}

export function DropZone({ onFiles, multiple = true, maxFiles, label }: DropZoneProps) {
  const [dragging, setDragging] = useState(false);

  const validateAndEmit = useCallback(
    (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      const pdfs = files.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
      const rejected = files.length - pdfs.length;
      if (rejected > 0) {
        toast({ title: 'Only PDF files are accepted', description: `${rejected} non-PDF file(s) were ignored.`, variant: 'destructive' });
      }
      if (pdfs.length === 0) return;
      if (maxFiles && pdfs.length > maxFiles) {
        toast({ title: `Maximum ${maxFiles} files`, description: `Only the first ${maxFiles} files will be used.`, variant: 'destructive' });
        onFiles(pdfs.slice(0, maxFiles));
      } else {
        onFiles(pdfs);
      }
    },
    [onFiles, maxFiles]
  );

  const handleDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      if (e.dataTransfer.files.length) validateAndEmit(e.dataTransfer.files);
    },
    [validateAndEmit]
  );

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      if (e.target.files?.length) {
        validateAndEmit(e.target.files);
        e.target.value = '';
      }
    },
    [validateAndEmit]
  );

  return (
    <label
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={cn(
        'flex flex-col items-center justify-center gap-3 p-10 rounded-xl border-2 border-dashed cursor-pointer transition-colors',
        dragging
          ? 'border-primary bg-primary/5'
          : 'border-border hover:border-muted-foreground/40 bg-muted/30'
      )}
    >
      <div className={cn('p-3 rounded-full', dragging ? 'bg-primary/10' : 'bg-muted')}>
        <Upload className={cn('w-6 h-6', dragging ? 'text-primary' : 'text-muted-foreground')} />
      </div>
      <div className="text-center">
        <p className="text-sm font-medium text-foreground">
          {label || 'Drag & drop PDF files here, or click to browse'}
        </p>
        <p className="text-xs text-muted-foreground mt-1">PDF files only</p>
      </div>
      <input
        type="file"
        accept=".pdf,application/pdf"
        multiple={multiple}
        onChange={handleChange}
        className="hidden"
      />
    </label>
  );
}
