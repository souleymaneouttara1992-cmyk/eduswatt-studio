import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { isWhisperModelInstalled, resolveBinary } from './systemDiagnostic.ts';

export interface TranscriptSegment {
  id: number;
  startSec: number;
  endSec: number;
  text: string;
}

export interface TranscriptionResult {
  text: string;
  segments: TranscriptSegment[];
  language: string;
  modelId: 'tiny' | 'base' | 'small';
  durationSec: number;
}

const MODEL_REPOS: Record<'tiny' | 'base' | 'small', string> = {
  tiny: 'Xenova/whisper-tiny',
  base: 'Xenova/whisper-base',
  small: 'Xenova/whisper-small',
};

// Keep at most ONE Whisper pipeline in memory at a time for 8 GB RAM compatibility
let cachedPipeline: { repoId: string; fn: unknown } | null = null;

export async function unloadWhisperModel(): Promise<void> {
  if (cachedPipeline) {
    try {
      const fn = cachedPipeline.fn as { dispose?: () => Promise<void> };
      if (typeof fn?.dispose === 'function') {
        await fn.dispose();
      }
    } catch {
      // Ignore disposal errors
    }
    cachedPipeline = null;
  }
}

async function decodeTo16kMonoFloat32(
  inputPath: string,
  signal?: AbortSignal
): Promise<{ samples: Float32Array; durationSec: number }> {
  const ffmpeg = resolveBinary('ffmpeg');
  if (!ffmpeg) {
    throw new Error("FFmpeg est requis pour extraire l'audio avant la transcription.");
  }

  return new Promise((resolve, reject) => {
    const proc = spawn(
      ffmpeg,
      ['-i', inputPath, '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1'],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );

    const chunks: Buffer[] = [];
    let stderr = '';
    let aborted = false;

    const onAbort = () => {
      aborted = true;
      proc.kill('SIGTERM');
    };
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }

    proc.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 2000) stderr = stderr.slice(-2000);
    });

    proc.on('error', (err) => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error(`Erreur FFmpeg : ${err.message}`));
    });

    proc.on('close', (code) => {
      signal?.removeEventListener('abort', onAbort);
      if (aborted) {
        reject(new Error('Transcription annulée par l’utilisateur.'));
        return;
      }
      if (code !== 0) {
        reject(new Error(`Impossible d'extraire la piste audio : ${stderr.split('\n').slice(-2).join(' ')}`));
        return;
      }
      const combined = Buffer.concat(chunks);
      if (combined.length < 4) {
        reject(new Error('Le fichier ne contient aucun signal audio exploitable.'));
        return;
      }
      const aligned = new Float32Array(
        combined.buffer,
        combined.byteOffset,
        Math.floor(combined.byteLength / 4)
      );
      const durationSec = Math.round((aligned.length / 16000) * 100) / 100;
      resolve({ samples: new Float32Array(aligned), durationSec });
    });
  });
}

export async function installLocalWhisperModel(
  modelTier: 'tiny' | 'base' | 'small',
  whisperCacheDir: string
): Promise<{ installed: boolean; repoId: string }> {
  const repoId = MODEL_REPOS[modelTier];
  const { pipeline, env } = await import('@huggingface/transformers');
  env.cacheDir = whisperCacheDir;
  env.allowLocalModels = true;
  env.allowRemoteModels = true;

  await unloadWhisperModel();
  const asr = await pipeline('automatic-speech-recognition', repoId, { dtype: 'q8' });
  cachedPipeline = { repoId, fn: asr };
  return { installed: isWhisperModelInstalled(whisperCacheDir, repoId), repoId };
}

