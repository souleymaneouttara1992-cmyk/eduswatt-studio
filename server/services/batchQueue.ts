import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { type AppPaths, sanitizeFilename } from '../config/paths.ts';
import { StudioDatabase } from '../db/database.ts';
import { processAudio } from './audioEngine.ts';
import { convertTextDocument, pdfToDocument } from './converterEngine.ts';
import { processImage, runLocalOcr } from './imageEngine.ts';
import { exportTranscriptFile, transcribeMediaLocally } from './transcriptionEngine.ts';
import { processVideo } from './videoEngine.ts';

export type BatchOperation =
  | 'image-convert'
  | 'video-convert'
  | 'video-extract-audio'
  | 'audio-convert'
  | 'ocr-extract'
  | 'pdf-to-txt'
  | 'pdf-to-docx'
  | 'doc-convert'
  | 'transcribe';

export type JobStatus = 'pending' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';

export interface BatchJobItem {
  id: string;
  fileId: string;
  sourceName: string;
  sourcePath: string;
  sourceFormat: string;
  operation: BatchOperation;
  params: Record<string, unknown>;
  status: JobStatus;
  progress: number;
  etaSec?: number;
  outputFilename?: string;
  outputPath?: string;
  outputUrl?: string;
  fileSizeBytes?: number;
  durationMs?: number;
  error?: string;
  createdAt: string;
}

export class BatchQueueManager {
  private jobs: BatchJobItem[] = [];
  private controllers = new Map<string, AbortController>();
  private queuePaused = false;
  private paths: AppPaths;
  private db: StudioDatabase;

  constructor(paths: AppPaths, db: StudioDatabase) {
    this.paths = paths;
    this.db = db;
  }

  getState() {
    const total = this.jobs.length;
    const completed = this.jobs.filter((j) => j.status === 'completed').length;
    const failed = this.jobs.filter((j) => j.status === 'failed').length;
    const running = this.jobs.filter((j) => j.status === 'running').length;
    const pending = this.jobs.filter((j) => j.status === 'pending').length;
    const globalProgress =
      total === 0
        ? 0
        : Math.round(this.jobs.reduce((acc, j) => acc + (j.status === 'completed' ? 100 : j.progress), 0) / total);

    return {
      paused: this.queuePaused,
      maxConcurrentTasks: this.db.getSettings().maxConcurrentTasks,
      stats: { total, completed, failed, running, pending, globalProgress },
      jobs: this.jobs.map(({ sourcePath: _sp, outputPath: _op, ...publicJob }) => publicJob),
    };
  }

  enqueueJobs(
    items: Array<{
      fileId: string;
      sourceName: string;
      sourcePath: string;
      operation: BatchOperation;
      params: Record<string, unknown>;
    }>
  ): BatchJobItem[] {
    const created: BatchJobItem[] = items.map((item) => ({
      id: crypto.randomUUID(),
      fileId: item.fileId,
      sourceName: item.sourceName,
      sourcePath: item.sourcePath,
      sourceFormat: path.extname(item.sourceName).replace('.', '').toLowerCase() || 'bin',
      operation: item.operation,
      params: item.params || {},
      status: 'pending',
      progress: 0,
      createdAt: new Date().toISOString(),
    }));

    this.jobs.unshift(...created);
    this.scheduleNext();
    return created;
  }

  pauseQueue(): void {
    this.queuePaused = true;
  }

  resumeQueue(): void {
    this.queuePaused = false;
    this.scheduleNext();
  }

  cancelJob(jobId: string): boolean {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) return false;

    const controller = this.controllers.get(jobId);
    if (controller) {
      controller.abort();
      this.controllers.delete(jobId);
    }

