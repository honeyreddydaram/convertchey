// Audio and video, converted with the browser's own encoders through the Mediabunny library.
import { notes, fileTool, baseName } from '../ui.js';

const lib = () => import('../../vendor/mediabunny/mediabunny.min.mjs');
const AUD = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac', 'weba'], VID = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'ts', '3gp'];

// "1:30" or "90" -> 90
export function seconds(t, name) {
  if (!t.trim()) return null;
  if (!/^(\d+:){0,2}\d+(\.\d+)?$/.test(t.trim())) throw new Error(`Write the ${name} as seconds or as minutes:seconds, such as 1:30.`);
  return t.trim().split(':').reduce((a, x) => a * 60 + +x, 0);
}
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const CUT = [{ id: 'start', label: 'Start at', placeholder: 'Beginning', hint: 'For example 0:15' }, { id: 'end', label: 'Stop at', placeholder: 'End', hint: 'For example 1:30' }];
async function open(m, f) {
  const input = new m.Input({ source: new m.BlobSource(f), formats: m.ALL_FORMATS });
  try { if (!(await input.canRead())) throw 0; } catch { throw new Error(`${f.name} could not be opened. It may be damaged or a type this site doesn’t know.`); }
  return input;
}
async function range(v, input) {
  const start = seconds(v.start, 'start') ?? 0, end = seconds(v.end, 'end'), len = await input.computeDuration();
  if (end !== null && end <= start) throw new Error('The stop time must be after the start time.');
  if (start >= len) throw new Error(`This file is only ${clock(len)} long.`);
  return { start, end: Math.min(end ?? len, len), cut: start > 0 || (end !== null && end < len) };
}
async function convert(m, input, format, opts, { progress, signal }, label) {
  const output = new m.Output({ format, target: new m.BufferTarget() });
  const c = await m.Conversion.init({ input, output, ...opts, showWarnings: false });
  const lost = c.discardedTracks.filter((d) => d.reason !== 'discarded_by_user');
  if (!c.isValid || lost.length) return { lost, ok: false };
  signal.addEventListener('abort', () => c.cancel());
  c.onProgress = (p) => progress(p, `${label} ${Math.round(p * 100)}%`);
  await c.execute();
  return { ok: true, buffer: output.target.buffer };
}

const A = { mp3: ['audio/mpeg', 'mp3', 'Mp3OutputFormat'], m4a: ['audio/mp4', 'aac', 'Mp4OutputFormat'], ogg: ['audio/ogg', 'opus', 'OggOutputFormat'], wav: ['audio/wav', 'pcm-s16', 'WavOutputFormat'], flac: ['audio/flac', 'flac', 'FlacOutputFormat'] };
export function audio(root, tool, params) {
  const off = fileTool(root, {
    accept: 'audio/*,video/*,.mkv,.flac,.opus', exts: [...AUD, ...VID], mime: /^(audio|video)\//, multiple: true, compare: true, what: 'Music, recordings, or videos to take the sound from.',
    options: [
      { id: 'to', label: 'Change to', type: 'select', value: 'mp3', options: [['mp3', 'MP3 (plays everywhere)'], ['m4a', 'M4A (AAC)'], ['ogg', 'OGG (Opus, small)'], ['wav', 'WAV (full quality, large)'], ['flac', 'FLAC (full quality)']] },
      { id: 'rate', label: 'Quality', type: 'select', value: '192', options: [['96', 'Small file (96 kbps)'], ['128', 'Normal (128 kbps)'], ['192', 'Good (192 kbps)'], ['320', 'Best (320 kbps)']], show: (v) => !/wav|flac/.test(v.to) },
      ...CUT],
    async run(files, v, ctx) {
      const m = await lib(), [type, codec, F] = A[v.to], out = [];
      if (v.to === 'mp3' && !(await m.canEncodeAudio('mp3'))) (await import('../../vendor/mp3-encoder/mediabunny-mp3-encoder.min.mjs')).registerMp3Encoder();
      if (/m4a|ogg|flac/.test(v.to) && !(await m.canEncodeAudio(codec))) throw new Error(`This browser can’t make ${v.to.toUpperCase()} files. Choose MP3 or WAV, or try the latest Chrome or Edge.`);
      for (const [i, f] of files.entries()) {
        if (ctx.signal.aborted) break;
        const input = await open(m, f);
        try {
          if (!(await input.getPrimaryAudioTrack())) throw new Error(`${f.name} has no sound in it.`);
          const r = await range(v, input);
          const res = await convert(m, input, new m[F](), { tracks: 'primary', video: { discard: true }, trim: r.cut ? { start: r.start, end: r.end } : undefined, audio: { codec, bitrate: /wav|flac/.test(v.to) ? undefined : v.rate * 1000, forceTranscode: /mp3|ogg|m4a/.test(v.to) } }, ctx, files.length > 1 ? `File ${i + 1} of ${files.length}:` : 'Converting…');
          if (!res.ok) throw new Error(`This browser can’t read the sound in ${f.name}. Try the latest Chrome or Edge.`);
          out.push({ name: `${baseName(f.name)}.${v.to}`, blob: new Blob([res.buffer], { type }) });
        } finally { input.dispose(); }
      }
      return out;
    },
  }, params);
  root.append(notes('Changing MP3 to WAV or FLAC makes a bigger file but can’t bring back lost quality.', 'Protected music from shops and streaming apps can’t be converted.'));
  return off;
}

