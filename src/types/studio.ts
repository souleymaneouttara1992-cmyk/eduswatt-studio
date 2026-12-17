export type NavSection =
  | 'home'
  | 'image'
  | 'video'
  | 'audio'
  | 'transcription'
  | 'converter'
  | 'batch'
  | 'history'
  | 'settings'
  | 'about';

export type AppLanguage = 'fr' | 'en' | 'ar';
export type AppTheme = 'light' | 'dark';

export interface UploadedFile {
  fileId: string;
  originalName: string;
  ext: string;
  sizeBytes: number;
  url: string;
}

export interface AppSettings {
  language: AppLanguage;
  theme: AppTheme;
  defaultOutputDir: string;
  maxConcurrentTasks: number;
  whisperModel: 'tiny' | 'base' | 'small';
  ocrLanguages: string[];
  defaultVideoPreset: 'high' | 'standard' | 'compact' | 'share' | 'custom';
  defaultImageQuality: number;
  cleanTempOnStartup: boolean;
}

export interface HistoryRecord {
  id: string;
  sourceName: string;
  operationType: string;
  module: 'image' | 'video' | 'audio' | 'transcription' | 'converter' | 'batch';
  sourceFormat: string;
  targetFormat: string;
  status: 'success' | 'error' | 'cancelled';
  resultSummary: string;
  outputFilename: string;
  outputPath: string;
  outputUrl: string;
  fileSizeBytes: number;
  durationMs: number;
  errorMessage?: string;
  createdAt: string;
}

export interface EngineStatus {
  id: string;
  name: string;
  ready: boolean;
  version: string;
  details: string;
}

export interface WhisperModelStatus {
  id: 'tiny' | 'base' | 'small';
  repoId: string;
  label: string;
  ramRecommendation: string;
  sizeLabel: string;
  installed: boolean;
  localPath: string;
}

export interface SystemDiagnostic {
  offlineReady: boolean;
  engines: EngineStatus[];
  ocrLanguages: Array<{ code: string; name: string; installed: boolean }>;
  whisperModels: WhisperModelStatus[];
  resources: {
    platform: string;
    arch: string;
    cpuCount: number;
    totalMemoryMb: number;
    freeMemoryMb: number;
    lowMemoryWarning: boolean;
    tempSizeBytes: number;
    outputsSizeBytes: number;
    uploadsSizeBytes: number;
    freeDiskMb: number;
  };
}

export interface ActiveTaskPublic {
  id: string;
  module: 'video' | 'audio' | 'transcription' | 'converter';
  title: string;
  sourceName: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  etaSec?: number;
  message: string;
  result?: Record<string, unknown>;
  error?: string;
  startedAt: number;
}

export interface BatchJobPublic {
  id: string;
  fileId: string;
  sourceName: string;
  sourceFormat: string;
  operation: string;
  params: Record<string, unknown>;
  status: 'pending' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  etaSec?: number;
  outputFilename?: string;
  outputUrl?: string;
  fileSizeBytes?: number;
  durationMs?: number;
  error?: string;
  createdAt: string;
}

export interface BatchState {
  paused: boolean;
  maxConcurrentTasks: number;
  stats: {
    total: number;
    completed: number;
    failed: number;
    running: number;
    pending: number;
    globalProgress: number;
  };
  jobs: BatchJobPublic[];
}
