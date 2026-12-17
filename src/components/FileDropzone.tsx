import React, { useEffect, useRef, useState } from 'react';
import { Upload, Loader2, AlertCircle } from 'lucide-react';
import { uploadFiles } from '../services/api';
import { Translations } from '../i18n/translations';
import { UploadedFile } from '../types/studio';

interface FileDropzoneProps {
  accept: string;
  multiple?: boolean;
  onFilesImported: (files: UploadedFile[]) => void;
  t: Translations;
  helperText?: string;
  compact?: boolean;
  enableShortcut?: boolean;
}

export function FileDropzone({
  accept,
  multiple = true,
  onFilesImported,
  t,
  helperText,
  compact = false,
  enableShortcut = true,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enableShortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        inputRef.current?.click();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enableShortcut]);

  const handleFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      const uploaded = await uploadFiles(fileList);
      onFilesImported(uploaded);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2">
      <div
        role="button"
        tabIndex={0}
        onClick={() => !uploading && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (!uploading) inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed transition-colors ${
          compact ? 'px-4 py-5' : 'px-6 py-8'
        } ${
          dragging
            ? 'border-[#0E7AFE] bg-blue-50/70 dark:border-blue-400 dark:bg-blue-950/30'
            : 'border-slate-300 bg-slate-50/70 hover:border-[#0E7AFE] hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:border-blue-500 dark:hover:bg-slate-800/70'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400">
            {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
          </div>
          <div className="text-start">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {uploading ? t.common.importing : t.common.dropZoneTitle}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {helperText || t.common.dropZoneSubtitle}
            </p>
          </div>
          <span className="ms-3 hidden rounded-lg bg-[#0E7AFE] px-3.5 py-2 text-xs font-semibold text-white transition-colors group-hover:bg-blue-700 sm:inline-block whitespace-nowrap shrink-0">
            {t.common.browseFiles}
          </span>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
