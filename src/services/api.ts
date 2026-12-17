import {
  ActiveTaskPublic,
  AppSettings,
  BatchState,
  HistoryRecord,
  SystemDiagnostic,
  UploadedFile,
} from '../types/studio';

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Erreur serveur (${res.status})`);
  }
  return data as T;
}

export async function uploadFiles(files: FileList | File[]): Promise<UploadedFile[]> {
  const formData = new FormData();
  const list = Array.from(files);
  for (const file of list) {
    formData.append('files', file);
  }
  const res = await fetch('/api/upload', { method: 'POST', body: formData });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || "Échec de l'importation des fichiers.");
  }
  return (data as { files: UploadedFile[] }).files;
}

export const studioApi = {
  getSystemStatus: () => apiJson<SystemDiagnostic>('/api/system/status'),
  cleanupTemp: () =>
    apiJson<{ success: boolean; removedFiles: number; freedBytes: number }>('/api/system/cleanup-temp', {
      method: 'POST',
    }),
  installWhisperModel: (modelTier: 'tiny' | 'base' | 'small') =>
    apiJson<{ installed: boolean; repoId: string }>('/api/system/install-whisper-model', {
      method: 'POST',
      body: JSON.stringify({ modelTier }),
    }),

  getSettings: () => apiJson<AppSettings>('/api/settings'),
  updateSettings: (settings: Partial<AppSettings>) =>
    apiJson<AppSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(settings) }),
  resetSettings: () => apiJson<AppSettings>('/api/settings/reset', { method: 'POST' }),

  getHistory: (params?: { search?: string; module?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.module) qs.set('module', params.module);
    if (params?.limit) qs.set('limit', String(params.limit));
    return apiJson<{ items: HistoryRecord[] }>(`/api/history?${qs.toString()}`);
  },
  deleteHistory: (id: string) => apiJson<{ deleted: boolean }>(`/api/history/${id}`, { method: 'DELETE' }),
  clearHistory: () => apiJson<{ cleared: number }>('/api/history', { method: 'DELETE' }),

  // Image
  inspectImage: (fileId: string) =>
    apiJson<{ info: Record<string, unknown> }>('/api/image/inspect', {
      method: 'POST',
      body: JSON.stringify({ fileId }),
    }),
  processImage: (fileId: string, options: Record<string, unknown>) =>
    apiJson<{
      outputFilename: string;
      outputUrl: string;
      info: Record<string, unknown>;
      originalSizeBytes: number;
      durationMs: number;
    }>('/api/image/process', { method: 'POST', body: JSON.stringify({ fileId, options }) }),
  runOcr: (fileId: string, payload: { languages: string[]; autoOrient: boolean; exportFormat: 'txt' | 'docx' }) =>
    apiJson<{
      text: string;
      confidence: number;
      wordCount: number;
      lineCount: number;
      outputFilename: string;
      outputUrl: string;
    }>('/api/image/ocr', { method: 'POST', body: JSON.stringify({ fileId, ...payload }) }),

  // Video
  probeVideo: (fileId: string) =>
    apiJson<{ info: Record<string, unknown> }>('/api/video/probe', {
      method: 'POST',
      body: JSON.stringify({ fileId }),
    }),
  startVideoProcess: (fileId: string, options: Record<string, unknown>) =>
    apiJson<{ taskId: string }>('/api/video/process', {
      method: 'POST',
      body: JSON.stringify({ fileId, options }),
    }),
  startVideoMerge: (fileIds: string[], targetFormat: string) =>
    apiJson<{ taskId: string }>('/api/video/merge', {
      method: 'POST',
      body: JSON.stringify({ fileIds, targetFormat }),
    }),

  // Audio
  probeAudio: (fileId: string) =>
    apiJson<{ info: Record<string, unknown> }>('/api/audio/probe', {
      method: 'POST',
      body: JSON.stringify({ fileId }),
    }),
  startAudioProcess: (fileId: string, options: Record<string, unknown>) =>
    apiJson<{ taskId: string }>('/api/audio/process', {
      method: 'POST',
      body: JSON.stringify({ fileId, options }),
    }),
  startAudioMerge: (fileIds: string[], options: Record<string, unknown>) =>
    apiJson<{ taskId: string }>('/api/audio/merge', {
      method: 'POST',
      body: JSON.stringify({ fileIds, options }),
    }),
  getTtsVoices: () =>
    apiJson<{
      voices: Array<{
        id: string;
        label: string;
        language: 'fr' | 'en';
        engine: string;
        description: string;
      }>;
    }>('/api/audio/voices'),
  synthesizeTts: (payload: {
    segments: Array<{ text: string; voiceId: string; speed?: number }>;
    outputFormat: 'aiff' | 'wav' | 'mp3' | 'flac' | 'ogg';
    sampleRate?: number;
  }) =>
    apiJson<{
      outputFilename: string;
      outputUrl: string;
      previewUrl: string;
      info: { durationSec: number; sampleRate: number; channels: number; sizeBytes: number; format: string };
      durationMs: number;
    }>('/api/audio/tts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Transcription
  startTranscription: (fileId: string, modelTier: string, language: string) =>
    apiJson<{ taskId: string }>('/api/transcription/start', {
      method: 'POST',
      body: JSON.stringify({ fileId, modelTier, language }),
    }),
  exportTranscription: (payload: {
    sourceName: string;
    segments: Array<{ id: number; startSec: number; endSec: number; text: string }>;
    text: string;
    format: 'txt' | 'srt' | 'vtt' | 'docx';
  }) =>
    apiJson<{ outputFilename: string; outputUrl: string; fileSizeBytes: number }>(
      '/api/transcription/export',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  // Converter
  inspectPdf: (fileId: string) =>
    apiJson<{
      inspection: {
        pageCount: number;
        hasSelectableText: boolean;
        isScannedLikely: boolean;
        extractedPreview: string;
        characterCount: number;
      };
    }>('/api/converter/pdf-inspect', { method: 'POST', body: JSON.stringify({ fileId }) }),
  pdfToImages: (fileId: string, format: 'png' | 'jpg', dpi: number) =>
    apiJson<{ images: Array<{ filename: string; sizeBytes: number; url: string }> }>(
      '/api/converter/pdf-to-images',
      { method: 'POST', body: JSON.stringify({ fileId, format, dpi }) }
    ),
  imagesToPdf: (fileIds: string[], outputName: string) =>
    apiJson<{ outputFilename: string; outputUrl: string; pageCount: number; sizeBytes: number }>(
      '/api/converter/images-to-pdf',
      { method: 'POST', body: JSON.stringify({ fileIds, outputName }) }
    ),
  pdfToDoc: (payload: {
    fileId: string;
    targetFormat: 'txt' | 'docx';
    forceOcr: boolean;
    ocrLanguages: string[];
  }) =>
    apiJson<{
      outputFilename: string;
      outputUrl: string;
      text: string;
      usedOcr: boolean;
      pageCount: number;
      warning?: string;
    }>('/api/converter/pdf-to-doc', { method: 'POST', body: JSON.stringify(payload) }),
  convertTextDoc: (fileId: string, targetFormat: 'txt' | 'md' | 'html' | 'docx') =>
    apiJson<{ outputFilename: string; outputUrl: string; sizeBytes: number; preview: string }>(
      '/api/converter/text-convert',
      { method: 'POST', body: JSON.stringify({ fileId, targetFormat }) }
    ),

  // Tasks & Batch
  getTasks: () => apiJson<{ tasks: ActiveTaskPublic[] }>('/api/tasks'),
  getTask: (taskId: string) => apiJson<ActiveTaskPublic>(`/api/tasks/${taskId}`),
  cancelTask: (taskId: string) => apiJson<{ cancelled: boolean }>(`/api/tasks/${taskId}/cancel`, { method: 'POST' }),

  getBatch: () => apiJson<BatchState>('/api/batch'),
  enqueueBatch: (items: Array<{ fileId: string; operation: string; params: Record<string, unknown> }>) =>
    apiJson<{ enqueued: number; state: BatchState }>('/api/batch/enqueue', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
  pauseBatch: () => apiJson<BatchState>('/api/batch/pause', { method: 'POST' }),
  resumeBatch: () => apiJson<BatchState>('/api/batch/resume', { method: 'POST' }),
  cancelBatchJob: (id: string) => apiJson<BatchState>(`/api/batch/${id}/cancel`, { method: 'POST' }),
  retryBatchJob: (id: string) => apiJson<BatchState>(`/api/batch/${id}/retry`, { method: 'POST' }),
  clearBatch: () => apiJson<BatchState>('/api/batch/clear', { method: 'POST' }),
};
