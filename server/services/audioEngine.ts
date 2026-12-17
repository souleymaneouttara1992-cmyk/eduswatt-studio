import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { resolveBinary } from './systemDiagnostic.ts';
import { runFfmpegWithProgress } from './videoEngine.ts';

const execFileAsync = promisify(execFile);

export interface AudioInfo {
  durationSec: number;
  codec: string;
  sampleRate: number;
  channels: number;
  bitrateKbps: number;
  sizeBytes: number;
  format: string;
}

export interface AudioProcessOptions {
  targetFormat: 'mp3' | 'wav' | 'flac' | 'aac' | 'ogg' | 'aiff';
  bitrateKbps?: number;
  sampleRate?: number; // 16000 | 22050 | 44100 | 48000
  channels?: 1 | 2;
  normalizeVolume?: boolean;
  noiseReduction?: boolean;
  startTimeSec?: number;
  endTimeSec?: number;
}

export async function probeAudio(inputPath: string): Promise<AudioInfo> {
  if (!fs.existsSync(inputPath)) {
    throw new Error('Le fichier audio source est introuvable.');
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
  const audioStream = ((data.streams || []) as Array<Record<string, unknown>>).find(
    (s) => s.codec_type === 'audio'
  );
  if (!audioStream) {
    throw new Error('Aucune piste audio valide détectée dans ce fichier.');
  }
  const format = (data.format || {}) as Record<string, unknown>;

  return {
    durationSec: Math.round(Number(format.duration || audioStream.duration || 0) * 100) / 100,
    codec: String(audioStream.codec_name || 'inconnu'),
    sampleRate: Number(audioStream.sample_rate || 44100),
    channels: Number(audioStream.channels || 2),
    bitrateKbps: Math.round(Number(audioStream.bit_rate || format.bit_rate || 0) / 1000),
    sizeBytes: stat.size,
    format: String(format.format_name || path.extname(inputPath).replace('.', '')).split(',')[0],
  };
}

export async function processAudio(
  inputPath: string,
  outputPath: string,
  options: AudioProcessOptions,
  onProgress?: (percent: number, etaSec?: number) => void,
  signal?: AbortSignal
): Promise<AudioInfo> {
  const info = await probeAudio(inputPath);
  const start = options.startTimeSec && options.startTimeSec > 0 ? options.startTimeSec : undefined;
  const end = options.endTimeSec && options.endTimeSec > 0 ? options.endTimeSec : undefined;
  const expectedDur =
    end && start !== undefined
      ? Math.max(0.5, end - start)
      : end
      ? Math.max(0.5, end)
      : start
      ? Math.max(0.5, info.durationSec - start)
      : info.durationSec || 5;

  const args: string[] = [];
  if (start !== undefined) args.push('-ss', String(start));
  args.push('-i', inputPath);
  if (end !== undefined) args.push('-to', String(start !== undefined ? end - start : end));
  args.push('-vn');

  const filters: string[] = [];
  if (options.noiseReduction) {
    filters.push('highpass=f=80,lowpass=f=12000,afftdn=nf=-25');
  }
  if (options.normalizeVolume) {
    filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
  }
  if (filters.length > 0) {
    args.push('-af', filters.join(','));
  }

  if (options.sampleRate) {
    args.push('-ar', String(options.sampleRate));
  }
  if (options.channels) {
    args.push('-ac', String(options.channels));
  }

  const bitrate = `${options.bitrateKbps || 192}k`;
  const fmt = options.targetFormat;
  if (fmt === 'mp3') {
    args.push('-c:a', 'libmp3lame', '-b:a', bitrate);
  } else if (fmt === 'wav') {
    args.push('-c:a', 'pcm_s16le');
  } else if (fmt === 'aiff') {
    args.push('-f', 'aiff', '-c:a', 'pcm_s16be');
  } else if (fmt === 'flac') {
    args.push('-c:a', 'flac');
  } else if (fmt === 'aac') {
    args.push('-c:a', 'aac', '-b:a', bitrate);
  } else if (fmt === 'ogg') {
    args.push('-c:a', 'libvorbis', '-b:a', bitrate);
  } else {
    throw new Error(`Format audio non pris en charge : ${fmt}`);
  }

  args.push(outputPath);

  await runFfmpegWithProgress(args, expectedDur, onProgress, signal);
  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error('Le fichier audio exporté est vide ou invalide.');
  }

  return await probeAudio(outputPath);
}

export async function mergeAudioFiles(
  inputPaths: string[],
  outputPath: string,
  options: Pick<AudioProcessOptions, 'targetFormat' | 'bitrateKbps' | 'sampleRate' | 'channels'>,
  onProgress?: (percent: number, etaSec?: number) => void,
  signal?: AbortSignal
): Promise<AudioInfo> {
  if (inputPaths.length < 2) {
    throw new Error('Sélectionnez au moins 2 fichiers audio à fusionner.');
  }
  const infos = await Promise.all(inputPaths.map((p) => probeAudio(p)));
  const totalDuration = infos.reduce((sum, i) => sum + (i.durationSec || 0), 0);

  const args: string[] = [];
  for (const p of inputPaths) {
    args.push('-i', p);
  }

  const rate = options.sampleRate || 44100;
  const chLayout = options.channels === 1 ? 'mono' : 'stereo';
  const filterInputs = inputPaths.map((_, i) => `[${i}:a]aresample=${rate},aformat=channel_layouts=${chLayout}[a${i}]`);
  const concatTags = inputPaths.map((_, i) => `[a${i}]`).join('');
  filterInputs.push(`${concatTags}concat=n=${inputPaths.length}:v=0:a=1[outa]`);

  args.push('-filter_complex', filterInputs.join(';'), '-map', '[outa]');

  const bitrate = `${options.bitrateKbps || 192}k`;
  if (options.targetFormat === 'mp3') args.push('-c:a', 'libmp3lame', '-b:a', bitrate);
  else if (options.targetFormat === 'wav') args.push('-c:a', 'pcm_s16le');
  else if (options.targetFormat === 'aiff') args.push('-f', 'aiff', '-c:a', 'pcm_s16be');
  else if (options.targetFormat === 'flac') args.push('-c:a', 'flac');
  else if (options.targetFormat === 'aac') args.push('-c:a', 'aac', '-b:a', bitrate);
  else if (options.targetFormat === 'ogg') args.push('-c:a', 'libvorbis', '-b:a', bitrate);

  args.push(outputPath);

  await runFfmpegWithProgress(args, totalDuration || 10, onProgress, signal);
  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error('La fusion audio a échoué.');
  }

  return await probeAudio(outputPath);
}
