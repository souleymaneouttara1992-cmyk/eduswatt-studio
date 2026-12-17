import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import { getTesseractLangDir, resolveBinary } from './systemDiagnostic.ts';

const execFileAsync = promisify(execFile);

export interface ImageInfo {
  width: number;
  height: number;
  format: string;
  sizeBytes: number;
  hasAlpha: boolean;
  channels: number;
  space: string;
  hasExif: boolean;
}

export interface ImageProcessOptions {
  targetFormat: 'png' | 'jpg' | 'jpeg' | 'webp' | 'bmp' | 'tiff' | 'avif' | 'gif';
  quality?: number;
  width?: number;
  height?: number;
  scalePercent?: number;
  keepAspectRatio?: boolean;
  crop?: { left: number; top: number; width: number; height: number };
  rotate?: number;
  flipVertical?: boolean;
  flipHorizontal?: boolean;
  brightness?: number; // 0.5 .. 2.0 (1.0 = neutral)
  contrast?: number;   // 0.5 .. 2.0 (1.0 = neutral)
  sharpen?: number;    // 0 .. 5 (0 = off)
  keepMetadata?: boolean;
  flattenBackground?: string;
}

export interface OcrResult {
  text: string;
  confidence: number;
  languages: string[];
  lineCount: number;
  wordCount: number;
  detectedOrientationDeg?: number;
  outputPath?: string;
  outputFilename?: string;
}

export async function inspectImage(inputPath: string): Promise<ImageInfo> {
  if (!fs.existsSync(inputPath)) {
    throw new Error('Le fichier image source est introuvable.');
  }
  const stat = fs.statSync(inputPath);
  const ext = path.extname(inputPath).toLowerCase();

  // Sharp doesn't natively decode BMP in all builds; convert BMP via FFmpeg if needed
  if (ext === '.bmp') {
    const ffprobe = resolveBinary('ffprobe');
    if (ffprobe) {
      const { stdout } = await execFileAsync(ffprobe, [
        '-v', 'quiet', '-print_format', 'json', '-show_streams', inputPath,
      ]);
      const parsed = JSON.parse(stdout);
      const stream = parsed.streams?.[0] || {};
      return {
        width: Number(stream.width || 0),
        height: Number(stream.height || 0),
        format: 'bmp',
        sizeBytes: stat.size,
        hasAlpha: false,
        channels: 3,
        space: 'srgb',
        hasExif: false,
      };
    }
  }

  try {
    const meta = await sharp(inputPath).metadata();
    return {
      width: meta.width || 0,
      height: meta.height || 0,
      format: meta.format || ext.replace('.', ''),
      sizeBytes: stat.size,
      hasAlpha: Boolean(meta.hasAlpha),
      channels: meta.channels || 3,
      space: meta.space || 'srgb',
      hasExif: Boolean(meta.exif),
    };
  } catch (err) {
    throw new Error(`Impossible de lire l'image : ${(err as Error).message}`);
  }
}

