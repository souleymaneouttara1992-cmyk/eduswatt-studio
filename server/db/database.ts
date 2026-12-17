import { DatabaseSync } from 'node:sqlite';

export type AppLanguage = 'fr' | 'en' | 'ar';
export type AppTheme = 'light' | 'dark';
export type WhisperModelTier = 'tiny' | 'base' | 'small';
export type VideoPreset = 'high' | 'standard' | 'compact' | 'share' | 'custom';

export interface AppSettings {
  language: AppLanguage;
  theme: AppTheme;
  defaultOutputDir: string;
  maxConcurrentTasks: number;
  whisperModel: WhisperModelTier;
  ocrLanguages: string[];
  defaultVideoPreset: VideoPreset;
  defaultImageQuality: number;
  cleanTempOnStartup: boolean;
}

export type HistoryStatus = 'success' | 'error' | 'cancelled';

export interface HistoryRecord {
  id: string;
  sourceName: string;
  operationType: string;
  module: 'image' | 'video' | 'audio' | 'transcription' | 'converter' | 'batch';
  sourceFormat: string;
  targetFormat: string;
  status: HistoryStatus;
  resultSummary: string;
  outputFilename: string;
  outputPath: string;
  outputUrl: string;
  fileSizeBytes: number;
  durationMs: number;
  errorMessage?: string;
  createdAt: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'fr',
  theme: 'light',
  defaultOutputDir: 'data/outputs',
  maxConcurrentTasks: 2,
  whisperModel: 'tiny',
  ocrLanguages: ['fra', 'eng'],
  defaultVideoPreset: 'standard',
  defaultImageQuality: 85,
  cleanTempOnStartup: false,
};

export class StudioDatabase {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    this.db = new DatabaseSync(dbPath);
    this.initialize();
  }

  private initialize(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS history (
        id TEXT PRIMARY KEY,
        source_name TEXT NOT NULL,
        operation_type TEXT NOT NULL,
        module TEXT NOT NULL,
        source_format TEXT NOT NULL,
        target_format TEXT NOT NULL,
        status TEXT NOT NULL,
        result_summary TEXT NOT NULL,
        output_filename TEXT NOT NULL,
        output_path TEXT NOT NULL,
        output_url TEXT NOT NULL,
        file_size_bytes INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_history_created_at ON history(created_at DESC);

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    const existing = this.db.prepare('SELECT value FROM settings WHERE key = ?').get('app_settings') as
      | { value: string }
      | undefined;

    if (!existing) {
      this.db
        .prepare('INSERT INTO settings (key, value) VALUES (?, ?)')
        .run('app_settings', JSON.stringify(DEFAULT_SETTINGS));
    }
  }

  getSettings(): AppSettings {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get('app_settings') as
      | { value: string }
      | undefined;
    if (!row) return { ...DEFAULT_SETTINGS };
    try {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(row.value) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    const current = this.getSettings();
    const merged: AppSettings = {
      ...current,
      ...partial,
      maxConcurrentTasks: Math.min(4, Math.max(1, Number(partial.maxConcurrentTasks ?? current.maxConcurrentTasks) || 2)),
      defaultImageQuality: Math.min(100, Math.max(10, Number(partial.defaultImageQuality ?? current.defaultImageQuality) || 85)),
    };
    this.db
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run('app_settings', JSON.stringify(merged));
    return merged;
  }

  resetSettings(): AppSettings {
    this.db
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run('app_settings', JSON.stringify(DEFAULT_SETTINGS));
    return { ...DEFAULT_SETTINGS };
  }

  addHistory(record: Omit<HistoryRecord, 'createdAt'> & { createdAt?: string }): HistoryRecord {
    const createdAt = record.createdAt || new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO history (
          id, source_name, operation_type, module, source_format, target_format,
          status, result_summary, output_filename, output_path, output_url,
          file_size_bytes, duration_ms, error_message, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.id,
        record.sourceName,
        record.operationType,
        record.module,
        record.sourceFormat,
        record.targetFormat,
        record.status,
        record.resultSummary,
        record.outputFilename,
        record.outputPath,
        record.outputUrl,
        record.fileSizeBytes,
        record.durationMs,
        record.errorMessage ?? null,
        createdAt
      );

    return { ...record, createdAt };
  }

  getHistory(options?: { search?: string; module?: string; limit?: number }): HistoryRecord[] {
    const limit = Math.min(500, Math.max(1, options?.limit ?? 100));
    let query = 'SELECT * FROM history WHERE 1=1';
    const params: (string | number)[] = [];

    if (options?.module && options.module !== 'all') {
      query += ' AND module = ?';
      params.push(options.module);
    }

    if (options?.search && options.search.trim().length > 0) {
      query += ' AND (source_name LIKE ? OR operation_type LIKE ? OR target_format LIKE ? OR result_summary LIKE ?)';
      const term = `%${options.search.trim()}%`;
      params.push(term, term, term, term);
    }

    query += ' ORDER BY created_at DESC LIMIT ?';
    params.push(limit);

    const rows = this.db.prepare(query).all(...params) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      sourceName: String(row.source_name),
      operationType: String(row.operation_type),
      module: String(row.module) as HistoryRecord['module'],
      sourceFormat: String(row.source_format),
      targetFormat: String(row.target_format),
      status: String(row.status) as HistoryStatus,
      resultSummary: String(row.result_summary),
      outputFilename: String(row.output_filename),
      outputPath: String(row.output_path),
      outputUrl: String(row.output_url),
      fileSizeBytes: Number(row.file_size_bytes || 0),
      durationMs: Number(row.duration_ms || 0),
      errorMessage: row.error_message ? String(row.error_message) : undefined,
      createdAt: String(row.created_at),
    }));
  }

  deleteHistory(id: string): boolean {
    const res = this.db.prepare('DELETE FROM history WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  clearHistory(): number {
    const res = this.db.prepare('DELETE FROM history').run();
    return Number(res.changes);
  }

  close(): void {
    this.db.close();
  }
}
