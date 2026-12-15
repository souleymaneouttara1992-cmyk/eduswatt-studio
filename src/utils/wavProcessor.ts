export interface WavSilenceOptions {
  thresholdDb: number;
  minSilenceMs: number;
  paddingMs: number;
}

export interface SilenceSegment {
  startSec: number;
  endSec: number;
}

export interface WavAnalysisResult {
  originalDurationSec: number;
  cleanedDurationSec: number;
  removedCount: number;
  savedPercent: number;
  sampleRate: number;
  channels: number;
  peaks: number[];
  silenceSegments: SilenceSegment[];
  cleanedBlob: Blob;
}

function writeAsciiString(view: DataView, offset: number, value: string): void {
  for (let i = 0; i < value.length; i++) {
    view.setUint8(offset + i, value.charCodeAt(i));
  }
}

export function encodeWavFromChannels(channels: Float32Array[], sampleRate: number): Blob {
  const numChannels = channels.length;
  const numFrames = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAsciiString(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAsciiString(view, 8, "WAVE");
  writeAsciiString(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeAsciiString(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] ?? 0));
      const int16 = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, int16, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export function extractWaveformPeaks(buffer: AudioBuffer, buckets = 180): number[] {
  const channel = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(channel.length / buckets));
  const peaks: number[] = [];

  for (let i = 0; i < buckets; i++) {
    const start = i * blockSize;
    const end = Math.min(channel.length, start + blockSize);
    let maxAmp = 0;
    for (let j = start; j < end; j++) {
      const val = Math.abs(channel[j]);
      if (val > maxAmp) maxAmp = val;
    }
    peaks.push(maxAmp);
  }
  return peaks;
}

export function processWavSilences(
  audioBuffer: AudioBuffer,
  options: WavSilenceOptions
): WavAnalysisResult {
  const sampleRate = audioBuffer.sampleRate;
  const numChannels = audioBuffer.numberOfChannels;
  const totalSamples = audioBuffer.length;
  const originalDurationSec = totalSamples / sampleRate;

  const windowSamples = Math.max(128, Math.floor(sampleRate * 0.02)); // 20ms RMS window
  const minSilenceSamples = Math.floor((options.minSilenceMs / 1000) * sampleRate);
  const paddingSamples = Math.floor((options.paddingMs / 1000) * sampleRate);
  const linearThreshold = Math.pow(10, options.thresholdDb / 20);

  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channelData.push(audioBuffer.getChannelData(ch));
  }

  // Evaluate RMS per 20ms window across all channels (max channel RMS)
  const numWindows = Math.ceil(totalSamples / windowSamples);
  const isSilentWindow = new Uint8Array(numWindows);

  for (let w = 0; w < numWindows; w++) {
    const start = w * windowSamples;
    const end = Math.min(totalSamples, start + windowSamples);
    const count = Math.max(1, end - start);
    let maxRms = 0;

    for (let ch = 0; ch < numChannels; ch++) {
      const data = channelData[ch];
      let sumSq = 0;
      for (let i = start; i < end; i++) {
        const s = data[i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / count);
      if (rms > maxRms) maxRms = rms;
    }

    isSilentWindow[w] = maxRms < linearThreshold ? 1 : 0;
  }

  // Group contiguous silent windows >= minSilenceSamples and preserve padding
  const silenceSegments: SilenceSegment[] = [];
  const removeRanges: Array<{ start: number; end: number }> = [];

  let runStartWin = -1;
  for (let w = 0; w <= numWindows; w++) {
    const silent = w < numWindows ? isSilentWindow[w] === 1 : false;
    if (silent && runStartWin === -1) {
      runStartWin = w;
    } else if (!silent && runStartWin !== -1) {
      const rawStart = runStartWin * windowSamples;
      const rawEnd = Math.min(totalSamples, w * windowSamples);
      if (rawEnd - rawStart >= minSilenceSamples) {
        const trimStart = Math.min(totalSamples, rawStart + paddingSamples);
        const trimEnd = Math.max(trimStart, rawEnd - paddingSamples);
        if (trimEnd > trimStart) {
          removeRanges.push({ start: trimStart, end: trimEnd });
          silenceSegments.push({
            startSec: trimStart / sampleRate,
            endSec: trimEnd / sampleRate,
          });
        }
      }
      runStartWin = -1;
    }
  }

  // Build kept sample ranges
  const keptRanges: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  for (const rem of removeRanges) {
    if (rem.start > cursor) {
      keptRanges.push({ start: cursor, end: rem.start });
    }
    cursor = rem.end;
  }
  if (cursor < totalSamples) {
    keptRanges.push({ start: cursor, end: totalSamples });
  }

  // Fallback if entire clip was silent: keep a minimal 0.2s slice so WAV stays valid
  if (keptRanges.length === 0) {
    keptRanges.push({ start: 0, end: Math.min(totalSamples, Math.floor(sampleRate * 0.2)) });
  }

  const outputLength = keptRanges.reduce((acc, r) => acc + (r.end - r.start), 0);
  const outChannels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    const out = new Float32Array(outputLength);
    let writeOffset = 0;
    for (const r of keptRanges) {
      out.set(channelData[ch].subarray(r.start, r.end), writeOffset);
      writeOffset += r.end - r.start;
    }
    outChannels.push(out);
  }

  const cleanedBlob = encodeWavFromChannels(outChannels, sampleRate);
  const cleanedDurationSec = outputLength / sampleRate;
  const savedPercent =
    originalDurationSec > 0
      ? Math.max(0, ((originalDurationSec - cleanedDurationSec) / originalDurationSec) * 100)
      : 0;

  return {
    originalDurationSec,
    cleanedDurationSec,
    removedCount: removeRanges.length,
    savedPercent,
    sampleRate,
    channels: numChannels,
    peaks: extractWaveformPeaks(audioBuffer, 180),
    silenceSegments,
    cleanedBlob,
  };
}

