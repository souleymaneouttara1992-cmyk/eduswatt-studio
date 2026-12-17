import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import mammoth from 'mammoth';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { runLocalOcr } from './imageEngine.ts';
import { resolveBinary } from './systemDiagnostic.ts';

const execFileAsync = promisify(execFile);

export interface PdfInspectionResult {
  pageCount: number;
  hasSelectableText: boolean;
  isScannedLikely: boolean;
  extractedPreview: string;
  characterCount: number;
}

export async function inspectPdf(inputPath: string): Promise<PdfInspectionResult> {
  if (!fs.existsSync(inputPath)) {
    throw new Error('Le fichier PDF source est introuvable.');
  }

  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(fs.readFileSync(inputPath));
  const loadingTask = pdfjs.getDocument({ data, verbosity: 0 });
  const pdfDoc = await loadingTask.promise;

  let fullText = '';
  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .trim();
    if (pageText) {
      fullText += (fullText ? '\n\n' : '') + pageText;
    }
  }

  const trimmed = fullText.trim();
  const hasSelectableText = trimmed.length >= 20;

  return {
    pageCount: pdfDoc.numPages,
    hasSelectableText,
    isScannedLikely: !hasSelectableText,
    extractedPreview: trimmed.slice(0, 800),
    characterCount: trimmed.length,
  };
}

export async function pdfToImages(
  inputPath: string,
  outputDir: string,
  baseName: string,
  format: 'png' | 'jpg',
  dpi = 150
): Promise<Array<{ filename: string; path: string; sizeBytes: number }>> {
  if (!fs.existsSync(inputPath)) {
    throw new Error('Le fichier PDF source est introuvable.');
  }
  const gs = resolveBinary('gs');
  if (!gs) {
    throw new Error('Ghostscript (gs) est requis pour convertir un PDF en images.');
  }

  const safePrefix = `${baseName.replace(/\.pdf$/i, '')}_${Date.now()}`;
  const outPattern = path.join(outputDir, `${safePrefix}_page_%03d.${format}`);
  const device = format === 'png' ? 'png16m' : 'jpeg';
  const clampedDpi = Math.min(300, Math.max(72, dpi));

  await execFileAsync(gs, [
    '-dSAFER',
    '-dBATCH',
    '-dNOPAUSE',
    `-sDEVICE=${device}`,
    `-r${clampedDpi}`,
    `-sOutputFile=${outPattern}`,
    inputPath,
  ]);

  const files = fs
    .readdirSync(outputDir)
    .filter((f) => f.startsWith(`${safePrefix}_page_`) && f.endsWith(`.${format}`))
    .sort();

  if (files.length === 0) {
    throw new Error("Aucune page n'a pu être exportée depuis ce PDF.");
  }

  return files.map((filename) => {
    const fullPath = path.join(outputDir, filename);
    return {
      filename,
      path: fullPath,
      sizeBytes: fs.statSync(fullPath).size,
    };
  });
}

export async function imagesToPdf(
  imagePaths: string[],
  outputPath: string,
  tempDir: string
): Promise<{ pageCount: number; sizeBytes: number }> {
  if (!imagePaths.length) {
    throw new Error('Sélectionnez au moins une image à convertir en PDF.');
  }

  const pdfDoc = await PDFDocument.create();
  for (const imgPath of imagePaths) {
    if (!fs.existsSync(imgPath)) {
      throw new Error(`Fichier image introuvable : ${path.basename(imgPath)}`);
    }

    // Normalize any image (webp, tiff, bmp, png, jpg) into PNG/JPG bytes via Sharp
    const meta = await sharp(imgPath).metadata().catch(() => null);
    let embedded;
    if (meta?.format === 'jpeg') {
      const bytes = await sharp(imgPath).rotate().jpeg({ quality: 92 }).toBuffer();
      embedded = await pdfDoc.embedJpg(bytes);
    } else {
      const bytes = await sharp(imgPath).rotate().png().toBuffer();
      embedded = await pdfDoc.embedPng(bytes);
    }

    const page = pdfDoc.addPage([embedded.width, embedded.height]);
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: embedded.width,
      height: embedded.height,
    });
  }

  const pdfBytes = await pdfDoc.save();
  fs.writeFileSync(outputPath, pdfBytes);

  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error('La création du fichier PDF a échoué.');
  }

  // Keep tempDir param referenced cleanly for future BMP normalization
  void tempDir;

  return {
    pageCount: pdfDoc.getPageCount(),
    sizeBytes: fs.statSync(outputPath).size,
  };
}

