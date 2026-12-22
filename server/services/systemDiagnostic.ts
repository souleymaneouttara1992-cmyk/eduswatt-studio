import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import sharp from 'sharp';
import { type AppPaths, getDirectorySizeBytes } from '../config/paths.ts';

const require = createRequire(import.meta.url);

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

export function resolveBinary(name: 'ffmpeg' | 'ffprobe' | 'gs'): string | null {
  const isWindows = process.platform === 'win32';
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;

  // 1. Check binaries explicitly bundled in Electron resources.
  if (resourcesPath) {
    const bundledNames = name === 'gs' && isWindows
      ? ['gs.exe', 'gswin64c.exe', 'gswin32c.exe']
      : [`${name}${isWindows ? '.exe' : ''}`];
    for (const binaryName of bundledNames) {
      const candidate = path.join(resourcesPath, 'bin', binaryName);
      if (fs.existsSync(candidate)) return candidate;
    }
  }

  // 2. Resolve system binaries. Ghostscript uses gswin64c.exe / gswin32c.exe
  // on Windows rather than the Unix command name `gs`.
  const commandNames = name === 'gs' && isWindows
    ? ['gswin64c.exe', 'gswin32c.exe', 'gs.exe']
    : [isWindows ? `${name}.exe` : name, name];
  const command = isWindows ? 'where' : 'which';
  for (const commandName of commandNames) {
    try {
      const out = execFileSync(command, [commandName], { encoding: 'utf8', timeout: 3000 }).trim();
      const candidate = out.split(/\r?\n/).find((line) => line.trim());
      if (candidate && fs.existsSync(candidate.trim())) return candidate.trim();
    } catch {
      // Try the next platform-specific executable name.
    }
  }

  // 3. Check npm static packages
  if (name === 'ffmpeg') {
    try {
      const ffmpegStatic = require('ffmpeg-static') as string | null;
      if (ffmpegStatic && fs.existsSync(ffmpegStatic)) return ffmpegStatic;
    } catch {
      // Ignore
    }
  }
  if (name === 'ffprobe') {
    try {
      const ffprobeStatic = require('ffprobe-static') as { path?: string } | null;
      if (ffprobeStatic?.path && fs.existsSync(ffprobeStatic.path)) return ffprobeStatic.path;
    } catch {
      // Ignore
    }
  }

  return null;
}

export function getTesseractLangDir(code: string): string | null {
  try {
    const pkg = require(`@tesseract.js-data/${code}`) as { langPath?: string };
    if (pkg?.langPath && fs.existsSync(pkg.langPath)) {
      return pkg.langPath;
    }
  } catch {
    // Ignore
  }
  return null;
}

export function isWhisperModelInstalled(whisperCacheDir: string, repoId: string): boolean {
  const parts = repoId.split('/');
  const modelDir = path.join(whisperCacheDir, ...parts);
  const onnxDir = path.join(modelDir, 'onnx');
  return fs.existsSync(path.join(modelDir, 'config.json')) && fs.existsSync(onnxDir) && fs.readdirSync(onnxDir).length > 0;
}