export function createSampleSpeechCadenceWav(): Blob {
  const sampleRate = 24000;
  const durationSec = 6.4;
  const totalSamples = Math.floor(sampleRate * durationSec);
  const samples = new Float32Array(totalSamples);

  // Three harmonic speech-cadence bursts separated by explicit silent pauses:
  // Burst 1: 0.20s - 1.35s | Silence: 1.35s - 2.75s (1.4s)
  // Burst 2: 2.75s - 3.90s | Silence: 3.90s - 5.20s (1.3s)
  // Burst 3: 5.20s - 6.15s
  const bursts = [
    { start: 0.2, end: 1.35, baseFreq: 220 },
    { start: 2.75, end: 3.9, baseFreq: 262 },
    { start: 5.2, end: 6.15, baseFreq: 294 },
  ];

  for (const b of bursts) {
    const startIdx = Math.floor(b.start * sampleRate);
    const endIdx = Math.min(totalSamples, Math.floor(b.end * sampleRate));
    const len = endIdx - startIdx;
    for (let i = 0; i < len; i++) {
      const t = (startIdx + i) / sampleRate;
      const localProgress = i / len;
      // Smooth envelope + syllabic amplitude modulation
      const fade =
        Math.min(1, i / (sampleRate * 0.04)) *
        Math.min(1, (len - i) / (sampleRate * 0.04));
      const syllableMod = 0.55 + 0.45 * Math.sin(2 * Math.PI * 3.8 * localProgress);
      const tone =
        0.55 * Math.sin(2 * Math.PI * b.baseFreq * t) +
        0.28 * Math.sin(2 * Math.PI * b.baseFreq * 1.5 * t) +
        0.15 * Math.sin(2 * Math.PI * b.baseFreq * 2 * t);
      samples[startIdx + i] = tone * fade * syllableMod * 0.42;
    }
  }

  return encodeWavFromChannels([samples], sampleRate);
}

export function base64ToWavBlob(base64: string, mimeType = "audio/wav"): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}