export async function pdfToDocument(
  inputPath: string,
  outputPath: string,
  options: {
    targetFormat: 'txt' | 'docx';
    forceOcr?: boolean;
    ocrLanguages?: string[];
    tempDir: string;
  }
): Promise<{
  text: string;
  usedOcr: boolean;
  pageCount: number;
  warning?: string;
  sizeBytes: number;
}> {
  const inspection = await inspectPdf(inputPath);
  let extractedPages: string[] = [];
  let usedOcr = false;
  let warning: string | undefined;

  if (inspection.hasSelectableText && !options.forceOcr) {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const data = new Uint8Array(fs.readFileSync(inputPath));
    const doc = await pdfjs.getDocument({ data, verbosity: 0 }).promise;
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const lines = content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
      extractedPages.push(lines.trim());
    }
    warning =
      options.targetFormat === 'docx'
        ? 'Texte extrait directement du PDF. Les tableaux complexes, colonnes et formules mathématiques peuvent nécessiter un ajustement manuel.'
        : undefined;
  } else {
    // Scanned PDF -> Ghostscript page render + local Tesseract OCR
    usedOcr = true;
    const renderDir = path.join(options.tempDir, `pdf_ocr_${Date.now()}`);
    fs.mkdirSync(renderDir, { recursive: true });
    try {
      const rendered = await pdfToImages(inputPath, renderDir, 'scan', 'png', 180);
      for (let i = 0; i < rendered.length; i++) {
        const ocr = await runLocalOcr(rendered[i].path, {
          languages: options.ocrLanguages?.length ? options.ocrLanguages : ['fra', 'eng'],
          autoOrient: true,
          tempDir: options.tempDir,
        });
        extractedPages.push(ocr.text || `[Page ${i + 1} : aucun texte lisible]`);
      }
      warning =
        'Document numérisé détecté : le texte a été extrait via OCR local. La mise en page originale, les tableaux et schémas ne sont pas reconstruits à l’identique.';
    } finally {
      fs.rmSync(renderDir, { recursive: true, force: true });
    }
  }

  const combinedText = extractedPages.join('\n\n--- Page suivante ---\n\n').trim();
  if (!combinedText) {
    throw new Error(
      'Aucun texte détecté dans ce PDF. Vérifiez la qualité du scan ou sélectionnez la langue OCR appropriée.'
    );
  }

  if (options.targetFormat === 'txt') {
    fs.writeFileSync(outputPath, combinedText, 'utf8');
  } else {
    const paragraphs = combinedText.split(/\r?\n/).map(
      (line) =>
        new Paragraph({
          children: [new TextRun({ text: line, size: 22 })],
        })
    );
    const doc = new Document({ sections: [{ children: paragraphs }] });
    const buffer = await Packer.toBuffer(doc);
    fs.writeFileSync(outputPath, buffer);
  }

  return {
    text: combinedText,
    usedOcr,
    pageCount: inspection.pageCount,
    warning,
    sizeBytes: fs.statSync(outputPath).size,
  };
}

export async function convertTextDocument(
  inputPath: string,
  outputPath: string,
  targetFormat: 'txt' | 'md' | 'html' | 'docx'
): Promise<{ sizeBytes: number; preview: string }> {
  if (!fs.existsSync(inputPath)) {
    throw new Error('Le document source est introuvable.');
  }

  const ext = path.extname(inputPath).toLowerCase();
  let plainText = '';
  let htmlContent = '';

  if (ext === '.docx') {
    const raw = await mammoth.extractRawText({ path: inputPath });
    const htmlRes = await mammoth.convertToHtml({ path: inputPath });
    plainText = raw.value.trim();
    htmlContent = htmlRes.value;
  } else if (ext === '.txt' || ext === '.md' || ext === '.csv' || ext === '.json') {
    plainText = fs.readFileSync(inputPath, 'utf8');
  } else if (ext === '.html' || ext === '.htm') {
    const rawHtml = fs.readFileSync(inputPath, 'utf8');
    htmlContent = rawHtml;
    plainText = rawHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  } else {
    throw new Error(`Format texte source non pris en charge : ${ext}`);
  }

  if (targetFormat === 'txt' || targetFormat === 'md') {
    fs.writeFileSync(outputPath, plainText, 'utf8');
  } else if (targetFormat === 'html') {
    const body =
      htmlContent ||
      plainText
        .split(/\r?\n/)
        .map((l) => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
        .join('\n');
    const htmlDoc = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Document EduSwatt Studio</title></head><body>${body}</body></html>`;
    fs.writeFileSync(outputPath, htmlDoc, 'utf8');
  } else if (targetFormat === 'docx') {
    const doc = new Document({
      sections: [
        {
          children: plainText.split(/\r?\n/).map(
            (line) =>
              new Paragraph({
                children: [new TextRun({ text: line, size: 22 })],
              })
          ),
        },
      ],
    });
    const buf = await Packer.toBuffer(doc);
    fs.writeFileSync(outputPath, buf);
  }

  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error('La conversion du document a échoué.');
  }

  return {
    sizeBytes: fs.statSync(outputPath).size,
    preview: plainText.slice(0, 600),
  };
}
