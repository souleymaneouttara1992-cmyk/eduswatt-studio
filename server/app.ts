import crypto from 'crypto';
import express, { type Express, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import {
  type AppPaths,
  assertSafeChildPath,
  clearDirectoryContents,
  resolveAppPaths,
  sanitizeFilename,
} from './config/paths.ts';
import { type AppSettings, StudioDatabase } from './db/database.ts';
import { probeAudio, processAudio, mergeAudioFiles } from './services/audioEngine.ts';
import { type BatchOperation, BatchQueueManager } from './services/batchQueue.ts';
import {
  convertTextDocument,
  imagesToPdf,
  inspectPdf,
  pdfToDocument,
  pdfToImages,
} from './services/converterEngine.ts';
import { inspectImage, processImage, runLocalOcr } from './services/imageEngine.ts';
import { getSystemDiagnostic } from './services/systemDiagnostic.ts';
import {
  exportTranscriptFile,
  installLocalWhisperModel,
  transcribeMediaLocally,
} from './services/transcriptionEngine.ts';
import { synthesizeMultiVoiceAudio, TTS_VOICES, type TtsSegmentInput } from './services/ttsEngine.ts';
import { mergeVideos, probeVideo, processVideo } from './services/videoEngine.ts';

export interface ActiveTask {
  id: string;
  module: 'video' | 'audio' | 'transcription' | 'converter';
  title: string;
  sourceName: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  etaSec?: number;
  message: string;
  result?: unknown;
  error?: string;
  startedAt: number;
  controller: AbortController;
}

export interface StudioServerContext {
  app: Express;
  paths: AppPaths;
  db: StudioDatabase;
  batchQueue: BatchQueueManager;
  close: () => void;
}

export function createStudioServer(customDataDir?: string): StudioServerContext {
  const paths = resolveAppPaths(customDataDir);
  const db = new StudioDatabase(paths.dbPath);

  if (db.getSettings().cleanTempOnStartup) {
    clearDirectoryContents(paths.tempDir);
  }

  const batchQueue = new BatchQueueManager(paths, db);
  const activeTasks = new Map<string, ActiveTask>();
  // Map fileId -> { storedFilename, originalName, filePath, sizeBytes, ext }
  const uploadedFilesIndex = new Map<
    string,
    { fileId: string; originalName: string; storedName: string; filePath: string; sizeBytes: number; ext: string }
  >();

  // Re-index existing uploads on disk so page reloads preserve uploaded references cleanly
  if (fs.existsSync(paths.uploadsDir)) {
    for (const file of fs.readdirSync(paths.uploadsDir)) {
      const match = file.match(/^([a-f0-9-]+)__(.+)$/);
      if (match) {
        const fileId = match[1];
        const originalName = match[2];
        const filePath = path.join(paths.uploadsDir, file);
        try {
          const stat = fs.statSync(filePath);
          if (stat.isFile()) {
            uploadedFilesIndex.set(fileId, {
              fileId,
              originalName,
              storedName: file,
              filePath,
              sizeBytes: stat.size,
              ext: path.extname(originalName).replace('.', '').toLowerCase(),
            });
          }
        } catch {
          // Ignore unreadable file
        }
      }
    }
  }

  const resolveUploadedFile = (fileId: string) => {
    const entry = uploadedFilesIndex.get(fileId);
    if (!entry || !fs.existsSync(entry.filePath)) {
      throw new Error('Fichier introuvable. Veuillez réimporter le fichier.');
    }
    assertSafeChildPath(entry.filePath, [paths.uploadsDir, paths.outputsDir]);
    return entry;
  };

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, paths.uploadsDir),
    filename: (_req, file, cb) => {
      const fileId = crypto.randomUUID();
      const safeName = sanitizeFilename(file.originalname);
      cb(null, `${fileId}__${safeName}`);
    },
  });

  const upload = multer({
    storage,
    limits: {
      fileSize: 2 * 1024 * 1024 * 1024, // 2 Go max local upload
      files: 50,
    },
  });

  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Health & Diagnostic
  // Lightweight readiness endpoint used by Electron and CI smoke tests.
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'eduswatt-studio', timestamp: new Date().toISOString() });
  });

  app.get('/api/system/status', (_req: Request, res: Response) => {
    try {
      res.json(getSystemDiagnostic(paths));
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/system/cleanup-temp', (_req: Request, res: Response) => {
    try {
      const tempRes = clearDirectoryContents(paths.tempDir);
      res.json({
        success: true,
        removedFiles: tempRes.removedFiles,
        freedBytes: tempRes.freedBytes,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/system/install-whisper-model', async (req: Request, res: Response) => {
    try {
      const tier = req.body?.modelTier as 'tiny' | 'base' | 'small';
      if (!['tiny', 'base', 'small'].includes(tier)) {
        res.status(400).json({ error: 'Modèle Whisper invalide.' });
        return;
      }
      const result = await installLocalWhisperModel(tier, paths.whisperCacheDir);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: `Impossible d'installer le modèle : ${(err as Error).message}. En mode hors connexion, placez les fichiers ONNX dans le dossier models/whisper.`,
      });
    }
  });

  // Settings
  app.get('/api/settings', (_req: Request, res: Response) => {
    res.json(db.getSettings());
  });

  app.put('/api/settings', (req: Request, res: Response) => {
    try {
      const updated = db.updateSettings(req.body as Partial<AppSettings>);
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/settings/reset', (_req: Request, res: Response) => {
    res.json(db.resetSettings());
  });

  // History
  app.get('/api/history', (req: Request, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const module = typeof req.query.module === 'string' ? req.query.module : undefined;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 100;
    res.json({ items: db.getHistory({ search, module, limit }) });
  });

  app.delete('/api/history/:id', (req: Request, res: Response) => {
    const ok = db.deleteHistory(req.params.id);
    res.json({ deleted: ok });
  });

  app.delete('/api/history', (_req: Request, res: Response) => {
    const count = db.clearHistory();
    res.json({ cleared: count });
  });

  // Upload
  app.post('/api/upload', upload.array('files', 50), (req: Request, res: Response) => {
    const uploaded = (req.files as Express.Multer.File[]) || [];
    if (uploaded.length === 0) {
      res.status(400).json({ error: 'Aucun fichier reçu.' });
      return;
    }

    const result = uploaded.map((f) => {
      const match = f.filename.match(/^([a-f0-9-]+)__(.+)$/);
      const fileId = match ? match[1] : crypto.randomUUID();
      const originalName = sanitizeFilename(f.originalname);
      const entry = {
        fileId,
        originalName,
        storedName: f.filename,
        filePath: f.path,
        sizeBytes: f.size,
        ext: path.extname(originalName).replace('.', '').toLowerCase(),
      };
      uploadedFilesIndex.set(fileId, entry);
      return {
        fileId: entry.fileId,
        originalName: entry.originalName,
        ext: entry.ext,
        sizeBytes: entry.sizeBytes,
        url: `/api/files/uploads/${encodeURIComponent(entry.storedName)}`,
      };
    });

    res.json({ files: result });
  });

  // Serve local uploaded or output files securely
  app.get('/api/files/:bucket/:filename', (req: Request, res: Response) => {
    try {
      const bucket = req.params.bucket;
      const baseDir =
        bucket === 'uploads' ? paths.uploadsDir : bucket === 'outputs' ? paths.outputsDir : null;
      if (!baseDir) {
        res.status(404).json({ error: 'Dossier invalide.' });
        return;
      }
      const target = assertSafeChildPath(path.join(baseDir, path.basename(req.params.filename)), [baseDir]);
      if (!fs.existsSync(target)) {
        res.status(404).json({ error: 'Fichier introuvable.' });
        return;
      }
      if (req.query.download === '1') {
        res.download(target, path.basename(target));
      } else {
        res.sendFile(target);
      }
    } catch (err) {
      res.status(403).json({ error: (err as Error).message });
    }
  });

  // ================= IMAGE STUDIO =================
  app.post('/api/image/inspect', async (req: Request, res: Response) => {
    try {
      const file = resolveUploadedFile(String(req.body?.fileId || ''));
      const info = await inspectImage(file.filePath);
      res.json({ info });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/image/process', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    try {
      const file = resolveUploadedFile(String(req.body?.fileId || ''));
      const options = req.body?.options || {};
      const fmt = String(options.targetFormat || 'webp').toLowerCase();
      const baseName = sanitizeFilename(path.parse(file.originalName).name);
      const outFilename = `${baseName}_eduswatt_${Date.now()}.${fmt}`;
      const outPath = path.join(paths.outputsDir, outFilename);

      const outInfo = await processImage(file.filePath, outPath, options, paths.tempDir);
      const durationMs = Date.now() - startedAt;
      const outputUrl = `/api/files/outputs/${encodeURIComponent(outFilename)}`;

      db.addHistory({
        id: crypto.randomUUID(),
        sourceName: file.originalName,
        operationType: 'Traitement & conversion image',
        module: 'image',
        sourceFormat: file.ext || 'img',
        targetFormat: fmt,
        status: 'success',
        resultSummary: `${outInfo.width}×${outInfo.height} px · ${Math.round(outInfo.sizeBytes / 1024)} Ko`,
        outputFilename: outFilename,
        outputPath: outPath,
        outputUrl,
        fileSizeBytes: outInfo.sizeBytes,
        durationMs,
      });

      res.json({
        outputFilename: outFilename,
        outputUrl,
        info: outInfo,
        originalSizeBytes: file.sizeBytes,
        durationMs,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/image/ocr', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    try {
      const file = resolveUploadedFile(String(req.body?.fileId || ''));
      const languages = Array.isArray(req.body?.languages) ? req.body.languages : ['fra', 'eng'];
      const exportFormat = req.body?.exportFormat === 'docx' ? 'docx' : 'txt';
      const autoOrient = req.body?.autoOrient !== false;

      const baseName = sanitizeFilename(path.parse(file.originalName).name);
      const outFilename = `${baseName}_ocr_${Date.now()}.${exportFormat}`;
      const outPath = path.join(paths.outputsDir, outFilename);

      const ocr = await runLocalOcr(file.filePath, {
        languages,
        autoOrient,
        exportFormat,
        outputPath: outPath,
        tempDir: paths.tempDir,
      });

      const durationMs = Date.now() - startedAt;
      const outputUrl = `/api/files/outputs/${encodeURIComponent(outFilename)}`;
      const fileSizeBytes = fs.existsSync(outPath) ? fs.statSync(outPath).size : 0;

      db.addHistory({
        id: crypto.randomUUID(),
        sourceName: file.originalName,
        operationType: `OCR local (${languages.join('+')})`,
        module: 'image',
        sourceFormat: file.ext || 'img',
        targetFormat: exportFormat,
        status: 'success',
        resultSummary: `${ocr.wordCount} mots · confiance ${ocr.confidence}%`,
        outputFilename: outFilename,
        outputPath: outPath,
        outputUrl,
        fileSizeBytes,
        durationMs,
      });

      res.json({
        ...ocr,
        outputFilename: outFilename,
        outputUrl,
        fileSizeBytes,
        durationMs,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ================= VIDEO STUDIO =================
  app.post('/api/video/probe', async (req: Request, res: Response) => {
    try {
      const file = resolveUploadedFile(String(req.body?.fileId || ''));
      const info = await probeVideo(file.filePath);
      res.json({ info });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/video/process', (req: Request, res: Response) => {
    try {
      const file = resolveUploadedFile(String(req.body?.fileId || ''));
      const options = req.body?.options || {};
      const mode = (options.mode || 'convert') as 'convert' | 'extract-audio' | 'capture-frame';
      const targetFormat = String(
        options.targetFormat || (mode === 'extract-audio' ? 'mp3' : mode === 'capture-frame' ? 'png' : 'mp4')
      ).toLowerCase();

      const baseName = sanitizeFilename(path.parse(file.originalName).name);
      const outFilename = `${baseName}_${mode}_${Date.now()}.${targetFormat}`;
      const outPath = path.join(paths.outputsDir, outFilename);
      const taskId = crypto.randomUUID();
      const controller = new AbortController();

      const task: ActiveTask = {
        id: taskId,
        module: 'video',
        title:
          mode === 'extract-audio'
            ? `Extraction audio (${targetFormat.toUpperCase()})`
            : mode === 'capture-frame'
            ? 'Capture d’image vidéo'
            : `Conversion vidéo (${targetFormat.toUpperCase()})`,
        sourceName: file.originalName,
        status: 'running',
        progress: 2,
        message: 'Initialisation FFmpeg...',
        startedAt: Date.now(),
        controller,
      };
      activeTasks.set(taskId, task);

      void (async () => {
        try {
          const result = await processVideo(
            file.filePath,
            outPath,
            { ...options, mode, targetFormat },
            (pct, eta) => {
              task.progress = pct;
              task.etaSec = eta;
              task.message = `Traitement vidéo en cours (${pct}%)...`;
            },
            controller.signal
          );
          const outputUrl = `/api/files/outputs/${encodeURIComponent(outFilename)}`;
          const durationMs = Date.now() - task.startedAt;
          task.status = 'completed';
          task.progress = 100;
          task.etaSec = 0;
          task.message = 'Traitement vidéo terminé.';
          task.result = {
            outputFilename: outFilename,
            outputUrl,
            sizeBytes: result.sizeBytes,
            info: result.info,
            durationMs,
          };

          db.addHistory({
            id: taskId,
            sourceName: file.originalName,
            operationType: task.title,
            module: 'video',
            sourceFormat: file.ext || 'video',
            targetFormat,
            status: 'success',
            resultSummary: `${Math.round(result.sizeBytes / 1024)} Ko`,
            outputFilename: outFilename,
            outputPath: outPath,
            outputUrl,
            fileSizeBytes: result.sizeBytes,
            durationMs,
          });
        } catch (err) {
          const msg = (err as Error).message;
          task.status = controller.signal.aborted ? 'cancelled' : 'failed';
          task.error = msg;
          task.message = msg;
        }
      })();

      res.json({ taskId });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/video/merge', (req: Request, res: Response) => {
    try {
      const fileIds = (req.body?.fileIds || []) as string[];
      if (!Array.isArray(fileIds) || fileIds.length < 2) {
        res.status(400).json({ error: 'Sélectionnez au moins 2 vidéos à fusionner.' });
        return;
      }
      const files = fileIds.map((id) => resolveUploadedFile(id));
      const targetFormat = String(req.body?.targetFormat || 'mp4').toLowerCase();
      const outFilename = `fusion_video_${Date.now()}.${targetFormat}`;
      const outPath = path.join(paths.outputsDir, outFilename);
      const taskId = crypto.randomUUID();
      const controller = new AbortController();

      const task: ActiveTask = {
        id: taskId,
        module: 'video',
        title: `Fusion de ${files.length} vidéos`,
        sourceName: files.map((f) => f.originalName).join(' + '),
        status: 'running',
        progress: 3,
        message: 'Préparation de la fusion vidéo...',
        startedAt: Date.now(),
        controller,
      };
      activeTasks.set(taskId, task);

      void (async () => {
        try {
          const info = await mergeVideos(
            files.map((f) => f.filePath),
            outPath,
            targetFormat,
            (pct, eta) => {
              task.progress = pct;
              task.etaSec = eta;
              task.message = `Fusion en cours (${pct}%)...`;
            },
            controller.signal
          );
          const outputUrl = `/api/files/outputs/${encodeURIComponent(outFilename)}`;
          const durationMs = Date.now() - task.startedAt;
          task.status = 'completed';
          task.progress = 100;
          task.etaSec = 0;
          task.message = 'Fusion vidéo terminée.';
          task.result = {
            outputFilename: outFilename,
            outputUrl,
            sizeBytes: info.sizeBytes,
            info,
            durationMs,
          };

          db.addHistory({
            id: taskId,
            sourceName: `${files.length} vidéos`,
            operationType: 'Fusion vidéo',
            module: 'video',
            sourceFormat: 'multi',
            targetFormat,
            status: 'success',
            resultSummary: `${info.durationSec}s · ${Math.round(info.sizeBytes / 1024)} Ko`,
            outputFilename: outFilename,
            outputPath: outPath,
            outputUrl,
            fileSizeBytes: info.sizeBytes,
            durationMs,
          });
        } catch (err) {
          const msg = (err as Error).message;
          task.status = controller.signal.aborted ? 'cancelled' : 'failed';
          task.error = msg;
          task.message = msg;
        }
      })();

      res.json({ taskId });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ================= AUDIO STUDIO =================
  app.post('/api/audio/probe', async (req: Request, res: Response) => {
    try {
      const file = resolveUploadedFile(String(req.body?.fileId || ''));
      const info = await probeAudio(file.filePath);
      res.json({ info });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/audio/process', (req: Request, res: Response) => {
    try {
      const file = resolveUploadedFile(String(req.body?.fileId || ''));
      const options = req.body?.options || {};
      const targetFormat = String(options.targetFormat || 'mp3').toLowerCase();
      const baseName = sanitizeFilename(path.parse(file.originalName).name);
      const outFilename = `${baseName}_audio_${Date.now()}.${targetFormat}`;
      const outPath = path.join(paths.outputsDir, outFilename);
      const taskId = crypto.randomUUID();
      const controller = new AbortController();

      const task: ActiveTask = {
        id: taskId,
        module: 'audio',
        title: `Traitement audio (${targetFormat.toUpperCase()})`,
        sourceName: file.originalName,
        status: 'running',
        progress: 5,
        message: 'Traitement audio en cours...',
        startedAt: Date.now(),
        controller,
      };
      activeTasks.set(taskId, task);

      void (async () => {
        try {
          const info = await processAudio(
            file.filePath,
            outPath,
            { ...options, targetFormat },
            (pct, eta) => {
              task.progress = pct;
              task.etaSec = eta;
              task.message = `Conversion audio (${pct}%)...`;
            },
            controller.signal
          );
          const outputUrl = `/api/files/outputs/${encodeURIComponent(outFilename)}`;
          const durationMs = Date.now() - task.startedAt;
          task.status = 'completed';
          task.progress = 100;
          task.etaSec = 0;
          task.message = 'Traitement audio terminé.';
          task.result = {
            outputFilename: outFilename,
            outputUrl,
            info,
            durationMs,
          };

          db.addHistory({
            id: taskId,
            sourceName: file.originalName,
            operationType: 'Traitement audio',
            module: 'audio',
            sourceFormat: file.ext || 'audio',
            targetFormat,
            status: 'success',
            resultSummary: `${info.durationSec}s · ${info.sampleRate} Hz`,
            outputFilename: outFilename,
            outputPath: outPath,
            outputUrl,
            fileSizeBytes: info.sizeBytes,
            durationMs,
          });
        } catch (err) {
          const msg = (err as Error).message;
          task.status = controller.signal.aborted ? 'cancelled' : 'failed';
          task.error = msg;
          task.message = msg;
        }
      })();

      res.json({ taskId });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/audio/merge', (req: Request, res: Response) => {
    try {
      const fileIds = (req.body?.fileIds || []) as string[];
      if (!Array.isArray(fileIds) || fileIds.length < 2) {
        res.status(400).json({ error: 'Sélectionnez au moins 2 fichiers audio à fusionner.' });
        return;
      }
      const files = fileIds.map((id) => resolveUploadedFile(id));
      const options = req.body?.options || {};
      const targetFormat = String(options.targetFormat || 'mp3').toLowerCase();
      const outFilename = `fusion_audio_${Date.now()}.${targetFormat}`;
      const outPath = path.join(paths.outputsDir, outFilename);
      const taskId = crypto.randomUUID();
      const controller = new AbortController();

      const task: ActiveTask = {
        id: taskId,
        module: 'audio',
        title: `Fusion de ${files.length} pistes audio`,
        sourceName: files.map((f) => f.originalName).join(' + '),
        status: 'running',
        progress: 5,
        message: 'Fusion audio en cours...',
        startedAt: Date.now(),
        controller,
      };
      activeTasks.set(taskId, task);

      void (async () => {
        try {
          const info = await mergeAudioFiles(
            files.map((f) => f.filePath),
            outPath,
            { ...options, targetFormat },
            (pct, eta) => {
              task.progress = pct;
              task.etaSec = eta;
            },
            controller.signal
          );
          const outputUrl = `/api/files/outputs/${encodeURIComponent(outFilename)}`;
          const durationMs = Date.now() - task.startedAt;
          task.status = 'completed';
          task.progress = 100;
          task.etaSec = 0;
          task.message = 'Fusion audio terminée.';
          task.result = {
            outputFilename: outFilename,
            outputUrl,
            info,
            durationMs,
          };

          db.addHistory({
            id: taskId,
            sourceName: `${files.length} fichiers audio`,
            operationType: 'Fusion audio',
            module: 'audio',
            sourceFormat: 'multi',
            targetFormat,
            status: 'success',
            resultSummary: `${info.durationSec}s · ${Math.round(info.sizeBytes / 1024)} Ko`,
            outputFilename: outFilename,
            outputPath: outPath,
            outputUrl,
            fileSizeBytes: info.sizeBytes,
            durationMs,
          });
        } catch (err) {
          const msg = (err as Error).message;
          task.status = controller.signal.aborted ? 'cancelled' : 'failed';
          task.error = msg;
          task.message = msg;
        }
      })();

      res.json({ taskId });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ================= TEXT-TO-SPEECH / MULTI-VOICE AIFF =================
  app.get('/api/audio/voices', (_req: Request, res: Response) => {
    res.json({ voices: TTS_VOICES });
  });

  app.post('/api/audio/tts', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    try {
      const rawSegments = req.body?.segments as TtsSegmentInput[] | undefined;
      const singleText = typeof req.body?.text === 'string' ? req.body.text : '';
      const singleVoiceId = req.body?.voiceId || 'fr-naturelle';
      const singleSpeed = Number(req.body?.speed || 1.0);

      const segments: TtsSegmentInput[] =
        Array.isArray(rawSegments) && rawSegments.length > 0
          ? rawSegments
          : [{ text: singleText, voiceId: singleVoiceId, speed: singleSpeed }];

      const outputFormat = String(req.body?.outputFormat || 'aiff').toLowerCase() as
        | 'aiff'
        | 'wav'
        | 'mp3'
        | 'flac'
        | 'ogg';
      if (!['aiff', 'wav', 'mp3', 'flac', 'ogg'].includes(outputFormat)) {
        res.status(400).json({ error: `Format vocal non pris en charge : ${outputFormat}` });
        return;
      }

      const sampleRate = Number(req.body?.sampleRate || 44100);
      const stamp = Date.now();
      const outFilename = `voix_eduswatt_${stamp}.${outputFormat}`;
      const outPath = path.join(paths.outputsDir, outFilename);
      const previewFilename = `voix_preview_${stamp}.wav`;
      const previewPath = path.join(paths.outputsDir, previewFilename);

      const result = await synthesizeMultiVoiceAudio(segments, {
        outputFormat,
        outputPath: outPath,
        previewWavPath: previewPath,
        sampleRate,
        tempDir: paths.tempDir,
        ttsCacheDir: paths.ttsCacheDir,
      });

      const durationMs = Date.now() - startedAt;
      const outputUrl = `/api/files/outputs/${encodeURIComponent(outFilename)}`;
      const previewUrl = `/api/files/outputs/${encodeURIComponent(previewFilename)}`;
      const firstLine = segments[0]?.text?.trim().slice(0, 42) || 'Synthèse vocale';

      db.addHistory({
        id: crypto.randomUUID(),
        sourceName: `"${firstLine}${firstLine.length >= 42 ? '…' : ''}"`,
        operationType: `Synthèse vocale (${segments.length} voix)`,
        module: 'audio',
        sourceFormat: 'texte',
        targetFormat: outputFormat,
        status: 'success',
        resultSummary: `${result.info.durationSec}s · ${outputFormat.toUpperCase()} · ${result.info.sampleRate} Hz`,
        outputFilename: outFilename,
        outputPath: outPath,
        outputUrl,
        fileSizeBytes: result.info.sizeBytes,
        durationMs,
      });

      res.json({
        outputFilename: outFilename,
        outputUrl,
        previewUrl,
        info: result.info,
        durationMs,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ================= TRANSCRIPTION =================
  app.post('/api/transcription/start', (req: Request, res: Response) => {
    try {
      const file = resolveUploadedFile(String(req.body?.fileId || ''));
      const modelTier = (req.body?.modelTier || db.getSettings().whisperModel || 'tiny') as
        | 'tiny'
        | 'base'
        | 'small';
      const language = String(req.body?.language || 'auto');
      const taskId = crypto.randomUUID();
      const controller = new AbortController();

      const task: ActiveTask = {
        id: taskId,
        module: 'transcription',
        title: `Transcription locale (${modelTier})`,
        sourceName: file.originalName,
        status: 'running',
        progress: 5,
        message: 'Préparation de la piste audio...',
        startedAt: Date.now(),
        controller,
      };
      activeTasks.set(taskId, task);

      void (async () => {
        try {
          const result = await transcribeMediaLocally(file.filePath, {
            modelTier,
            language,
            whisperCacheDir: paths.whisperCacheDir,
            onProgress: (pct, message) => {
              task.progress = pct;
              task.message = message;
            },
            signal: controller.signal,
          });

          task.status = 'completed';
          task.progress = 100;
          task.message = 'Transcription locale terminée.';
          task.result = {
            ...result,
            durationMs: Date.now() - task.startedAt,
          };
        } catch (err) {
          const msg = (err as Error).message;
          task.status = controller.signal.aborted ? 'cancelled' : 'failed';
          task.error = msg;
          task.message = msg;
        }
      })();

      res.json({ taskId });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/transcription/export', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    try {
      const sourceName = sanitizeFilename(String(req.body?.sourceName || 'transcription'));
      const format = String(req.body?.format || 'txt').toLowerCase() as 'txt' | 'srt' | 'vtt' | 'docx';
      const segments = Array.isArray(req.body?.segments) ? req.body.segments : [];
      const text = String(req.body?.text || '');

      const baseName = sanitizeFilename(path.parse(sourceName).name);
      const outFilename = `${baseName}_transcription_${Date.now()}.${format}`;
      const outPath = path.join(paths.outputsDir, outFilename);

      await exportTranscriptFile(segments, text, format, outPath);
      const fileSizeBytes = fs.statSync(outPath).size;
      const outputUrl = `/api/files/outputs/${encodeURIComponent(outFilename)}`;

      db.addHistory({
        id: crypto.randomUUID(),
        sourceName,
        operationType: `Export transcription (${format.toUpperCase()})`,
        module: 'transcription',
        sourceFormat: path.extname(sourceName).replace('.', '') || 'audio',
        targetFormat: format,
        status: 'success',
        resultSummary: `${segments.length} segments · ${Math.round(fileSizeBytes / 1024)} Ko`,
        outputFilename: outFilename,
        outputPath: outPath,
        outputUrl,
        fileSizeBytes,
        durationMs: Date.now() - startedAt,
      });

      res.json({ outputFilename: outFilename, outputUrl, fileSizeBytes });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ================= CONVERTER =================
  app.post('/api/converter/pdf-inspect', async (req: Request, res: Response) => {
    try {
      const file = resolveUploadedFile(String(req.body?.fileId || ''));
      const inspection = await inspectPdf(file.filePath);
      res.json({ inspection });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/converter/pdf-to-images', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    try {
      const file = resolveUploadedFile(String(req.body?.fileId || ''));
      const format = req.body?.format === 'jpg' ? 'jpg' : 'png';
      const dpi = Number(req.body?.dpi || 150);
      const baseName = sanitizeFilename(path.parse(file.originalName).name);

      const images = await pdfToImages(file.filePath, paths.outputsDir, baseName, format, dpi);
      const resultItems = images.map((img) => ({
        filename: img.filename,
        sizeBytes: img.sizeBytes,
        url: `/api/files/outputs/${encodeURIComponent(img.filename)}`,
      }));

      db.addHistory({
        id: crypto.randomUUID(),
        sourceName: file.originalName,
        operationType: `PDF vers ${format.toUpperCase()} (${images.length} pages)`,
        module: 'converter',
        sourceFormat: 'pdf',
        targetFormat: format,
        status: 'success',
        resultSummary: `${images.length} image(s) · ${dpi} DPI`,
        outputFilename: resultItems[0].filename,
        outputPath: images[0].path,
        outputUrl: resultItems[0].url,
        fileSizeBytes: images.reduce((acc, i) => acc + i.sizeBytes, 0),
        durationMs: Date.now() - startedAt,
      });

      res.json({ images: resultItems });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/converter/images-to-pdf', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    try {
      const fileIds = (req.body?.fileIds || []) as string[];
      const files = fileIds.map((id) => resolveUploadedFile(id));
      const baseName = sanitizeFilename(String(req.body?.outputName || 'document_assemble'));
      const outFilename = `${baseName.replace(/\.pdf$/i, '')}_${Date.now()}.pdf`;
      const outPath = path.join(paths.outputsDir, outFilename);

      const result = await imagesToPdf(
        files.map((f) => f.filePath),
        outPath,
        paths.tempDir
      );
      const outputUrl = `/api/files/outputs/${encodeURIComponent(outFilename)}`;

      db.addHistory({
        id: crypto.randomUUID(),
        sourceName: `${files.length} image(s)`,
        operationType: 'Images vers PDF',
        module: 'converter',
        sourceFormat: 'img',
        targetFormat: 'pdf',
        status: 'success',
        resultSummary: `${result.pageCount} page(s) · ${Math.round(result.sizeBytes / 1024)} Ko`,
        outputFilename: outFilename,
        outputPath: outPath,
        outputUrl,
        fileSizeBytes: result.sizeBytes,
        durationMs: Date.now() - startedAt,
      });

      res.json({ outputFilename: outFilename, outputUrl, ...result });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/converter/pdf-to-doc', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    try {
      const file = resolveUploadedFile(String(req.body?.fileId || ''));
      const targetFormat = req.body?.targetFormat === 'docx' ? 'docx' : 'txt';
      const forceOcr = Boolean(req.body?.forceOcr);
      const ocrLanguages = Array.isArray(req.body?.ocrLanguages) ? req.body.ocrLanguages : ['fra', 'eng'];

      const baseName = sanitizeFilename(path.parse(file.originalName).name);
      const outFilename = `${baseName}_${Date.now()}.${targetFormat}`;
      const outPath = path.join(paths.outputsDir, outFilename);

      const result = await pdfToDocument(file.filePath, outPath, {
        targetFormat,
        forceOcr,
        ocrLanguages,
        tempDir: paths.tempDir,
      });
      const outputUrl = `/api/files/outputs/${encodeURIComponent(outFilename)}`;

      db.addHistory({
        id: crypto.randomUUID(),
        sourceName: file.originalName,
        operationType: `PDF vers ${targetFormat.toUpperCase()}${result.usedOcr ? ' (OCR local)' : ''}`,
        module: 'converter',
        sourceFormat: 'pdf',
        targetFormat,
        status: 'success',
        resultSummary: `${result.pageCount} page(s) · ${result.usedOcr ? 'OCR local' : 'Texte natif'}`,
        outputFilename: outFilename,
        outputPath: outPath,
        outputUrl,
        fileSizeBytes: result.sizeBytes,
        durationMs: Date.now() - startedAt,
      });

      res.json({
        outputFilename: outFilename,
        outputUrl,
        ...result,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/converter/text-convert', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    try {
      const file = resolveUploadedFile(String(req.body?.fileId || ''));
      const targetFormat = String(req.body?.targetFormat || 'txt').toLowerCase() as
        | 'txt'
        | 'md'
        | 'html'
        | 'docx';
      const baseName = sanitizeFilename(path.parse(file.originalName).name);
      const outFilename = `${baseName}_${Date.now()}.${targetFormat}`;
      const outPath = path.join(paths.outputsDir, outFilename);

      const result = await convertTextDocument(file.filePath, outPath, targetFormat);
      const outputUrl = `/api/files/outputs/${encodeURIComponent(outFilename)}`;

      db.addHistory({
        id: crypto.randomUUID(),
        sourceName: file.originalName,
        operationType: `Document vers ${targetFormat.toUpperCase()}`,
        module: 'converter',
        sourceFormat: file.ext || 'doc',
        targetFormat,
        status: 'success',
        resultSummary: `${Math.round(result.sizeBytes / 1024)} Ko`,
        outputFilename: outFilename,
        outputPath: outPath,
        outputUrl,
        fileSizeBytes: result.sizeBytes,
        durationMs: Date.now() - startedAt,
      });

      res.json({ outputFilename: outFilename, outputUrl, ...result });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ================= TASKS (VIDEO/AUDIO/TRANSCRIPTION PROGRESS) =================
  app.get('/api/tasks', (_req: Request, res: Response) => {
    const list = Array.from(activeTasks.values())
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, 20)
      .map(({ controller: _c, ...pub }) => pub);
    res.json({ tasks: list });
  });

  app.get('/api/tasks/:taskId', (req: Request, res: Response) => {
    const task = activeTasks.get(req.params.taskId);
    if (!task) {
      res.status(404).json({ error: 'Tâche introuvable.' });
      return;
    }
    const { controller: _c, ...pub } = task;
    res.json(pub);
  });

  app.post('/api/tasks/:taskId/cancel', (req: Request, res: Response) => {
    const task = activeTasks.get(req.params.taskId);
    if (!task) {
      res.status(404).json({ error: 'Tâche introuvable.' });
      return;
    }
    if (task.status === 'running') {
      task.controller.abort();
      task.status = 'cancelled';
      task.message = 'Opération annulée par l’utilisateur.';
    }
    res.json({ cancelled: true });
  });

  // ================= BATCH QUEUE =================
  app.get('/api/batch', (_req: Request, res: Response) => {
    res.json(batchQueue.getState());
  });

  app.post('/api/batch/enqueue', (req: Request, res: Response) => {
    try {
      const items = (req.body?.items || []) as Array<{
        fileId: string;
        operation: BatchOperation;
        params?: Record<string, unknown>;
      }>;
      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'Aucun fichier sélectionné pour le traitement par lots.' });
        return;
      }
      const resolved = items.map((item) => {
        const f = resolveUploadedFile(item.fileId);
        return {
          fileId: f.fileId,
          sourceName: f.originalName,
          sourcePath: f.filePath,
          operation: item.operation,
          params: item.params || {},
        };
      });
      const created = batchQueue.enqueueJobs(resolved);
      res.json({ enqueued: created.length, state: batchQueue.getState() });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/batch/pause', (_req: Request, res: Response) => {
    batchQueue.pauseQueue();
    res.json(batchQueue.getState());
  });

  app.post('/api/batch/resume', (_req: Request, res: Response) => {
    batchQueue.resumeQueue();
    res.json(batchQueue.getState());
  });

  app.post('/api/batch/:id/cancel', (req: Request, res: Response) => {
    batchQueue.cancelJob(req.params.id);
    res.json(batchQueue.getState());
  });

  app.post('/api/batch/:id/retry', (req: Request, res: Response) => {
    batchQueue.retryJob(req.params.id);
    res.json(batchQueue.getState());
  });

  app.post('/api/batch/clear', (_req: Request, res: Response) => {
    batchQueue.clearFinished();
    res.json(batchQueue.getState());
  });

  return {
    app,
    paths,
    db,
    batchQueue,
    close: () => {
      db.close();
    },
  };
}
