import { execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { resolveBinary } from './systemDiagnostic.ts';

const execFileAsync = promisify(execFile);

export interface VideoInfo {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec: string;
  bitrateKbps: number;
  sizeBytes: number;
  format: string;
  hasAudio: boolean;
}

export interface VideoProcessOptions {
  mode: 'convert' | 'extract-audio' | 'capture-frame';
  targetFormat: string; // mp4, avi, mov, mkv, webm | mp3, wav, aac, flac, ogg | png, jpg
  preset?: 'high' | 'standard' | 'compact' | 'share' | 'custom';
  resolution?: string; // 'original' | '1920x1080' | '1280x720' | '854x480' | '640x360'
  videoBitrateKbps?: number;
  audioBitrateKbps?: number;
  startTimeSec?: number;
  endTimeSec?: number;
  frameTimestampSec?: number;
}

function parseFps(rateStr?: string): number {
  if (!rateStr) return 0;
  const [num, den] = rateStr.split('/').map(Number);
  if (!den || Number.isNaN(num) || Number.isNaN(den)) return 0;
  return Math.round((num / den) * 100) / 100;
}

export async function probeVideo(inputPath: string): Promise<VideoInfo> {
  if (!fs.existsSync(inputPath)) {
    throw new Error('Le fichier vidéo source est introuvable.');
  }
  const ffprobe = resolveBinary('ffprobe');
  if (!ffprobe) {
    throw new Error('FFprobe est introuvable sur ce système.');
  }

  const stat = fs.statSync(inputPath);
  const { stdout } = await execFileAsync(ffprobe, [
    '-v', 'quiet',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    inputPath,
  ]);

  const data = JSON.parse(stdout);
  const streams = (data.streams || []) as Array<Record<string, unknown>>;
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');
  const format = (data.format || {}) as Record<string, unknown>;

  if (!videoStream && !audioStream) {
    throw new Error('Le fichier ne contient aucun flux vidéo ou audio valide.');
  }

  const width = Number(videoStream?.width || 0);
  const height = Number(videoStream?.height || 0);
  if (videoStream && (width <= 0 || height <= 0) && !audioStream) {
    throw new Error('Le fichier est corrompu ou ne contient pas de flux vidéo valide.');
  }

  return {
    durationSec: Math.round((Number(format.duration || videoStream?.duration || 0)) * 100) / 100,
    width: Number(videoStream?.width || 0),
    height: Number(videoStream?.height || 0),
    fps: parseFps(String(videoStream?.r_frame_rate || '')),
    videoCodec: String(videoStream?.codec_name || 'aucun'),
    audioCodec: String(audioStream?.codec_name || 'aucun'),
    bitrateKbps: Math.round(Number(format.bit_rate || 0) / 1000),
    sizeBytes: stat.size,
    format: String(format.format_name || path.extname(inputPath).replace('.', '')).split(',')[0],
    hasAudio: Boolean(audioStream),
  };
}

export async function runFfmpegWithProgress(
  args: string[],
  expectedDurationSec: number,
  onProgress?: (percent: number, etaSec?: number) => void,
  signal?: AbortSignal
): Promise<void> {
  const ffmpeg = resolveBinary('ffmpeg');
  if (!ffmpeg) {
    throw new Error('FFmpeg est introuvable. Impossible de traiter la vidéo.');
  }

  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const fullArgs = ['-y', '-progress', 'pipe:1', '-nostats', ...args];
    const proc = spawn(ffmpeg, fullArgs, { stdio: ['ignore', 'pipe', 'pipe'] });

    let stderrBuf = '';
    let aborted = false;

    const onAbort = () => {
      aborted = true;
      proc.kill('SIGTERM');
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
      } else {
        signal.addEventListener('abort', onAbort, { once: true });
      }
    }

    proc.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      const match = text.match(/out_time_us=(\d+)/);
      if (match && expectedDurationSec > 0 && onProgress) {
        const outSec = Number(match[1]) / 1_000_000;
        const pct = Math.min(99, Math.max(1, Math.round((outSec / expectedDurationSec) * 100)));
        const elapsedSec = (Date.now() - startedAt) / 1000;
        const etaSec = pct > 3 ? Math.max(0, Math.round((elapsedSec / pct) * (100 - pct))) : undefined;
        onProgress(pct, etaSec);
      }
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString('utf8');
      if (stderrBuf.length > 4000) stderrBuf = stderrBuf.slice(-4000);
    });

    proc.on('error', (err) => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error(`Erreur FFmpeg : ${err.message}`));
    });

    proc.on('close', (code) => {
      signal?.removeEventListener('abort', onAbort);
      if (aborted) {
        reject(new Error('Opération annulée par l’utilisateur.'));
        return;
      }
      if (code === 0) {
        onProgress?.(100, 0);
        resolve();
      } else {
        const lastLine = stderrBuf.trim().split('\n').slice(-3).join(' ');
        reject(new Error(`Échec du traitement FFmpeg (code ${code}) : ${lastLine || 'Format ou flux invalide'}`));
      }
    });
  });
}