const V = { mp4: ['video/mp4', 'Mp4OutputFormat', ['avc', 'hevc', 'av1', 'vp9']], webm: ['video/webm', 'WebMOutputFormat', ['vp9', 'vp8', 'av1']], mov: ['video/quicktime', 'MovOutputFormat', ['avc', 'hevc']], mkv: ['video/x-matroska', 'MkvOutputFormat', ['avc', 'vp9', 'vp8']] };
// Only these can be moved into the new file as they are. Other kinds fit inside, but many players can't open them.
const PLAYS = { mp4: { video: ['avc', 'hevc'], audio: ['aac', 'mp3'] }, mov: { video: ['avc', 'hevc'], audio: ['aac', 'mp3', 'pcm-s16'] } };
export function video(root, tool, params) {
  const off = fileTool(root, {
    accept: 'video/*,.mkv,.ts', exts: VID, mime: /^video\//, compare: true, what: 'MP4, MOV, WebM, MKV or TS.',
    options: [
      { id: 'to', label: 'Change to', type: 'select', value: 'mp4', options: [['mp4', 'MP4 (plays everywhere)'], ['webm', 'WebM (for websites)'], ['mov', 'MOV (Apple)'], ['mkv', 'MKV']] },
      { id: 'height', label: 'Picture size', type: 'select', value: '0', options: [['0', 'Same as original'], ['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['360', '360p']] },
      { id: 'quality', label: 'File size', type: 'select', value: 'copy', options: [['copy', 'Keep quality'], ['high', 'A little smaller'], ['medium', 'Smaller'], ['low', 'Smallest']] },
      { id: 'mute', label: 'Remove the sound', type: 'checkbox' }, ...CUT],
    async run([f], v, ctx) {
      const m = await lib(), [type, F, codecs] = V[v.to], input = await open(m, f);
      try {
        const track = await input.getPrimaryVideoTrack(); if (!track) throw new Error('There is no picture in this file. Use the audio converter instead.');
        const r = await range(v, input), format = new m[F](), h0 = await track.getDisplayHeight(), w0 = await track.getDisplayWidth();
        const vid = {}, aud = v.mute ? { discard: true } : {};
        const height = +v.height && +v.height < h0 ? Math.round(v.height / 2) * 2 : 0;
        if (+v.height > h0) ctx.note(`The video is only ${h0} pixels high, so it was not made larger.`);
        const width = height ? Math.round(w0 * height / h0 / 2) * 2 : 0;
        if (height) Object.assign(vid, { width, height, fit: 'fill' });
        if (v.quality !== 'copy') { Object.assign(vid, { quality: new m.Quality(v.quality), forceTranscode: true }); if (!v.mute) aud.quality = new m.Quality(v.quality); }
        const mustEncode = height || v.quality !== 'copy' || !(PLAYS[v.to]?.video ?? format.getSupportedVideoCodecs()).includes(await track.getCodec());
        const sound = v.mute ? null : await input.getPrimaryAudioTrack();
        if (sound && PLAYS[v.to] && (v.quality !== 'copy' || !PLAYS[v.to].audio.includes(await sound.getCodec()))) {
          aud.codec = await m.getFirstEncodableAudioCodec(v.to === 'mov' ? ['aac', 'pcm-s16'] : ['aac', 'opus']) ?? undefined;
          if (aud.codec === 'opus') ctx.note('This browser can’t make AAC sound, so some older players may stay silent. Chrome or Edge on Windows or Mac can.');
        }
        if (mustEncode) {
          vid.codec = await m.getFirstEncodableVideoCodec(codecs, { width: width || w0, height: height || h0 });
          if (!vid.codec) throw new Error(`This browser can’t make ${v.to.toUpperCase()} videos. Choose WebM, or try the latest Chrome, Edge or Safari.`);
        }
        const res = await convert(m, input, format, { tracks: 'primary', video: vid, audio: aud, trim: r.cut ? { start: r.start, end: r.end } : undefined }, ctx, 'Converting…');
        if (!res.ok) throw new Error(`This browser can’t convert the ${res.lost.some((d) => d.track.type === 'audio') ? 'sound' : 'picture'} in this video to ${v.to.toUpperCase()}. Try another format${v.mute ? '' : ', remove the sound'}, or use the latest Chrome or Edge.`);
        if (vid.codec && vid.codec !== codecs[0]) ctx.note('This browser used a newer video type, which some older players can’t open.');
        return [{ name: `${baseName(f.name)}.${v.to}`, blob: new Blob([res.buffer], { type }) }];
      } finally { input.dispose(); }
    },
  }, params);
  root.append(notes('“Keep quality” is fastest, because the video is moved to the new file without being remade when possible.', 'Long or 4K videos can take several minutes and a lot of memory. Keep this tab open, and use a computer for files over 1 GB.', 'What works depends on your browser. The latest Chrome and Edge handle the most formats.'));
  return off;
}

export function gif(root, tool, params) {
  const off = fileTool(root, {
    accept: 'video/*,.mkv', exts: VID, mime: /^video\//, action: 'Make GIF', what: 'MP4, MOV, WebM or MKV.',
    options: [{ ...CUT[0], placeholder: '', value: '0:00' }, { id: 'len', label: 'Length', type: 'select', value: '5', options: [['3', '3 seconds'], ['5', '5 seconds'], ['10', '10 seconds'], ['20', '20 seconds']] },
      { id: 'width', label: 'Width', type: 'select', value: '480', options: [['240', '240 pixels'], ['360', '360 pixels'], ['480', '480 pixels'], ['640', '640 pixels']] }, { id: 'fps', label: 'Smoothness', type: 'select', value: '10', options: [['5', 'Low (5 frames a second)'], ['10', 'Normal (10)'], ['20', 'High (20)']] }],
    async run([f], v, { progress, signal }) {
      const m = await lib(), { GIFEncoder, quantize, applyPalette } = await import('../../vendor/gifenc/gifenc.esm.js'), input = await open(m, f);
      try {
        const track = await input.getPrimaryVideoTrack(); if (!track) throw new Error('There is no picture in this file.');
        if (!(await track.canDecode())) throw new Error('This browser can’t play this video. Try the latest Chrome or Edge.');
        const r = await range({ start: v.start, end: '' }, input), end = Math.min(r.end, r.start + +v.len), n = Math.max(1, Math.floor((end - r.start) * v.fps));
        const w0 = await track.getDisplayWidth(), h0 = await track.getDisplayHeight(), width = Math.min(+v.width, w0), sink = new m.CanvasSink(track, { width, height: Math.max(1, Math.round(width * h0 / w0)), fit: 'fill', poolSize: 1 });
        const g = GIFEncoder(), first = await track.getFirstTimestamp(), times = Array.from({ length: n }, (_, i) => Math.max(first, r.start + i / v.fps)); let i = 0;
        for await (const fr of sink.canvasesAtTimestamps(times)) {
          if (signal.aborted) return [];
          i++; if (!fr) continue;
          const { width: w, height: h } = fr.canvas, { data } = fr.canvas.getContext('2d').getImageData(0, 0, w, h), pal = quantize(data, 256);
          g.writeFrame(applyPalette(data, pal), w, h, { palette: pal, delay: 1000 / v.fps });
          progress(i / n, `Frame ${i} of ${n}`); if (i % 3 === 0) await new Promise((x) => setTimeout(x));
        }
        g.finish(); return [{ name: `${baseName(f.name)}.gif`, blob: new Blob([g.bytes()], { type: 'image/gif' }) }];
      } finally { input.dispose(); }
    },
  }, params);
  root.append(notes('GIFs get large quickly. Shorter, narrower and less smooth all make them smaller.', 'GIFs have no sound.'));
  return off;
}
