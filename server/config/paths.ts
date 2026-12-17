import fs from 'fs';
import path from 'path';

export interface AppPaths {
  rootDir: string;
  dataDir: string;
  uploadsDir: string;
  outputsDir: string;
  tempDir: string;
  modelsDir: string;
  whisperCacheDir: string;
  ttsCacheDir: string;
  dbPath: string;
}

export function resolveAppPaths(baseDataDir?: string): AppPaths {
  const rootDir = process.cwd();
  const dataDir = baseDataDir ? path.resolve(baseDataDir) : path.join(rootDir, 'data');
  const uploadsDir = path.join(dataDir, 'uploads');
  const outputsDir = path.join(dataDir, 'outputs');
  const tempDir = path.join(dataDir, 'temp');
  const modelsDir = process.env.EDUSWATT_MODELS_DIR
    ? path.resolve(process.env.EDUSWATT_MODELS_DIR)
    : path.join(rootDir, 'models');
  const whisperCacheDir = path.join(modelsDir, 'whisper');
  const ttsCacheDir = path.join(modelsDir, 'tts');
  const dbPath = path.join(dataDir, 'eduswatt-studio.sqlite');

  for (const dir of [dataDir, uploadsDir, outputsDir, tempDir, modelsDir, whisperCacheDir, ttsCacheDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  return {
    rootDir,
    dataDir,
    uploadsDir,
    outputsDir,
    tempDir,
    modelsDir,
    whisperCacheDir,
    ttsCacheDir,
    dbPath,
  };
}

/**
 * Sanitizes a user-provided filename while preserving French/Unicode accents and spaces.
 * Prevents path traversal, null bytes, and OS-forbidden characters.
 */
export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName || 'fichier');
  // Decode latin1 -> utf8 if multer encoded non-ASCII headers as latin1
  let decoded = base;
  try {
    if (/[\x80-\xff]/.test(base) && !/[^\x00-\xff]/.test(base)) {
      const candidate = Buffer.from(base, 'latin1').toString('utf8');
      if (!candidate.includes('\uFFFD')) {
        decoded = candidate;
      }
    }
  } catch {
    decoded = base;
  }

  const cleaned = decoded
    .replace(/[\x00-\x1f<>:"/\\|?*]/g, '_')
    .replace(/\.\.+/g, '.')
    .trim();

  return cleaned || 'fichier';
}

/**
 * Ensures a resolved path strictly stays inside one of the allowed base directories.
 */
export function assertSafeChildPath(targetPath: string, allowedDirs: string[]): string {
  const resolved = path.resolve(targetPath);
  const isAllowed = allowedDirs.some((dir) => {
    const base = path.resolve(dir);
    return resolved === base || resolved.startsWith(base + path.sep);
  });
  if (!isAllowed) {
    throw new Error('Accès au chemin refusé pour des raisons de sécurité.');
  }
  return resolved;
}

export function getDirectorySizeBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += getDirectorySizeBytes(full);
    } else if (entry.isFile()) {
      try {
        total += fs.statSync(full).size;
      } catch {
        // Ignore transient temp files
      }
    }
  }
  return total;
}

export function clearDirectoryContents(dirPath: string): { removedFiles: number; freedBytes: number } {
  if (!fs.existsSync(dirPath)) return { removedFiles: 0, freedBytes: 0 };
  let removedFiles = 0;
  let freedBytes = 0;

  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const sub = clearDirectoryContents(full);
      removedFiles += sub.removedFiles;
      freedBytes += sub.freedBytes;
      try {
        fs.rmdirSync(full);
      } catch {
        // Ignore if non-empty
      }
    } else {
      try {
        freedBytes += fs.statSync(full).size;
        fs.unlinkSync(full);
        removedFiles += 1;
      } catch {
        // Ignore locked file
      }
    }
  }
  return { removedFiles, freedBytes };
}
