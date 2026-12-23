import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { probeAudio, type AudioInfo } from './audioEngine.ts';
import { resolveBinary } from './systemDiagnostic.ts';
import { unloadWhisperModel } from './transcriptionEngine.ts';

const execFileAsync = promisify(execFile);

/**
 * Escape an absolute path for FFmpeg's filtergraph parser.
 * Windows drive separators and backslashes must not be interpreted as
 * filter option delimiters or escape sequences. Forward slashes are valid
 * in Windows paths and make the resulting filter expression portable.
 */
export function escapeFfmpegFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
}

export type TtsVoiceId =
  | 'fr-naturelle'
  | 'fr-grave'
  | 'fr-claire'
  | 'fr-narrateur'
  | 'en-slt'
  | 'en-rms'
  | 'en-awb'
  | 'en-kal16';

export interface TtsVoiceProfile {
  id: TtsVoiceId;
  label: string;
  language: 'fr' | 'en';
  engine: 'mms-tts-fra' | 'ffmpeg-flite';
  description: string;
}

export const TTS_VOICES: TtsVoiceProfile[] = [
  {
    id: 'fr-naturelle',
    label: 'Français — Voix naturelle (Standard)',
    language: 'fr',
    engine: 'mms-tts-fra',
    description: 'Voix neuronale française locale claire et équilibrée',
  },
  {
    id: 'fr-grave',
    label: 'Français — Voix grave (Masculine)',
    language: 'fr',
    engine: 'mms-tts-fra',
    description: 'Timbre abaissé chaleureux pour narration ou cours',
  },
  {
    id: 'fr-claire',
    label: 'Français — Voix claire (Aiguë)',
    language: 'fr',
    engine: 'mms-tts-fra',
    description: 'Timbre rehaussé dynamique et très intelligible',
  },
  {
    id: 'fr-narrateur',
    label: 'Français — Narrateur posé',
    language: 'fr',
    engine: 'mms-tts-fra',
    description: 'Débit légèrement ralenti et égalisation studio',
  },
  {
    id: 'en-slt',
    label: 'Anglais (US) — Voix féminine (SLT)',
    language: 'en',
    engine: 'ffmpeg-flite',
    description: 'Voix synthétique anglaise féminine haute clarté',
  },
  {
    id: 'en-rms',
    label: 'Anglais (US) — Voix masculine (RMS)',
    language: 'en',
    engine: 'ffmpeg-flite',
    description: 'Voix synthétique anglaise masculine grave',
  },
  {
    id: 'en-awb',
    label: 'Anglais (Écosse) — Voix masculine (AWB)',
    language: 'en',
    engine: 'ffmpeg-flite',
    description: 'Voix anglaise expressive à accent écossais',
  },
  {
    id: 'en-kal16',
    label: 'Anglais (US) — Voix studio (KAL16)',
    language: 'en',
    engine: 'ffmpeg-flite',
    description: 'Voix anglaise standard 16 kHz',
  },
];

export interface TtsSegmentInput {
  text: string;
  voiceId: TtsVoiceId;
  speed?: number; // 0.75 .. 1.35
}

// Keep at most ONE TTS ONNX pipeline in memory (8 GB RAM discipline)
let cachedFrTts: unknown | null = null;

async function getFrenchTtsPipeline(ttsCacheDir: string) {
  if (cachedFrTts) return cachedFrTts;
  // Unload Whisper first so we never keep two AI models simultaneously in RAM
  await unloadWhisperModel();

  const { pipeline, env } = await import('@huggingface/transformers');
  env.cacheDir = ttsCacheDir;
  env.allowLocalModels = true;
  env.allowRemoteModels = true; // Uses local cache when already present

  const modelDir = path.join(ttsCacheDir, 'Xenova', 'mms-tts-fra');
  const hasLocal = fs.existsSync(path.join(modelDir, 'config.json'));

  cachedFrTts = await pipeline('text-to-speech', 'Xenova/mms-tts-fra', {
    dtype: 'q8',
    ...(hasLocal ? { local_files_only: true } : {}),
  });
  return cachedFrTts;
}

function writeFloat32Wav(samples: Float32Array, sampleRate: number, wavPath: string): void {
  const numSamples = samples.length;
  const dataSize = numSamples * 2; // 16-bit PCM
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  buffer.writeUInt16LE(2, 32); // Block align
  buffer.writeUInt16LE(16, 34); // Bits per sample
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(wavPath, buffer);
}