export async function processImage(
  inputPath: string,
  outputPath: string,
  options: ImageProcessOptions,
  tempDir: string
): Promise<ImageInfo> {
  if (!fs.existsSync(inputPath)) {
    throw new Error('Le fichier image source est introuvable.');
  }

  const ext = path.extname(inputPath).toLowerCase();
  let workingInput = inputPath;
  let tempDecodedBmp: string | null = null;

  try {
    // Decode BMP to temporary PNG via FFmpeg so Sharp can run full pipeline
    if (ext === '.bmp') {
      const ffmpeg = resolveBinary('ffmpeg');
      if (!ffmpeg) {
        throw new Error('FFmpeg est requis pour décoder le format BMP.');
      }
      tempDecodedBmp = path.join(tempDir, `bmp_in_${Date.now()}_${Math.random().toString(36).slice(2)}.png`);
      await execFileAsync(ffmpeg, ['-y', '-i', inputPath, tempDecodedBmp]);
      workingInput = tempDecodedBmp;
    }

    let pipeline = sharp(workingInput, { failOn: 'error' }).rotate(); // auto-orient EXIF first
    const baseMeta = await sharp(workingInput).metadata();
    const origW = baseMeta.width || 1;
    const origH = baseMeta.height || 1;

    if (options.crop && options.crop.width > 0 && options.crop.height > 0) {
      const left = Math.max(0, Math.min(origW - 1, Math.round(options.crop.left)));
      const top = Math.max(0, Math.min(origH - 1, Math.round(options.crop.top)));
      const width = Math.max(1, Math.min(origW - left, Math.round(options.crop.width)));
      const height = Math.max(1, Math.min(origH - top, Math.round(options.crop.height)));
      pipeline = pipeline.extract({ left, top, width, height });
    }

    if (options.rotate && options.rotate !== 0) {
      pipeline = pipeline.rotate(options.rotate, { background: { r: 255, g: 255, b: 255, alpha: 0 } });
    }
    if (options.flipVertical) {
      pipeline = pipeline.flip();
    }
    if (options.flipHorizontal) {
      pipeline = pipeline.flop();
    }

    // Resizing (percentage or explicit pixels)
    let targetW = options.width && options.width > 0 ? Math.round(options.width) : undefined;
    let targetH = options.height && options.height > 0 ? Math.round(options.height) : undefined;
    if (options.scalePercent && options.scalePercent > 0 && options.scalePercent !== 100) {
      const factor = options.scalePercent / 100;
      targetW = Math.max(1, Math.round(origW * factor));
      targetH = Math.max(1, Math.round(origH * factor));
    }

    if (targetW || targetH) {
      pipeline = pipeline.resize({
        width: targetW,
        height: targetH,
        fit: options.keepAspectRatio === false ? 'fill' : 'inside',
        withoutEnlargement: false,
      });
    }

    // Brightness / Contrast / Sharpen
    if (options.brightness && Math.abs(options.brightness - 1) > 0.01) {
      pipeline = pipeline.modulate({ brightness: Math.max(0.2, Math.min(3.0, options.brightness)) });
    }
    if (options.contrast && Math.abs(options.contrast - 1) > 0.01) {
      const c = Math.max(0.2, Math.min(3.0, options.contrast));
      const intercept = 128 * (1 - c);
      pipeline = pipeline.linear(c, intercept);
    }
    if (options.sharpen && options.sharpen > 0) {
      pipeline = pipeline.sharpen({ sigma: Math.min(5, Math.max(0.3, options.sharpen)) });
    }

    if (options.keepMetadata) {
      pipeline = pipeline.withMetadata();
    }

    const quality = Math.min(100, Math.max(10, Math.round(options.quality ?? 85)));
    const fmt = options.targetFormat;

    if (fmt === 'jpg' || fmt === 'jpeg') {
      pipeline = pipeline.flatten({ background: options.flattenBackground || '#ffffff' }).jpeg({
        quality,
        mozjpeg: true,
      });
    } else if (fmt === 'png') {
      const compressionLevel = Math.round(((100 - quality) / 100) * 9);
      pipeline = pipeline.png({ compressionLevel, adaptiveFiltering: true });
    } else if (fmt === 'webp') {
      pipeline = pipeline.webp({ quality });
    } else if (fmt === 'tiff') {
      pipeline = pipeline.tiff({ quality });
    } else if (fmt === 'avif') {
      pipeline = pipeline.avif({ quality });
    } else if (fmt === 'gif') {
      pipeline = pipeline.gif();
    } else if (fmt === 'bmp') {
      // Write temp PNG then encode BMP via FFmpeg
      const ffmpeg = resolveBinary('ffmpeg');
      if (!ffmpeg) {
        throw new Error('FFmpeg est requis pour exporter au format BMP.');
      }
      const tempOutPng = path.join(tempDir, `bmp_out_${Date.now()}_${Math.random().toString(36).slice(2)}.png`);
      await pipeline.png().toFile(tempOutPng);
      try {
        await execFileAsync(ffmpeg, ['-y', '-i', tempOutPng, outputPath]);
      } finally {
        if (fs.existsSync(tempOutPng)) fs.unlinkSync(tempOutPng);
      }
      if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
        throw new Error('La conversion BMP a produit un fichier vide.');
      }
      return await inspectImage(outputPath);
    } else {
      throw new Error(`Format image non pris en charge : ${fmt}`);
    }

    await pipeline.toFile(outputPath);

    if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
      throw new Error("Le fichier image de sortie n'a pas pu être généré.");
    }

    return await inspectImage(outputPath);
  } finally {
    if (tempDecodedBmp && fs.existsSync(tempDecodedBmp)) {
      try {
        fs.unlinkSync(tempDecodedBmp);
      } catch {
        // Ignore cleanup failure
      }
    }
  }
}

