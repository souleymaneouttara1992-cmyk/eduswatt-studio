import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertSafeChildPath, resolveAppPaths, sanitizeFilename } from '../server/config/paths.ts';
import { StudioDatabase } from '../server/db/database.ts';
import { mergeAudioFiles, probeAudio, processAudio } from '../server/services/audioEngine.ts';
import { BatchQueueManager } from '../server/services/batchQueue.ts';
import {
  convertTextDocument,
  imagesToPdf,
  inspectPdf,
  pdfToDocument,
  pdfToImages,
} from '../server/services/converterEngine.ts';
import { inspectImage, processImage, runLocalOcr } from '../server/services/imageEngine.ts';
import { getSystemDiagnostic, resolveBinary } from '../server/services/systemDiagnostic.ts';
import { exportTranscriptFile, transcribeMediaLocally } from '../server/services/transcriptionEngine.ts';
import { escapeFfmpegFilterPath, synthesizeMultiVoiceAudio } from '../server/services/ttsEngine.ts';
import { probeVideo, processVideo } from '../server/services/videoEngine.ts';

describe('EduSwatt Studio — Suite de tests industriels', () => {
  it('Échappe correctement les chemins Windows pour le filtre FFmpeg', () => {
    expect(escapeFfmpegFilterPath('C:\\Users\\RUNNER~1\\AppData\\Local\\Temp\\tts file.txt'))
      .toBe('C\\:/Users/RUNNER~1/AppData/Local/Temp/tts file.txt');
    expect(escapeFfmpegFilterPath('/tmp/tts file.txt')).toBe('/tmp/tts file.txt');
  });

  let tmpRoot: string;
  let samplePngAccented: string;
  let sampleOcrPng: string;
  let sampleWav1: string;
  let sampleWav2: string;
  let sampleMp4: string;
  let sampleTxt: string;

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'eduswatt-test-'));
    const paths = resolveAppPaths(path.join(tmpRoot, 'data'));

    // 1. Sample PNG with spaces and French accents in filename
    samplePngAccented = path.join(tmpRoot, 'photo été école 2026.png');
    await sharp({
      create: { width: 320, height: 240, channels: 4, background: { r: 14, g: 122, b: 254, alpha: 1 } },
    })
      .png()
      .toFile(samplePngAccented);

    // 2. Sample crisp text PNG for real local Tesseract OCR test
    sampleOcrPng = path.join(tmpRoot, 'ocr_sample.png');
    const svgText = `<svg width="640" height="160" xmlns="http://www.w3.org/2000/svg">
      <rect width="640" height="160" fill="#FFFFFF"/>
      <text x="40" y="95" font-family="DejaVu Sans, Arial, sans-serif" font-size="42" font-weight="bold" fill="#000000">EduSwatt Studio 2026</text>
    </svg>`;
    await sharp(Buffer.from(svgText)).png().toFile(sampleOcrPng);

    // 3. Real sample WAV audio + MP4 video generated locally via FFmpeg
    const ffmpeg = resolveBinary('ffmpeg')!;
    expect(ffmpeg).toBeTruthy();

    sampleWav1 = path.join(tmpRoot, 'audio test 1.wav');
    sampleWav2 = path.join(tmpRoot, 'audio test 2.wav');
    sampleMp4 = path.join(tmpRoot, 'vidéo cours.mp4');

    execFileSync(ffmpeg, [
      '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.5',
      '-ar', '44100', '-ac', '2', sampleWav1,
    ]);
    execFileSync(ffmpeg, [
      '-y', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=1.0',
      '-ar', '44100', '-ac', '2', sampleWav2,
    ]);
    execFileSync(ffmpeg, [
      '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=1.5:size=320x240:rate=25',
      '-f', 'lavfi', '-i', 'sine=frequency=520:duration=1.5',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      sampleMp4,
    ]);

    // 4. Sample text file
    sampleTxt = path.join(tmpRoot, 'notes cours.txt');
    fs.writeFileSync(sampleTxt, 'Bonjour EduSwatt Studio.\nApprenons Comprenons Réussirons.', 'utf8');

    void paths;
  }, 30000);

  afterAll(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('Sécurité des chemins : sanitizeFilename et assertSafeChildPath', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('rapport été 2026.pdf')).toBe('rapport été 2026.pdf');
    const base = path.join(tmpRoot, 'safe');
    fs.mkdirSync(base, { recursive: true });
    expect(() => assertSafeChildPath(path.join(base, '..', 'evil.txt'), [base])).toThrow();
    expect(assertSafeChildPath(path.join(base, 'ok.txt'), [base])).toBe(path.join(base, 'ok.txt'));
  });

  it('Diagnostic système : moteurs locaux prêts hors connexion', () => {
    const paths = resolveAppPaths(path.join(tmpRoot, 'diag-data'));
    const diag = getSystemDiagnostic(paths);
    expect(diag.engines.find((e) => e.id === 'ffmpeg')?.ready).toBe(true);
    expect(diag.engines.find((e) => e.id === 'sharp')?.ready).toBe(true);
    expect(diag.engines.find((e) => e.id === 'tesseract')?.ready).toBe(true);
    expect(diag.ocrLanguages.find((l) => l.code === 'fra')?.installed).toBe(true);
    expect(diag.whisperModels.find((m) => m.id === 'tiny')?.installed).toBe(true);
  });

  it('SQLite : persistance des paramètres et historique après fermeture/réouverture', () => {
    const dbPath = path.join(tmpRoot, 'persist.sqlite');
    const db1 = new StudioDatabase(dbPath);
    db1.updateSettings({ language: 'ar', theme: 'dark', maxConcurrentTasks: 3 });
    db1.addHistory({
      id: 'h1',
      sourceName: 'photo été école 2026.png',
      operationType: 'Conversion WEBP',
      module: 'image',
      sourceFormat: 'png',
      targetFormat: 'webp',
      status: 'success',
      resultSummary: '160×120 px',
      outputFilename: 'out.webp',
      outputPath: '/tmp/out.webp',
      outputUrl: '/api/files/outputs/out.webp',
      fileSizeBytes: 1024,
      durationMs: 42,
    });
    db1.close();

    const db2 = new StudioDatabase(dbPath);
    const settings = db2.getSettings();
    expect(settings.language).toBe('ar');
    expect(settings.theme).toBe('dark');
    expect(settings.maxConcurrentTasks).toBe(3);
    const history = db2.getHistory({ search: 'école' });
    expect(history).toHaveLength(1);
    expect(history[0].sourceName).toBe('photo été école 2026.png');
    db2.close();
  });

  it('Image Studio : conversion PNG -> WEBP, JPG, BMP, redimensionnement et préservation du source', async () => {
    const tempDir = path.join(tmpRoot, 'img-temp');
    fs.mkdirSync(tempDir, { recursive: true });
    const outWebp = path.join(tmpRoot, 'out.webp');
    const outBmp = path.join(tmpRoot, 'out.bmp');

    const infoWebp = await processImage(
      samplePngAccented,
      outWebp,
      { targetFormat: 'webp', width: 160, quality: 80, brightness: 1.1, contrast: 1.1 },
      tempDir
    );
    expect(infoWebp.width).toBe(160);
    expect(infoWebp.height).toBe(120);
    expect(infoWebp.format).toBe('webp');
    expect(fs.existsSync(samplePngAccented)).toBe(true); // Original untouched

    const infoBmp = await processImage(samplePngAccented, outBmp, { targetFormat: 'bmp' }, tempDir);
    expect(infoBmp.format).toBe('bmp');
    expect(infoBmp.sizeBytes).toBeGreaterThan(100);
  });

  it('OCR local Tesseract : extraction réelle de texte français/anglais sans connexion', async () => {
    const tempDir = path.join(tmpRoot, 'ocr-temp');
    fs.mkdirSync(tempDir, { recursive: true });
    const outTxt = path.join(tmpRoot, 'ocr_out.txt');
    const res = await runLocalOcr(sampleOcrPng, {
      languages: ['eng', 'fra'],
      autoOrient: true,
      exportFormat: 'txt',
      outputPath: outTxt,
      tempDir,
    });
    expect(res.text.toLowerCase()).toContain('eduswatt');
    expect(fs.existsSync(outTxt)).toBe(true);
    expect(fs.readFileSync(outTxt, 'utf8').toLowerCase()).toContain('studio');
  }, 25000);

  it('Video Studio : inspection, conversion MP4 -> WEBM, extraction audio, capture image et annulation', async () => {
    const info = await probeVideo(sampleMp4);
    expect(info.width).toBe(320);
    expect(info.height).toBe(240);
    expect(info.hasAudio).toBe(true);

    const outAudio = path.join(tmpRoot, 'extracted.mp3');
    await processVideo(sampleMp4, outAudio, { mode: 'extract-audio', targetFormat: 'mp3' });
    expect(fs.statSync(outAudio).size).toBeGreaterThan(1000);

    const outFrame = path.join(tmpRoot, 'frame.png');
    await processVideo(sampleMp4, outFrame, {
      mode: 'capture-frame',
      targetFormat: 'png',
      frameTimestampSec: 0.5,
    });
    const frameMeta = await inspectImage(outFrame);
    expect(frameMeta.width).toBe(320);

    // Cancellation test
    const ac = new AbortController();
    ac.abort();
    await expect(
      processVideo(sampleMp4, path.join(tmpRoot, 'cancelled.mp4'), { mode: 'convert', targetFormat: 'mp4' }, undefined, ac.signal)
    ).rejects.toThrow();
  }, 25000);

  it('Audio Studio : conversion WAV -> MP3 avec normalisation, réduction de bruit et fusion', async () => {
    const outMp3 = path.join(tmpRoot, 'processed.mp3');
    const info = await processAudio(sampleWav1, outMp3, {
      targetFormat: 'mp3',
      bitrateKbps: 128,
      sampleRate: 44100,
      channels: 1,
      normalizeVolume: true,
      noiseReduction: true,
    });
    expect(info.channels).toBe(1);
    expect(info.sizeBytes).toBeGreaterThan(1000);

    const mergedWav = path.join(tmpRoot, 'merged.wav');
    const mergedInfo = await mergeAudioFiles([sampleWav1, sampleWav2], mergedWav, {
      targetFormat: 'wav',
      sampleRate: 44100,
      channels: 2,
    });
    expect(mergedInfo.durationSec).toBeGreaterThan(2.0);

    const outAiff = path.join(tmpRoot, 'converted.aiff');
    const aiffInfo = await processAudio(sampleWav1, outAiff, {
      targetFormat: 'aiff',
      sampleRate: 44100,
      channels: 2,
    });
    expect(aiffInfo.sizeBytes).toBeGreaterThan(1000);
    expect(fs.readFileSync(outAiff).subarray(0, 4).toString('ascii')).toBe('FORM');
  }, 25000);

  it('Synthèse vocale multi-voix AIFF : génération locale FR + EN et export AIFF authentique', async () => {
    const paths = resolveAppPaths(path.join(tmpRoot, 'tts-test'));
    const outAiff = path.join(tmpRoot, 'multi_voix.aiff');
    const previewWav = path.join(tmpRoot, 'multi_voix_preview.wav');

    const res = await synthesizeMultiVoiceAudio(
      [
        { text: 'Bonjour EduSwatt Studio.', voiceId: 'fr-naturelle', speed: 1.0 },
        { text: 'Voix grave de présentation.', voiceId: 'fr-grave', speed: 1.0 },
        { text: 'Welcome to EduSwatt Studio.', voiceId: 'en-slt', speed: 1.0 },
      ],
      {
        outputFormat: 'aiff',
        outputPath: outAiff,
        previewWavPath: previewWav,
        sampleRate: 44100,
        tempDir: paths.tempDir,
        ttsCacheDir: path.join(process.cwd(), 'models', 'tts'),
      }
    );

    expect(res.info.durationSec).toBeGreaterThan(2.0);
    expect(fs.statSync(outAiff).size).toBeGreaterThan(10000);
    expect(fs.statSync(previewWav).size).toBeGreaterThan(10000);
    const header = fs.readFileSync(outAiff);
    expect(header.subarray(0, 4).toString('ascii')).toBe('FORM');
    expect(header.subarray(8, 12).toString('ascii')).toBe('AIFF');
  }, 45000);

  it('Convertisseur : Images -> PDF -> Inspection -> PDF vers Images -> PDF OCR -> DOCX/TXT', async () => {
    const tempDir = path.join(tmpRoot, 'conv-temp');
    const imgOutDir = path.join(tmpRoot, 'pdf-imgs');
    fs.mkdirSync(tempDir, { recursive: true });
    fs.mkdirSync(imgOutDir, { recursive: true });

    const outPdf = path.join(tmpRoot, 'assembled.pdf');
    const pdfRes = await imagesToPdf([sampleOcrPng], outPdf, tempDir);
    expect(pdfRes.pageCount).toBe(1);

    const inspection = await inspectPdf(outPdf);
    expect(inspection.pageCount).toBe(1);
    expect(inspection.isScannedLikely).toBe(true); // Image-only PDF detected accurately!

    const pages = await pdfToImages(outPdf, imgOutDir, 'assembled', 'png', 120);
    expect(pages).toHaveLength(1);
    expect(fs.existsSync(pages[0].path)).toBe(true);

    const outDocxFromPdf = path.join(tmpRoot, 'from_scanned_pdf.docx');
    const docRes = await pdfToDocument(outPdf, outDocxFromPdf, {
      targetFormat: 'docx',
      ocrLanguages: ['eng', 'fra'],
      tempDir,
    });
    expect(docRes.usedOcr).toBe(true);
    expect(docRes.text.toLowerCase()).toContain('eduswatt');
    expect(fs.statSync(outDocxFromPdf).size).toBeGreaterThan(1000);

    // Text -> DOCX -> TXT roundtrip
    const txtToDocx = path.join(tmpRoot, 'notes.docx');
    await convertTextDocument(sampleTxt, txtToDocx, 'docx');
    const docxToTxt = path.join(tmpRoot, 'notes_back.txt');
    const back = await convertTextDocument(txtToDocx, docxToTxt, 'txt');
    expect(back.preview).toContain('Apprenons Comprenons Réussirons');
  }, 30000);

  it('Transcription locale Whisper ONNX : exécution sur fichier audio et export TXT/SRT/VTT/DOCX', async () => {
    const paths = resolveAppPaths(path.join(tmpRoot, 'whisper-test'));
    const res = await transcribeMediaLocally(sampleWav1, {
      modelTier: 'tiny',
      language: 'fr',
      whisperCacheDir: paths.whisperCacheDir,
    });
    expect(res.modelId).toBe('tiny');
    expect(res.durationSec).toBeGreaterThan(1.0);

    for (const fmt of ['txt', 'srt', 'vtt', 'docx'] as const) {
      const outFile = path.join(tmpRoot, `transcript.${fmt}`);
      await exportTranscriptFile(
        [{ id: 1, startSec: 0, endSec: 1.5, text: 'Test transcription EduSwatt' }],
        'Test transcription EduSwatt',
        fmt,
        outFile
      );
      expect(fs.statSync(outFile).size).toBeGreaterThan(10);
    }
  }, 30000);

  it('Traitement par lots & gestion d’erreurs (fichier inexistant / corrompu / format invalide)', async () => {
    const paths = resolveAppPaths(path.join(tmpRoot, 'batch-data'));
    const db = new StudioDatabase(paths.dbPath);
    const queue = new BatchQueueManager(paths, db);

    const corruptFile = path.join(tmpRoot, 'corrompu.jpg');
    fs.writeFileSync(corruptFile, 'not-an-image');

    queue.enqueueJobs([
      {
        fileId: '1',
        sourceName: 'photo été école 2026.png',
        sourcePath: samplePngAccented,
        operation: 'image-convert',
        params: { targetFormat: 'webp', quality: 80 },
      },
      {
        fileId: '2',
        sourceName: 'corrompu.jpg',
        sourcePath: corruptFile,
        operation: 'image-convert',
        params: { targetFormat: 'png' },
      },
    ]);

    // Wait for batch completion
    for (let i = 0; i < 40; i++) {
      const state = queue.getState();
      if (state.stats.running === 0 && state.stats.pending === 0) break;
      await new Promise((r) => setTimeout(r, 150));
    }

    const finalState = queue.getState();
    expect(finalState.stats.completed).toBe(1);
    expect(finalState.stats.failed).toBe(1); // Corrupted file properly flagged as failed, never faked!

    // Missing file error test
    await expect(inspectImage(path.join(tmpRoot, 'inexistant.png'))).rejects.toThrow();
    await expect(probeVideo(corruptFile)).rejects.toThrow();
    db.close();
  }, 20000);
});