async function synthesizeSingleSegmentToWav(
  segment: TtsSegmentInput,
  outWavPath: string,
  tempDir: string,
  ttsCacheDir: string
): Promise<void> {
  const cleanText = (segment.text || '').trim();
  if (!cleanText) {
    throw new Error('Le texte à synthétiser ne peut pas être vide.');
  }

  const ffmpeg = resolveBinary('ffmpeg');
  if (!ffmpeg) {
    throw new Error('FFmpeg est requis pour générer la voix.');
  }

  const voice = TTS_VOICES.find((v) => v.id === segment.voiceId) || TTS_VOICES[0];
  const rawWavPath = path.join(tempDir, `tts_raw_${Date.now()}_${Math.random().toString(36).slice(2)}.wav`);
  const textFilePath = path.join(tempDir, `tts_txt_${Date.now()}_${Math.random().toString(36).slice(2)}.txt`);

  try {
    let pitchFactor = 1.0;
    let speedFactor = Math.max(0.7, Math.min(1.4, Number(segment.speed || 1.0)));

    if (voice.engine === 'mms-tts-fra') {
      const tts = (await getFrenchTtsPipeline(ttsCacheDir)) as (
        text: string
      ) => Promise<{ audio: Float32Array; sampling_rate: number }>;
      const result = await tts(cleanText);
      writeFloat32Wav(result.audio, result.sampling_rate || 16000, rawWavPath);

      if (voice.id === 'fr-grave') pitchFactor = 0.84;
      else if (voice.id === 'fr-claire') pitchFactor = 1.16;
      else if (voice.id === 'fr-narrateur') {
        pitchFactor = 0.95;
        speedFactor = speedFactor * 0.9;
      }
    } else {
      // Windows ffmpeg-static builds commonly omit libflite. Use the built-in
      // Windows SAPI voice engine there; retain FFmpeg/Flite on other platforms.
      fs.writeFileSync(textFilePath, cleanText, 'utf8');
      if (process.platform === 'win32') {
        const powershell = path.join(
          process.env.SystemRoot || 'C:/Windows',
          'System32',
          'WindowsPowerShell',
          'v1.0',
          'powershell.exe'
        );
        const scriptPath = path.join(tempDir, `tts_sapi_${Date.now()}_${Math.random().toString(36).slice(2)}.ps1`);
        const sapiVoice = voice.id === 'en-awb' ? 'en-GB' : 'en-US';
        const sapiGender = voice.id === 'en-rms' || voice.id === 'en-awb' ? 'Male' : 'Female';
        const script = [
          'param([string]$TextPath, [string]$OutputPath, [string]$Culture, [string]$Gender)',
          '$ErrorActionPreference = "Stop"',
          'Add-Type -AssemblyName System.Speech',
          '$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer',
          'try {',
          '  $synth.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::$Gender, [System.Speech.Synthesis.VoiceAge]::Adult, 0, [System.Globalization.CultureInfo]::GetCultureInfo($Culture))',
          '} catch { }',
          '$synth.SetOutputToWaveFile($OutputPath)',
          '$synth.Speak([System.IO.File]::ReadAllText($TextPath, [System.Text.Encoding]::UTF8))',
          '$synth.SetOutputToNull()',
          '$synth.Dispose()',
        ].join('\r\n');
        try {
          fs.writeFileSync(scriptPath, script, 'utf8');
          await execFileAsync(powershell, [
            '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
            '-File', scriptPath, textFilePath, rawWavPath, sapiVoice, sapiGender,
          ], { windowsHide: true, timeout: 120000 });
        } finally {
          if (fs.existsSync(scriptPath)) fs.unlinkSync(scriptPath);
        }
      } else {
        // FFmpeg libflite fallback for platforms where that filter is available.
        const fliteVoice = voice.id.replace('en-', '');
        await execFileAsync(ffmpeg, [
          '-y',
          '-f', 'lavfi',
          '-i', `flite=textfile='${escapeFfmpegFilterPath(textFilePath)}':voice=${fliteVoice}`,
          '-ar', '44100',
          '-ac', '1',
          rawWavPath,
        ]);
      }
    }

    // Apply pitch shift (asetrate + aresample) + tempo + loudness normalization -> standardized 44.1 kHz stereo WAV
    const filters: string[] = [];
    if (Math.abs(pitchFactor - 1.0) > 0.01) {
      const targetSr = Math.round(44100 * pitchFactor);
      const tempoComp = Math.max(0.5, Math.min(2.0, 1 / pitchFactor));
      filters.push(`asetrate=${targetSr},aresample=44100,atempo=${tempoComp.toFixed(3)}`);
    } else {
      filters.push('aresample=44100');
    }

    if (Math.abs(speedFactor - 1.0) > 0.02) {
      filters.push(`atempo=${Math.max(0.5, Math.min(2.0, speedFactor)).toFixed(3)}`);
    }
    filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');

    await execFileAsync(ffmpeg, [
      '-y',
      '-i', rawWavPath,
      '-af', filters.join(','),
      '-ar', '44100',
      '-ac', '2',
      '-c:a', 'pcm_s16le',
      outWavPath,
    ]);
  } finally {
    if (fs.existsSync(rawWavPath)) fs.unlinkSync(rawWavPath);
    if (fs.existsSync(textFilePath)) fs.unlinkSync(textFilePath);
  }
}