export async function transcribeMediaLocally(
  inputPath: string,
  options: {
    modelTier: 'tiny' | 'base' | 'small';
    language: string; // 'auto' | 'fr' | 'en' | 'ar' | ...
    whisperCacheDir: string;
    onProgress?: (percent: number, message: string) => void;
    signal?: AbortSignal;
  }
): Promise<TranscriptionResult> {
  if (!fs.existsSync(inputPath)) {
    throw new Error('Le fichier audio ou vidéo source est introuvable.');
  }

  const repoId = MODEL_REPOS[options.modelTier] || MODEL_REPOS.tiny;
  const installed = isWhisperModelInstalled(options.whisperCacheDir, repoId);
  if (!installed) {
    throw new Error(
      `Le modèle local "${repoId}" n'est pas installé dans "${options.whisperCacheDir}". Veuillez l'installer depuis Paramètres ou utiliser le modèle Compact déjà présent.`
    );
  }

  options.onProgress?.(10, 'Extraction et conversion audio 16 kHz mono...');
  const { samples, durationSec } = await decodeTo16kMonoFloat32(inputPath, options.signal);

  if (options.signal?.aborted) {
    throw new Error('Transcription annulée.');
  }

  options.onProgress?.(30, `Chargement du modèle local Whisper (${options.modelTier})...`);
  const { pipeline, env } = await import('@huggingface/transformers');
  env.cacheDir = options.whisperCacheDir;
  env.allowLocalModels = true;
  env.allowRemoteModels = false; // Strictly offline during inference!

  if (!cachedPipeline || cachedPipeline.repoId !== repoId) {
    await unloadWhisperModel();
    const asr = await pipeline('automatic-speech-recognition', repoId, {
      dtype: 'q8',
      local_files_only: true,
    });
    cachedPipeline = { repoId, fn: asr };
  }

  options.onProgress?.(50, 'Reconnaissance vocale locale en cours...');
  const asrFn = cachedPipeline.fn as (
    audio: Float32Array,
    opts: Record<string, unknown>
  ) => Promise<{
    text: string;
    chunks?: Array<{ timestamp: [number, number | null]; text: string }>;
  }>;

  const langParam = options.language && options.language !== 'auto' ? options.language : undefined;
  const output = await asrFn(samples, {
    chunk_length_s: 30,
    stride_length_s: 5,
    return_timestamps: true,
    task: 'transcribe',
    ...(langParam ? { language: langParam } : {}),
  });

  if (options.signal?.aborted) {
    throw new Error('Transcription annulée.');
  }

  const rawChunks = output.chunks || [];
  const segments: TranscriptSegment[] =
    rawChunks.length > 0
      ? rawChunks
          .map((c, idx) => ({
            id: idx + 1,
            startSec: Math.max(0, Number(c.timestamp?.[0] ?? 0)),
            endSec: Math.max(
              Number(c.timestamp?.[0] ?? 0),
              Number(c.timestamp?.[1] ?? (c.timestamp?.[0] ?? 0) + 4)
            ),
            text: (c.text || '').trim(),
          }))
          .filter((s) => s.text.length > 0)
      : output.text?.trim()
      ? [{ id: 1, startSec: 0, endSec: durationSec || 5, text: output.text.trim() }]
      : [];

  options.onProgress?.(100, 'Transcription locale terminée.');

  return {
    text: (output.text || segments.map((s) => s.text).join(' ')).trim(),
    segments,
    language: options.language || 'auto',
    modelId: options.modelTier,
    durationSec,
  };
}

function formatSrtTime(seconds: number): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatVttTime(seconds: number): string {
  return formatSrtTime(seconds).replace(',', '.');
}

export async function exportTranscriptFile(
  segments: TranscriptSegment[],
  fullText: string,
  format: 'txt' | 'srt' | 'vtt' | 'docx',
  outputPath: string
): Promise<void> {
  if (format === 'txt') {
    const content =
      segments.length > 0
        ? segments.map((s) => `[${formatVttTime(s.startSec)} -> ${formatVttTime(s.endSec)}] ${s.text}`).join('\n')
        : fullText;
    fs.writeFileSync(outputPath, content, 'utf8');
  } else if (format === 'srt') {
    const srt = segments
      .map((s, i) => `${i + 1}\n${formatSrtTime(s.startSec)} --> ${formatSrtTime(s.endSec)}\n${s.text}\n`)
      .join('\n');
    fs.writeFileSync(outputPath, srt || `1\n00:00:00,000 --> 00:00:05,000\n${fullText}\n`, 'utf8');
  } else if (format === 'vtt') {
    const vtt =
      'WEBVTT\n\n' +
      segments
        .map((s) => `${formatVttTime(s.startSec)} --> ${formatVttTime(s.endSec)}\n${s.text}\n`)
        .join('\n');
    fs.writeFileSync(outputPath, vtt, 'utf8');
  } else if (format === 'docx') {
    const children: Paragraph[] = [
      new Paragraph({
        children: [new TextRun({ text: 'Transcription — EduSwatt Studio', bold: true, size: 28 })],
      }),
      new Paragraph({ children: [new TextRun({ text: '' })] }),
      ...(segments.length > 0
        ? segments.map(
            (s) =>
              new Paragraph({
                children: [
                  new TextRun({
                    text: `[${formatVttTime(s.startSec)}] `,
                    bold: true,
                    size: 20,
                    color: '0E7AFE',
                  }),
                  new TextRun({ text: s.text, size: 22 }),
                ],
              })
          )
        : [new Paragraph({ children: [new TextRun({ text: fullText, size: 22 })] })]),
    ];

    const doc = new Document({ sections: [{ children }] });
    const buf = await Packer.toBuffer(doc);
    fs.writeFileSync(outputPath, buf);
  } else {
    throw new Error(`Format d'exportation non pris en charge : ${format}`);
  }

  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error("L'exportation de la transcription a échoué.");
  }
}