    if (job.status === 'pending' || job.status === 'running' || job.status === 'paused') {
      job.status = 'cancelled';
      job.error = 'Opération annulée.';
      this.scheduleNext();
      return true;
    }
    return false;
  }

  retryJob(jobId: string): boolean {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job || (job.status !== 'failed' && job.status !== 'cancelled')) return false;
    job.status = 'pending';
    job.progress = 0;
    job.error = undefined;
    this.scheduleNext();
    return true;
  }

  clearFinished(): void {
    this.jobs = this.jobs.filter((j) => j.status === 'pending' || j.status === 'running');
  }

  private scheduleNext(): void {
    if (this.queuePaused) return;
    const maxConcurrent = this.db.getSettings().maxConcurrentTasks || 2;
    const runningCount = this.jobs.filter((j) => j.status === 'running').length;
    const availableSlots = Math.max(0, maxConcurrent - runningCount);

    if (availableSlots === 0) return;

    const nextPending = this.jobs.filter((j) => j.status === 'pending').slice(0, availableSlots);
    for (const job of nextPending) {
      void this.executeJob(job);
    }
  }

  private async executeJob(job: BatchJobItem): Promise<void> {
    const controller = new AbortController();
    this.controllers.set(job.id, controller);
    job.status = 'running';
    job.progress = 5;
    const startedAt = Date.now();

    const baseName = sanitizeFilename(path.parse(job.sourceName).name);
    const stamp = Date.now();

    try {
      if (!fs.existsSync(job.sourcePath)) {
        throw new Error('Fichier source introuvable.');
      }

      let outFilename = '';
      let outPath = '';
      let targetFormat = String(job.params.targetFormat || 'png');
      let moduleName: 'image' | 'video' | 'audio' | 'transcription' | 'converter' = 'image';
      let summary = '';

      if (job.operation === 'image-convert') {
        moduleName = 'image';
        targetFormat = String(job.params.targetFormat || 'webp');
        outFilename = `${baseName}_${stamp}.${targetFormat}`;
        outPath = path.join(this.paths.outputsDir, outFilename);
        const info = await processImage(
          job.sourcePath,
          outPath,
          {
            targetFormat: targetFormat as 'png' | 'jpg' | 'webp',
            quality: Number(job.params.quality || 85),
            width: job.params.width ? Number(job.params.width) : undefined,
            height: job.params.height ? Number(job.params.height) : undefined,
          },
          this.paths.tempDir
        );
        summary = `${info.width}×${info.height} px · ${targetFormat.toUpperCase()}`;
      } else if (job.operation === 'video-convert' || job.operation === 'video-extract-audio') {
        moduleName = 'video';
        targetFormat = String(
          job.params.targetFormat || (job.operation === 'video-extract-audio' ? 'mp3' : 'mp4')
        );
        outFilename = `${baseName}_${stamp}.${targetFormat}`;
        outPath = path.join(this.paths.outputsDir, outFilename);
        await processVideo(
          job.sourcePath,
          outPath,
          {
            mode: job.operation === 'video-extract-audio' ? 'extract-audio' : 'convert',
            targetFormat,
            preset: (job.params.preset as 'standard' | 'compact' | 'high' | 'share') || 'standard',
          },
          (pct, eta) => {
            job.progress = pct;
            job.etaSec = eta;
          },
          controller.signal
        );
        summary =
          job.operation === 'video-extract-audio'
            ? `Audio extrait (${targetFormat.toUpperCase()})`
            : `Vidéo convertie (${targetFormat.toUpperCase()})`;
      } else if (job.operation === 'audio-convert') {
        moduleName = 'audio';
        targetFormat = String(job.params.targetFormat || 'mp3');
        outFilename = `${baseName}_${stamp}.${targetFormat}`;
        outPath = path.join(this.paths.outputsDir, outFilename);
        const info = await processAudio(
          job.sourcePath,
          outPath,
          {
            targetFormat: targetFormat as 'mp3' | 'wav' | 'flac' | 'aac' | 'ogg' | 'aiff',
            bitrateKbps: Number(job.params.bitrateKbps || 192),
            normalizeVolume: Boolean(job.params.normalizeVolume),
          },
          (pct, eta) => {
            job.progress = pct;
            job.etaSec = eta;
          },
          controller.signal
        );
        summary = `${info.durationSec}s · ${targetFormat.toUpperCase()}`;
      } else if (job.operation === 'ocr-extract') {
        moduleName = 'image';
        targetFormat = String(job.params.targetFormat || 'txt');
        outFilename = `${baseName}_ocr_${stamp}.${targetFormat}`;
        outPath = path.join(this.paths.outputsDir, outFilename);
        const ocr = await runLocalOcr(job.sourcePath, {
          languages: (job.params.languages as string[]) || ['fra', 'eng'],
          autoOrient: true,
          exportFormat: targetFormat as 'txt' | 'docx',
          outputPath: outPath,
          tempDir: this.paths.tempDir,
        });
        summary = `${ocr.wordCount} mots extraits (${ocr.confidence}% confiance)`;
      } else if (job.operation === 'pdf-to-txt' || job.operation === 'pdf-to-docx') {
        moduleName = 'converter';
        targetFormat = job.operation === 'pdf-to-docx' ? 'docx' : 'txt';
        outFilename = `${baseName}_${stamp}.${targetFormat}`;
        outPath = path.join(this.paths.outputsDir, outFilename);
        const res = await pdfToDocument(job.sourcePath, outPath, {
          targetFormat: targetFormat as 'txt' | 'docx',
          ocrLanguages: ['fra', 'eng'],
          tempDir: this.paths.tempDir,
        });
        summary = `${res.pageCount} page(s) · ${res.usedOcr ? 'OCR local' : 'Texte natif'}`;
      } else if (job.operation === 'doc-convert') {
        moduleName = 'converter';
        targetFormat = String(job.params.targetFormat || 'txt');
        outFilename = `${baseName}_${stamp}.${targetFormat}`;
        outPath = path.join(this.paths.outputsDir, outFilename);
        await convertTextDocument(job.sourcePath, outPath, targetFormat as 'txt' | 'md' | 'html' | 'docx');
        summary = `Document converti en ${targetFormat.toUpperCase()}`;
      } else if (job.operation === 'transcribe') {
        moduleName = 'transcription';
        targetFormat = String(job.params.targetFormat || 'txt');
        outFilename = `${baseName}_transcript_${stamp}.${targetFormat}`;
        outPath = path.join(this.paths.outputsDir, outFilename);
        const res = await transcribeMediaLocally(job.sourcePath, {
          modelTier: (this.db.getSettings().whisperModel as 'tiny' | 'base' | 'small') || 'tiny',
          language: String(job.params.language || 'auto'),
          whisperCacheDir: this.paths.whisperCacheDir,
          onProgress: (pct) => {
            job.progress = pct;
          },
          signal: controller.signal,
        });
        await exportTranscriptFile(
          res.segments,
          res.text,
          targetFormat as 'txt' | 'srt' | 'vtt' | 'docx',
          outPath
        );
        summary = `${res.segments.length} segments transcrits`;
      } else {
        throw new Error(`Opération de lot inconnue : ${job.operation}`);
      }

      if (!fs.existsSync(outPath) || fs.statSync(outPath).size === 0) {
        throw new Error('Le fichier résultant est introuvable ou vide.');
      }

      const fileSizeBytes = fs.statSync(outPath).size;
      const durationMs = Date.now() - startedAt;

      job.status = 'completed';
      job.progress = 100;
      job.outputFilename = outFilename;
      job.outputPath = outPath;
      job.outputUrl = `/api/files/outputs/${encodeURIComponent(outFilename)}`;
      job.fileSizeBytes = fileSizeBytes;
      job.durationMs = durationMs;

      this.db.addHistory({
        id: job.id,
        sourceName: job.sourceName,
        operationType: `Lot : ${job.operation}`,
        module: moduleName,
        sourceFormat: job.sourceFormat,
        targetFormat,
        status: 'success',
        resultSummary: summary,
        outputFilename: outFilename,
        outputPath: outPath,
        outputUrl: job.outputUrl,
        fileSizeBytes,
        durationMs,
      });
    } catch (err) {
      const msg = (err as Error).message || 'Erreur inconnue';
      if (controller.signal.aborted || msg.includes('annulée')) {
        job.status = 'cancelled';
      } else {
        job.status = 'failed';
      }
      job.error = msg;
      job.durationMs = Date.now() - startedAt;

      this.db.addHistory({
        id: job.id,
        sourceName: job.sourceName,
        operationType: `Lot : ${job.operation}`,
        module: 'batch',
        sourceFormat: job.sourceFormat,
        targetFormat: String(job.params.targetFormat || ''),
        status: job.status === 'cancelled' ? 'cancelled' : 'error',
        resultSummary: msg,
        outputFilename: '',
        outputPath: '',
        outputUrl: '',
        fileSizeBytes: 0,
        durationMs: job.durationMs,
        errorMessage: msg,
      });
    } finally {
      this.controllers.delete(job.id);
      this.scheduleNext();
    }
  }
}
