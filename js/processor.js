(() => {
  'use strict';
  let worker = null;
  let pending = new Map();
  let nextTaskId = 1;
  let pdfJsLoadPromise = null;
  const pdfJsBootstrapUrl = new URL('pdfjs-bootstrap.js', document.currentScript.src);

  function getWorker() {
    if (worker) return worker;
    try {
      worker = new Worker('js/worker.js');
      worker.onmessage = (e) => {
        const { id, ok, result, error } = e.data;
        const task = pending.get(id);
        if (!task) return;
        pending.delete(id);
        if (ok) task.resolve(result);
        else task.reject(new Error(error));
      };
      worker.onerror = (err) => {
        console.error('Worker error:', err);
        pending.forEach((t) => t.reject(new Error('Worker crashed.')));
        pending.clear();
        worker = null;
      };
    } catch (err) {
      console.warn('Web Worker unavailable, using main thread.', err);
      worker = null;
    }
    return worker;
  }

  function runWorker(type, payload, transfer = []) {
    const w = getWorker();
    if (!w) return null;
    return new Promise((resolve, reject) => {
      const id = nextTaskId++;
      pending.set(id, { resolve, reject });
      try {
        w.postMessage({ id, type, payload }, transfer);
      } catch (err) {
        pending.delete(id);
        reject(err);
      }
    });
  }

  function isDimensionError(err) {
    return /invalid dimensions|safe canvas limit/i.test(err?.message || String(err));
  }

  /* Fallback: main-thread monochrome conversion */
  async function monochromeMainThread(file, maxSizeMB, invert) {
    const img = await U.loadImageFromFile(file);
    const w = img.naturalWidth, h = img.naturalHeight;
    U.assertImageDimensions(w, h);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas is not supported by this browser.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, w, h);
    const d = pixels.data;
    for (let i = 0; i < d.length; i += 4) {
      const gray = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      const value = invert ? 255 - gray : gray;
      d[i] = value;
      d[i + 1] = value;
      d[i + 2] = value;
    }
    ctx.putImageData(pixels, 0, 0);
    const blob = await new Promise((res, rej) => canvas.toBlob((b) => b ? res(b) : rej(new Error('PNG export failed.')), 'image/png'));
    return { blob, width: w, height: h };
  }

  async function convertToMonochrome(file, maxSizeMB, invert = false) {
    if (file.size > maxSizeMB * 1024 * 1024) throw new Error(`Exceeds ${maxSizeMB} MB.`);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const result = await runWorker('monochrome', { buffer: arrayBuffer, mime: file.type, invert }, [arrayBuffer]);
      if (result) return result;
    } catch (err) {
      if (isDimensionError(err)) throw err;
      console.warn('Worker monochrome conversion failed, falling back:', err);
    }
    return monochromeMainThread(file, maxSizeMB, invert);
  }

  async function ensurePdfJs() {
    if (window.pdfjsLib) return window.pdfjsLib;
    if (!pdfJsLoadPromise) {
      pdfJsLoadPromise = import(pdfJsBootstrapUrl.href)
        .then(() => window.pdfjsLib)
        .catch((err) => {
          pdfJsLoadPromise = null;
          throw new Error(`PDF support could not be loaded: ${err.message}`);
        });
    }
    const pdfjsLib = await pdfJsLoadPromise;
    if (!pdfjsLib) throw new Error('PDF support is unavailable because the PDF renderer could not be loaded.');
    return pdfjsLib;
  }

  async function* convertPdfToMonochrome(file, maxSizeMB, invert = false, maxPages = 100, onProgress = () => {}) {
    if (file.size > maxSizeMB * 1024 * 1024) throw new Error(`Exceeds ${maxSizeMB} MB.`);
    const pdfjsLib = await ensurePdfJs();

    const loadingTask = pdfjsLib.getDocument({ data: await file.arrayBuffer() });
    try {
      const pdf = await loadingTask.promise;
      if (pdf.numPages > maxPages) throw new Error(`PDF has ${pdf.numPages} pages; the limit is ${maxPages} pages per file. Increase the limit in Settings to continue.`);
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const canvas = document.createElement('canvas');
        try {
          const viewport = page.getViewport({ scale: 1.5 });
          const width = Math.ceil(viewport.width);
          const height = Math.ceil(viewport.height);
          U.assertImageDimensions(width, height, `PDF page ${pageNumber}`);
          canvas.width = width;
          canvas.height = height;
          onProgress({ pageNumber, totalPages: pdf.numPages });
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Canvas is not supported by this browser.');
          context.fillStyle = '#fff';
          context.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: context, viewport }).promise;
          const pageBlob = await new Promise((resolve, reject) => {
            canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error(`Could not render PDF page ${pageNumber}.`)), 'image/png');
          });
          const result = await convertToMonochrome(pageBlob, maxSizeMB, invert);
          yield { ...result, originalBlob: pageBlob, pageNumber };
        } finally {
          page.cleanup();
          canvas.width = 0;
          canvas.height = 0;
        }
      }
    } finally {
      await loadingTask.destroy();
    }
  }

  async function applyFiltersToBlob(sourceBlob, filters) {
    const w = getWorker();
    if (w) {
      try {
        const buffer = await sourceBlob.arrayBuffer();
        const result = await runWorker('filters', { buffer, mime: sourceBlob.type, filters }, [buffer]);
        if (result) return result;
      } catch (err) {
        if (isDimensionError(err)) throw err;
        console.warn('Worker filter failed, falling back:', err);
      }
    }
    // Fallback: apply on main thread
    const img = await U.loadImageFromBlob(sourceBlob);
    U.assertImageDimensions(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not supported by this browser.');
    ctx.filter = buildFilterString(filters);
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise((res, rej) => canvas.toBlob((result) => result ? res(result) : rej(new Error('PNG export failed.')), 'image/png'));
    return { blob, width: canvas.width, height: canvas.height };
  }

  function buildFilterString(filters) {
    const f = filters || {};
    const parts = [];
    if (f.brightness != null) parts.push(`brightness(${f.brightness}%)`);
    if (f.contrast != null) parts.push(`contrast(${f.contrast}%)`);
    if (f.saturate != null) parts.push(`saturate(${f.saturate}%)`);
    if (f.grayscale) parts.push(`grayscale(100%)`);
    if (f.sepia) parts.push(`sepia(100%)`);
    if (f.invert) parts.push(`invert(100%)`);
    if (f.blur) parts.push(`blur(${f.blur}px)`);
    if (f.hueRotate) parts.push(`hue-rotate(${f.hueRotate}deg)`);
    return parts.join(' ') || 'none';
  }

  async function generateThumbnail(blob, maxDim = 300) {
    const w = getWorker();
    if (w) {
      try {
        const buffer = await blob.arrayBuffer();
        const result = await runWorker('thumbnail', { buffer, mime: blob.type, maxDim }, [buffer]);
        if (result) return result;
      } catch (err) {
        if (isDimensionError(err)) throw err;
        console.warn('Thumbnail worker failed, fallback.', err);
      }
    }
    const img = await U.loadImageFromBlob(blob);
    U.assertImageDimensions(img.naturalWidth, img.naturalHeight);
    const ratio = Math.min(maxDim / img.naturalWidth, maxDim / img.naturalHeight, 1);
    const ww = Math.round(img.naturalWidth * ratio);
    const hh = Math.round(img.naturalHeight * ratio);
    const canvas = document.createElement('canvas');
    canvas.width = ww; canvas.height = hh;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not supported by this browser.');
    ctx.drawImage(img, 0, 0, ww, hh);
    return new Promise((res, rej) => canvas.toBlob((b) => b ? res({ blob: b, width: ww, height: hh }) : rej(new Error('Thumbnail export failed.')), 'image/png'));
  }

  async function transformBlob(sourceBlob, opts) {
    const { rotate = 0, flipH = false, flipV = false, crop = null } = opts || {};
    const img = await U.loadImageFromBlob(sourceBlob);
    U.assertImageDimensions(img.naturalWidth, img.naturalHeight);
    let sw = img.naturalWidth, sh = img.naturalHeight;
    if (crop) { sw = crop.w; sh = crop.h; }
    const rotateRad = (rotate * Math.PI) / 180;
    const rotCanvas = document.createElement('canvas');
    const cos = Math.abs(Math.cos(rotateRad)), sin = Math.abs(Math.sin(rotateRad));
    rotCanvas.width = Math.round(sw * cos + sh * sin);
    rotCanvas.height = Math.round(sw * sin + sh * cos);
    U.assertImageDimensions(rotCanvas.width, rotCanvas.height, 'Transformed image');
    const rctx = rotCanvas.getContext('2d');
    if (!rctx) throw new Error('Canvas is not supported by this browser.');
    rctx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
    rctx.rotate(rotateRad);
    const sx = crop ? crop.x : 0;
    const sy = crop ? crop.y : 0;
    rctx.drawImage(img, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);

    const out = document.createElement('canvas');
    out.width = rotCanvas.width;
    out.height = rotCanvas.height;
    const octx = out.getContext('2d');
    if (!octx) throw new Error('Canvas is not supported by this browser.');
    octx.translate(flipH ? out.width : 0, flipV ? out.height : 0);
    octx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    octx.drawImage(rotCanvas, 0, 0);

    const blob = await new Promise((res, rej) => out.toBlob((result) => result ? res(result) : rej(new Error('PNG export failed.')), 'image/png'));
    return { blob, width: out.width, height: out.height };
  }

  window.MbiProcessor = { convertToMonochrome, convertPdfToMonochrome, applyFiltersToBlob, generateThumbnail, transformBlob, buildFilterString };
})();