export async function synthesizeMultiVoiceAudio(
  segments: TtsSegmentInput[],
  options: {
    outputFormat: 'aiff' | 'wav' | 'mp3' | 'flac' | 'ogg';
    outputPath: string;
    previewWavPath: string;
    sampleRate?: number;
    tempDir: string;
    ttsCacheDir: string;
  }
): Promise<{ info: AudioInfo; previewUrlFilename: string }> {
  const validSegments = segments.filter((s) => s.text && s.text.trim().length > 0);
  if (validSegments.length === 0) {
    throw new Error('Veuillez saisir au moins un texte à transformer en voix.');
  }

  const ffmpeg = resolveBinary('ffmpeg');
  if (!ffmpeg) {
    throw new Error('FFmpeg est requis pour exporter la synthèse vocale.');
  }

  const segmentWavs: string[] = [];
  const silenceWav = path.join(options.tempDir, `tts_silence_${Date.now()}.wav`);

  try {
    // Generate each segment with its chosen voice
    for (let i = 0; i < validSegments.length; i++) {
      const segWav = path.join(options.tempDir, `tts_seg_${Date.now()}_${i}.wav`);
      await synthesizeSingleSegmentToWav(
        validSegments[i],
        segWav,
        options.tempDir,
        options.ttsCacheDir
      );
      segmentWavs.push(segWav);
    }

    // Build combined preview WAV (with 0.35s pause between multi-voice blocks)
    if (segmentWavs.length === 1) {
      fs.copyFileSync(segmentWavs[0], options.previewWavPath);
    } else {
      await execFileAsync(ffmpeg, [
        '-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', '0.35', '-c:a', 'pcm_s16le', silenceWav,
      ]);

      const args: string[] = [];
      const concatSequence: string[] = [];
      let inputIdx = 0;
      for (let i = 0; i < segmentWavs.length; i++) {
        args.push('-i', segmentWavs[i]);
        concatSequence.push(`[${inputIdx}:a]`);
        inputIdx++;
        if (i < segmentWavs.length - 1) {
          args.push('-i', silenceWav);
          concatSequence.push(`[${inputIdx}:a]`);
          inputIdx++;
        }
      }
      args.push(
        '-filter_complex',
        `${concatSequence.join('')}concat=n=${concatSequence.length}:v=0:a=1[outa]`,
        '-map', '[outa]',
        '-c:a', 'pcm_s16le',
        options.previewWavPath
      );
      await execFileAsync(ffmpeg, args);
    }

    // Export final requested format (AIFF default, or WAV/MP3/FLAC/OGG)
    const rate = options.sampleRate || 44100;
    const exportArgs = ['-y', '-i', options.previewWavPath, '-ar', String(rate), '-ac', '2'];
    if (options.outputFormat === 'aiff') {
      exportArgs.push('-f', 'aiff', '-c:a', 'pcm_s16be');
    } else if (options.outputFormat === 'wav') {
      exportArgs.push('-c:a', 'pcm_s16le');
    } else if (options.outputFormat === 'mp3') {
      exportArgs.push('-c:a', 'libmp3lame', '-b:a', '192k');
    } else if (options.outputFormat === 'flac') {
      exportArgs.push('-c:a', 'flac');
    } else if (options.outputFormat === 'ogg') {
      exportArgs.push('-c:a', 'libvorbis', '-b:a', '192k');
    }
    exportArgs.push(options.outputPath);

    await execFileAsync(ffmpeg, exportArgs);

    if (!fs.existsSync(options.outputPath) || fs.statSync(options.outputPath).size === 0) {
      throw new Error('Le fichier vocal exporté est vide.');
    }

    const info = await probeAudio(options.outputPath);
    return {
      info,
      previewUrlFilename: path.basename(options.previewWavPath),
    };
  } finally {
    for (const f of segmentWavs) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
    if (fs.existsSync(silenceWav)) fs.unlinkSync(silenceWav);
  }
}