export async function processVideo(
  inputPath: string,
  outputPath: string,
  options: VideoProcessOptions,
  onProgress?: (percent: number, etaSec?: number) => void,
  signal?: AbortSignal
): Promise<{ sizeBytes: number; info?: VideoInfo }> {
  const info = await probeVideo(inputPath);
  const start = options.startTimeSec && options.startTimeSec > 0 ? options.startTimeSec : undefined;
  const end = options.endTimeSec && options.endTimeSec > 0 ? options.endTimeSec : undefined;
  const targetDuration =
    end && start !== undefined
      ? Math.max(0.5, end - start)
      : end
      ? Math.max(0.5, end)
      : start
      ? Math.max(0.5, info.durationSec - start)
      : info.durationSec || 10;

  if (options.mode === 'capture-frame') {
    const ts = Math.max(0, Math.min(info.durationSec || 0, options.frameTimestampSec ?? 1));
    const args = ['-ss', String(ts), '-i', inputPath, '-frames:v', '1', '-q:v', '2', outputPath];
    await runFfmpegWithProgress(args, 1, onProgress, signal);
    if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
      throw new Error("Impossible d'extraire l'image à cet instant.");
    }
    return { sizeBytes: fs.statSync(outputPath).size };
  }

  if (options.mode === 'extract-audio') {
    if (!info.hasAudio) {
      throw new Error('Cette vidéo ne contient aucune piste audio.');
    }
    const args: string[] = [];
    if (start !== undefined) args.push('-ss', String(start));
    args.push('-i', inputPath);
    if (end !== undefined) args.push('-to', String(start !== undefined ? end - start : end));
    args.push('-vn');

    const audioBitrate = `${options.audioBitrateKbps || 192}k`;
    if (options.targetFormat === 'mp3') {
      args.push('-c:a', 'libmp3lame', '-b:a', audioBitrate);
    } else if (options.targetFormat === 'wav') {
      args.push('-c:a', 'pcm_s16le');
    } else if (options.targetFormat === 'aiff') {
      args.push('-f', 'aiff', '-c:a', 'pcm_s16be');
    } else if (options.targetFormat === 'flac') {
      args.push('-c:a', 'flac');
    } else if (options.targetFormat === 'aac' || options.targetFormat === 'm4a') {
      args.push('-c:a', 'aac', '-b:a', audioBitrate);
    } else if (options.targetFormat === 'ogg') {
      args.push('-c:a', 'libvorbis', '-b:a', audioBitrate);
    } else {
      throw new Error(`Format audio non supporté : ${options.targetFormat}`);
    }
    args.push(outputPath);

    await runFfmpegWithProgress(args, targetDuration, onProgress, signal);
    if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
      throw new Error("L'extraction audio a échoué.");
    }
    return { sizeBytes: fs.statSync(outputPath).size };
  }

  // Video convert / compress mode
  const args: string[] = [];
  if (start !== undefined) args.push('-ss', String(start));
  args.push('-i', inputPath);
  if (end !== undefined) args.push('-to', String(start !== undefined ? end - start : end));

  const preset = options.preset || 'standard';
  let crf = '23';
  let speedPreset = 'medium';
  let audioBitrate = `${options.audioBitrateKbps || 128}k`;
  let scaleFilter: string | null = null;

  if (preset === 'high') {
    crf = '18';
    speedPreset = 'slow';
    audioBitrate = '192k';
  } else if (preset === 'compact') {
    crf = '28';
    speedPreset = 'fast';
    audioBitrate = '96k';
    if (!options.resolution || options.resolution === 'original') {
      scaleFilter = "scale='min(1280,iw)':-2";
    }
  } else if (preset === 'share') {
    crf = '25';
    speedPreset = 'fast';
    audioBitrate = '128k';
  }

  if (options.resolution && options.resolution !== 'original') {
    const [w, h] = options.resolution.split('x').map(Number);
    if (w > 0 && h > 0) {
      scaleFilter = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2`;
    }
  }

  if (scaleFilter) {
    args.push('-vf', scaleFilter);
  }

  const fmt = options.targetFormat.toLowerCase();
  if (fmt === 'webm') {
    args.push('-c:v', 'libvpx-vp9', '-crf', String(Number(crf) + 6), '-b:v', options.videoBitrateKbps ? `${options.videoBitrateKbps}k` : '0');
    if (info.hasAudio) args.push('-c:a', 'libopus', '-b:a', audioBitrate);
  } else if (fmt === 'avi') {
    args.push('-c:v', 'mpeg4', '-q:v', preset === 'high' ? '3' : preset === 'compact' ? '8' : '5');
    if (info.hasAudio) args.push('-c:a', 'libmp3lame', '-b:a', audioBitrate);
  } else {
    // mp4, mov, mkv
    args.push('-c:v', 'libx264', '-preset', speedPreset, '-pix_fmt', 'yuv420p');
    if (options.videoBitrateKbps && options.videoBitrateKbps > 0) {
      args.push('-b:v', `${options.videoBitrateKbps}k`);
    } else {
      args.push('-crf', crf);
    }
    if (info.hasAudio) {
      args.push('-c:a', 'aac', '-b:a', audioBitrate);
    }
    if (fmt === 'mp4' || fmt === 'mov') {
      args.push('-movflags', '+faststart');
    }
  }

  args.push(outputPath);

  await runFfmpegWithProgress(args, targetDuration, onProgress, signal);
  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error('Le fichier vidéo exporté est vide ou corrompu.');
  }

  const outInfo = await probeVideo(outputPath);
  return { sizeBytes: outInfo.sizeBytes, info: outInfo };
}

export async function mergeVideos(
  inputPaths: string[],
  outputPath: string,
  targetFormat: string,
  onProgress?: (percent: number, etaSec?: number) => void,
  signal?: AbortSignal
): Promise<VideoInfo> {
  if (inputPaths.length < 2) {
    throw new Error('Veuillez sélectionner au moins 2 vidéos à fusionner.');
  }

  const infos = await Promise.all(inputPaths.map((p) => probeVideo(p)));
  const totalDuration = infos.reduce((acc, i) => acc + (i.durationSec || 0), 0);
  const targetW = infos[0].width || 1280;
  const targetH = infos[0].height || 720;
  const allHaveAudio = infos.every((i) => i.hasAudio);

  const args: string[] = [];
  for (const p of inputPaths) {
    args.push('-i', p);
  }

  const filterParts: string[] = [];
  const concatInputs: string[] = [];
  for (let idx = 0; idx < inputPaths.length; idx++) {
    filterParts.push(
      `[${idx}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30[v${idx}]`
    );
    if (allHaveAudio) {
      filterParts.push(`[${idx}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a${idx}]`);
      concatInputs.push(`[v${idx}][a${idx}]`);
    } else {
      concatInputs.push(`[v${idx}]`);
    }
  }

  filterParts.push(
    `${concatInputs.join('')}concat=n=${inputPaths.length}:v=1:a=${allHaveAudio ? 1 : 0}[outv]${allHaveAudio ? '[outa]' : ''}`
  );

  args.push('-filter_complex', filterParts.join(';'), '-map', '[outv]');
  if (allHaveAudio) args.push('-map', '[outa]');

  if (targetFormat === 'webm') {
    args.push('-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0');
    if (allHaveAudio) args.push('-c:a', 'libopus');
  } else {
    args.push('-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-pix_fmt', 'yuv420p');
    if (allHaveAudio) args.push('-c:a', 'aac', '-b:a', '128k');
  }

  args.push(outputPath);

  await runFfmpegWithProgress(args, totalDuration || 10, onProgress, signal);
  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error('La fusion des vidéos a échoué.');
  }

  return await probeVideo(outputPath);
}