export function getSystemDiagnostic(paths: AppPaths): SystemDiagnostic {
  const ffmpegBin = resolveBinary('ffmpeg');
  const ffprobeBin = resolveBinary('ffprobe');
  const gsBin = resolveBinary('gs');

  let ffmpegVersion = 'Non détecté';
  if (ffmpegBin) {
    try {
      const line = execFileSync(ffmpegBin, ['-version'], { encoding: 'utf8', timeout: 3000 }).split('\n')[0];
      const match = line.match(/ffmpeg version ([^\s]+)/);
      ffmpegVersion = match ? match[1] : 'Installé';
    } catch {
      ffmpegVersion = 'Installé';
    }
  }

  let gsVersion = 'Non détecté';
  if (gsBin) {
    try {
      gsVersion = execFileSync(gsBin, ['--version'], { encoding: 'utf8', timeout: 3000 }).trim();
    } catch {
      gsVersion = 'Installé';
    }
  }

  const ocrLanguages = [
    { code: 'fra', name: 'Français', installed: Boolean(getTesseractLangDir('fra')) },
    { code: 'eng', name: 'Anglais', installed: Boolean(getTesseractLangDir('eng')) },
    { code: 'ara', name: 'Arabe', installed: Boolean(getTesseractLangDir('ara')) },
  ];

  const whisperModels: WhisperModelStatus[] = [
    {
      id: 'tiny',
      repoId: 'Xenova/whisper-tiny',
      label: 'Compact (Whisper Tiny Q8)',
      ramRecommendation: '4 Go RAM min.',
      sizeLabel: '~42 Mo',
      installed: isWhisperModelInstalled(paths.whisperCacheDir, 'Xenova/whisper-tiny'),
      localPath: path.join(paths.whisperCacheDir, 'Xenova', 'whisper-tiny'),
    },
    {
      id: 'base',
      repoId: 'Xenova/whisper-base',
      label: 'Intermédiaire (Whisper Base Q8)',
      ramRecommendation: '6 Go RAM min.',
      sizeLabel: '~78 Mo',
      installed: isWhisperModelInstalled(paths.whisperCacheDir, 'Xenova/whisper-base'),
      localPath: path.join(paths.whisperCacheDir, 'Xenova', 'whisper-base'),
    },
    {
      id: 'small',
      repoId: 'Xenova/whisper-small',
      label: 'Performant (Whisper Small Q8)',
      ramRecommendation: '8 Go RAM min.',
      sizeLabel: '~250 Mo',
      installed: isWhisperModelInstalled(paths.whisperCacheDir, 'Xenova/whisper-small'),
      localPath: path.join(paths.whisperCacheDir, 'Xenova', 'whisper-small'),
    },
  ];

  const engines: EngineStatus[] = [
    {
      id: 'ffmpeg',
      name: 'FFmpeg & FFprobe',
      ready: Boolean(ffmpegBin && ffprobeBin),
      version: ffmpegVersion,
      details: ffmpegBin ? `Binaire local : ${ffmpegBin}` : 'Binaire FFmpeg introuvable',
    },
    {
      id: 'sharp',
      name: 'Sharp / libvips',
      ready: Boolean(sharp.versions?.sharp),
      version: `${sharp.versions.sharp} (libvips ${sharp.versions.vips})`,
      details: 'Traitement haute précision PNG, JPEG, WEBP, TIFF, AVIF',
    },
    {
      id: 'tesseract',
      name: 'Tesseract OCR local',
      ready: ocrLanguages.some((l) => l.installed),
      version: 'WASM local',
      details: `Langues locales : ${ocrLanguages.filter((l) => l.installed).map((l) => l.code.toUpperCase()).join(', ') || 'Aucune'}`,
    },
    {
      id: 'whisper',
      name: 'Whisper ONNX local',
      ready: whisperModels.some((m) => m.installed),
      version: 'Transformers ONNX',
      details: `${whisperModels.filter((m) => m.installed).length}/3 modèles locaux installés`,
    },
    {
      id: 'tts',
      name: 'Synthèse vocale & AIFF',
      ready: Boolean(ffmpegBin) || isWhisperModelInstalled(paths.ttsCacheDir, 'Xenova/mms-tts-fra'),
      version: 'MMS-TTS + Flite',
      details: isWhisperModelInstalled(paths.ttsCacheDir, 'Xenova/mms-tts-fra')
        ? 'Voix françaises (MMS-TTS) & anglaises (Flite) prêtes'
        : 'Voix FFmpeg Flite prêtes (modèle FR téléchargeable)',
    },
    {
      id: 'ghostscript',
      name: 'Ghostscript & PDF.js',
      ready: Boolean(gsBin),
      version: gsVersion,
      details: gsBin ? 'Rendu PDF vers image & OCR numérisé prêts' : 'Extraction texte PDF active ; rendu scan limité',
    },
    {
      id: 'sqlite',
      name: 'SQLite local',
      ready: fs.existsSync(paths.dbPath),
      version: 'Intégré',
      details: `Base locale : ${path.basename(paths.dbPath)}`,
    },
  ];

  const totalMemoryMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeMemoryMb = Math.round(os.freemem() / (1024 * 1024));
  let freeDiskMb = 0;
  try {
    const stat = fs.statfsSync(paths.dataDir);
    freeDiskMb = Math.round((Number(stat.bavail) * Number(stat.bsize)) / (1024 * 1024));
  } catch {
    freeDiskMb = 0;
  }

  return {
    offlineReady: engines.every((e) => e.ready),
    engines,
    ocrLanguages,
    whisperModels,
    resources: {
      platform: os.platform(),
      arch: os.arch(),
      cpuCount: os.cpus().length,
      totalMemoryMb,
      freeMemoryMb,
      lowMemoryWarning: freeMemoryMb < 700,
      tempSizeBytes: getDirectorySizeBytes(paths.tempDir),
      outputsSizeBytes: getDirectorySizeBytes(paths.outputsDir),
      uploadsSizeBytes: getDirectorySizeBytes(paths.uploadsDir),
      freeDiskMb,
    },
  };
}