export async function runLocalOcr(
  inputPath: string,
  options: {
    languages: string[];
    autoOrient?: boolean;
    exportFormat?: 'txt' | 'docx';
    outputPath?: string;
    tempDir: string;
  }
): Promise<OcrResult> {
  if (!fs.existsSync(inputPath)) {
    throw new Error("Le document image pour l'OCR est introuvable.");
  }

  const requestedLangs = (options.languages?.length ? options.languages : ['fra']).filter((code) =>
    Boolean(getTesseractLangDir(code))
  );
  if (requestedLangs.length === 0) {
    throw new Error('Aucun modèle de langue OCR local (fra, eng, ara) n’est disponible.');
  }

  // Preprocess image with Sharp: auto-rotate EXIF, grayscale + gentle sharpen for higher OCR accuracy
  const prepPath = path.join(options.tempDir, `ocr_prep_${Date.now()}_${Math.random().toString(36).slice(2)}.png`);
  try {
    let prep = sharp(inputPath).rotate().grayscale().normalize();
    if (options.autoOrient) {
      prep = prep.sharpen({ sigma: 1.0 });
    }
    await prep.png().toFile(prepPath);

    // Tesseract.js reads offline traineddata directly from local @tesseract.js-data/<lang>
    const primaryLang = requestedLangs[0];
    const langDir = getTesseractLangDir(primaryLang)!;

    // Copy all requested .traineddata.gz into a single temp dir so multi-lang (e.g. fra+eng) works 100% offline
    const mergedLangDir = path.join(options.tempDir, `tess_langs_${Date.now()}`);
    fs.mkdirSync(mergedLangDir, { recursive: true });
    for (const code of requestedLangs) {
      const dir = getTesseractLangDir(code) || langDir;
      const gzFile = path.join(dir, `${code}.traineddata.gz`);
      if (fs.existsSync(gzFile)) {
        fs.copyFileSync(gzFile, path.join(mergedLangDir, `${code}.traineddata.gz`));
      }
    }

    const worker = await createWorker(requestedLangs.join('+'), 1, {
      langPath: mergedLangDir,
      cachePath: mergedLangDir,
      gzip: true,
    });

    try {
      const { data } = await worker.recognize(prepPath);
      const text = (data.text || '').trim();
      const confidence = Math.round(data.confidence || 0);
      const lines = text ? text.split(/\r?\n/).filter((l) => l.trim().length > 0) : [];
      const words = text ? text.split(/\s+/).filter(Boolean) : [];

      if (options.outputPath) {
        if (options.exportFormat === 'docx') {
          const doc = new Document({
            sections: [
              {
                children: (text ? text.split(/\r?\n/) : ['(Aucun texte détecté)']).map(
                  (line) =>
                    new Paragraph({
                      children: [new TextRun({ text: line, size: 22 })],
                    })
                ),
              },
            ],
          });
          const buf = await Packer.toBuffer(doc);
          fs.writeFileSync(options.outputPath, buf);
        } else {
          fs.writeFileSync(options.outputPath, text, 'utf8');
        }
      }

      return {
        text,
        confidence,
        languages: requestedLangs,
        lineCount: lines.length,
        wordCount: words.length,
        outputPath: options.outputPath,
        outputFilename: options.outputPath ? path.basename(options.outputPath) : undefined,
      };
    } finally {
      await worker.terminate();
      fs.rmSync(mergedLangDir, { recursive: true, force: true });
    }
  } finally {
    if (fs.existsSync(prepPath)) {
      try {
        fs.unlinkSync(prepPath);
      } catch {
        // Ignore
      }
    }
  }
}
