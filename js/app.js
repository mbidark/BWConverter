(() => {
  'use strict';

  const state = {
    busy: false,
    settings: { maxFiles: 20, maxPdfPages: 100, maxSizeMB: 25, theme: 'auto', layout: 'grid', thumbSize: 300, invertOutput: false },
    objectUrls: new Map(),
  };

  const el = (id) => document.getElementById(id);

  function createImageId() {
    const values = new Uint32Array(2);
    if (window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(values);
      return (values[0] & 0x1fffff) * 0x100000000 + values[1];
    }
    return Math.floor(Math.random() * Number.MAX_SAFE_INTEGER);
  }

  function loadSettings() {
    let saved = {};
    try {
      const stored = localStorage.getItem('mbi-dark-settings');
      const parsed = stored ? JSON.parse(stored) : {};
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) saved = parsed;
    } catch (err) {
      console.warn('Could not read saved settings; using defaults.', err);
    }
    const integerSetting = (key, min, max, fallback) => {
      const value = saved[key];
      return Number.isInteger(value) ? U.clamp(value, min, max) : fallback;
    };
    state.settings = {
      maxFiles: integerSetting('maxFiles', 1, 200, 20),
      maxPdfPages: integerSetting('maxPdfPages', 1, 500, 100),
      maxSizeMB: integerSetting('maxSizeMB', 1, 100, 25),
      theme: ['auto', 'light', 'dark'].includes(saved.theme) ? saved.theme : 'auto',
      layout: ['grid', 'list'].includes(saved.layout) ? saved.layout : 'grid',
      thumbSize: [200, 300, 400].includes(saved.thumbSize) ? saved.thumbSize : 300,
      invertOutput: saved.invertOutput === true,
    };
    el('maxFilesInput').value = state.settings.maxFiles;
    el('maxPdfPagesInput').value = state.settings.maxPdfPages;
    el('maxSizeInput').value = state.settings.maxSizeMB;
    el('themeSelect').value = state.settings.theme;
    el('layoutSelect').value = state.settings.layout;
    el('thumbSizeSelect').value = state.settings.thumbSize;
    updateInvertSetting();
    window.MbiTheme.apply(state.settings.theme);
    window.MbiGallery.setLayout(state.settings.layout);
    updateLimitHints();
  }

  function saveSettings() {
    try { localStorage.setItem('mbi-dark-settings', JSON.stringify(state.settings)); } catch { /* ignore */ }
  }

  function updateLimitHints() {
    el('dropLimitHint').textContent = `batch of ${state.settings.maxFiles}`;
    el('dropPageLimitHint').textContent = `${state.settings.maxPdfPages} PDF pages per file`;
    el('dropSizeHint').textContent = `${state.settings.maxSizeMB} MB`;
  }

  function updateInvertSetting() {
    el('invertOutputInput').checked = !!state.settings.invertOutput;
  }

  function bindSettings() {
    el('themeSelect').addEventListener('change', (e) => { state.settings.theme = e.target.value; window.MbiTheme.apply(e.target.value); saveSettings(); });
    el('layoutSelect').addEventListener('change', (e) => { state.settings.layout = e.target.value; window.MbiGallery.setLayout(e.target.value); saveSettings(); });
    el('thumbSizeSelect').addEventListener('change', (e) => { state.settings.thumbSize = parseInt(e.target.value, 10); saveSettings(); });
    el('invertOutputInput').addEventListener('change', (e) => {
      state.settings.invertOutput = e.target.checked;
      saveSettings();
    });
    el('maxFilesInput').addEventListener('change', (e) => {
      let v = parseInt(e.target.value, 10) || 20;
      v = U.clamp(v, 1, 200);
      e.target.value = v;
      state.settings.maxFiles = v;
      saveSettings();
      updateLimitHints();
    });
    el('maxPdfPagesInput').addEventListener('change', (e) => {
      let v = parseInt(e.target.value, 10) || 100;
      v = U.clamp(v, 1, 500);
      e.target.value = v;
      state.settings.maxPdfPages = v;
      saveSettings();
      updateLimitHints();
    });
    el('maxSizeInput').addEventListener('change', (e) => {
      let v = parseInt(e.target.value, 10) || 25;
      v = U.clamp(v, 1, 100);
      e.target.value = v;
      state.settings.maxSizeMB = v;
      saveSettings();
      updateLimitHints();
    });
    el('themeToggle').addEventListener('click', () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark' ||
        (!document.documentElement.hasAttribute('data-theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
      const next = isDark ? 'light' : 'dark';
      state.settings.theme = next;
      window.MbiTheme.apply(next);
      saveSettings();
      window.MbiUI.toast(`Theme: ${next}`);
    });
  }

  async function refreshDbStats() {
    try {
      const count = await window.MbiDB.countImages();
      const all = await window.MbiDB.getAllImages();
      const size = all.reduce((s, i) => s + (i.size || 0) + (i.originalBlob?.size || 0), 0);
      el('dbStatusBadge').textContent = 'Ready';
      el('dbStatusBadge').className = 'badge ok';
      el('dbStatusDesc').textContent = 'IndexedDB is available and working.';
      el('dbCountBadge').textContent = count;
      el('dbSizeBadge').textContent = U.formatBytes(size);
      el('statDb').textContent = 'OK';
      if (navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        if (est.quota) el('dbQuotaBadge').textContent = `${U.formatBytes(est.usage || 0)} / ${U.formatBytes(est.quota)}`;
      } else {
        el('dbQuotaBadge').textContent = 'N/A';
      }
    } catch (err) {
      el('dbStatusBadge').textContent = 'Error';
      el('dbStatusBadge').className = 'badge err';
      el('dbStatusDesc').textContent = err.message || 'IndexedDB unavailable.';
      el('statDb').textContent = 'Err';
    }
  }

  async function handleFiles(fileList) {
    if (state.busy) return;
    if (window.MbiGallery.isBusy()) {
      window.MbiUI.toast('Wait until the current selected-image operation finishes before importing files.', true);
      return;
    }
    const selectedFiles = Array.from(fileList || []);
    const files = selectedFiles.filter((file) => file.type.startsWith('image/') || file.type === 'application/pdf' || /\.pdf$/i.test(file.name));
    if (selectedFiles.length > files.length) window.MbiUI.toast(`${selectedFiles.length - files.length} unsupported file(s) skipped.`, true);
    if (files.length === 0) { window.MbiUI.toast('Choose supported image files or PDFs.', true); return; }

    const queue = files.slice(0, state.settings.maxFiles);
    if (files.length > queue.length) window.MbiUI.toast(`Batch limited to ${state.settings.maxFiles}.`, true);

    state.busy = true;
    window.MbiUI.showProgress(true);
    window.MbiUI.setProgress(0);
    window.MbiUI.setPillStatus('busy', 'Processing…');
    window.MbiUI.showLoading('Creating black-and-white images…');

    let done = 0, failed = 0, processed = 0;
    let lastError = '';
    const maxBytes = state.settings.maxSizeMB * 1024 * 1024;
    const invertOutput = !!state.settings.invertOutput;

    for (const [fileIndex, file] of queue.entries()) {
      try {
        if (file.size > maxBytes) throw new Error(`Exceeds ${state.settings.maxSizeMB} MB.`);
        window.MbiUI.setStatus(`Processing ${file.name}…`);
        const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        let pdfTotalPages = 0;
        const results = isPdf
          ? window.MbiProcessor.convertPdfToMonochrome(file, state.settings.maxSizeMB, invertOutput, state.settings.maxPdfPages, ({ pageNumber, totalPages }) => {
            pdfTotalPages = totalPages;
            window.MbiUI.setStatus(`Processing ${file.name} — page ${pageNumber} of ${totalPages}…`);
            window.MbiUI.setProgress(((fileIndex + (pageNumber - 1) / totalPages) / queue.length) * 100);
          })
          : [await window.MbiProcessor.convertToMonochrome(file, state.settings.maxSizeMB, invertOutput)];
        for await (const result of results) {
          const pageSuffix = result.pageNumber ? `_page-${String(result.pageNumber).padStart(3, '0')}` : '';
          const base = `${U.safeBaseName(file.name)}${pageSuffix}`;
          const filename = U.uniqueName(base, window.MbiGallery.getItems().map((i) => i.filename));
          const thumbRes = await window.MbiProcessor.generateThumbnail(result.blob, state.settings.thumbSize);
          const record = {
            id: createImageId(),
            originalName: result.pageNumber ? `${file.name} — page ${result.pageNumber}` : file.name,
            filename,
            blob: result.blob,
            originalBlob: result.originalBlob || (!isPdf ? file : undefined),
            thumbBlob: thumbRes.blob,
            size: result.blob.size,
            width: result.width,
            height: result.height,
            createdAt: Date.now(),
          };
          await window.MbiDB.putImage(record);
          window.MbiGallery.addItem(record);
          done++;
          if (result.pageNumber && pdfTotalPages) {
            window.MbiUI.setProgress(((fileIndex + result.pageNumber / pdfTotalPages) / queue.length) * 100);
          }
        }
        processed++;
      } catch (err) {
        console.error('Convert failed:', file.name, err);
        lastError = err.message || String(err);
        failed++;
        window.MbiUI.setStatus(`Failed: ${file.name} — ${err.message}`);
      }
      if (processed + failed) window.MbiUI.setProgress(((fileIndex + 1) / queue.length) * 100);
    }

    state.busy = false;
    window.MbiUI.showProgress(false);
    window.MbiUI.hideLoading();
    refreshDbStats();
    el('fileInput').value = '';

    if (done > 0) {
      window.MbiUI.setPillStatus('ok', 'Ready');
      window.MbiUI.setStatus(`${done} image${done === 1 ? '' : 's'} saved${failed ? ` · ${failed} failed` : ''}.`);
      window.MbiUI.toast(`${done} image${done === 1 ? '' : 's'} saved to storage.`);
    } else {
      window.MbiUI.setPillStatus('error', 'Failed');
      window.MbiUI.setStatus('No images converted.');
      window.MbiUI.setStatus(`No images converted.${lastError ? ` ${lastError}` : ''}`);
      window.MbiUI.toast(lastError ? `Conversion failed: ${lastError}` : 'Conversion failed.', true);
      setTimeout(() => window.MbiUI.setPillStatus('ok', 'Ready'), 3000);
    }
  }

  async function deleteItem(id) {
    if (state.busy) {
      window.MbiUI.toast('Wait until the current operation finishes before deleting images.', true);
      return false;
    }
    if (window.MbiGallery.isBusy()) {
      window.MbiUI.toast('Wait until the current selected-image operation finishes before deleting images.', true);
      return false;
    }
    try {
      await window.MbiDB.deleteImage(id);
      window.MbiGallery.removeItem(id);
      refreshDbStats();
      window.MbiUI.toast('Image deleted.');
      return true;
    } catch (err) {
      console.error(`Could not delete image ${id}:`, err);
      window.MbiUI.toast(`Delete failed: ${err.message}`, true);
      return false;
    }
  }

  async function exportMetadata() {
    try {
      const items = window.MbiGallery.getItems().map((i) => ({
        id: i.id, filename: i.filename, originalName: i.originalName,
        width: i.width, height: i.height, size: i.size, createdAt: i.createdAt,
      }));
      const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' });
      U.downloadBlob(blob, 'mbi-dark-metadata.json');
      window.MbiUI.toast('Metadata exported.');
    } catch (err) {
      console.error('Metadata export failed:', err);
      window.MbiUI.toast(`Metadata export failed: ${err.message}`, true);
    }
  }

  function bindUI() {
    document.querySelectorAll('.nav-item').forEach((b) => b.addEventListener('click', () => window.MbiRouter.switchTo(b.dataset.view)));
    el('menuToggle').addEventListener('click', () => el('sidebar').classList.toggle('open'));
    document.addEventListener('click', (e) => {
      if (window.innerWidth <= 768 && el('sidebar').classList.contains('open') &&
        !el('sidebar').contains(e.target) && !el('menuToggle').contains(e.target)) {
        el('sidebar').classList.remove('open');
      }
    });

    el('dropZone').addEventListener('click', () => { if (!state.busy) el('fileInput').click(); });
    el('dropZone').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el('dropZone').click(); } });
    el('fileInput').addEventListener('change', (e) => handleFiles(e.target.files));

    ['dragenter', 'dragover'].forEach((t) => el('dropZone').addEventListener(t, (e) => { e.preventDefault(); e.stopPropagation(); el('dropZone').classList.add('dragover'); }));
    ['dragleave', 'drop'].forEach((t) => el('dropZone').addEventListener(t, (e) => { e.preventDefault(); e.stopPropagation(); el('dropZone').classList.remove('dragover'); }));
    el('dropZone').addEventListener('drop', (e) => handleFiles(e.dataTransfer.files));
    // Global drop overlay
    let dragCounter = 0;
    let globalDropTimer = null;
    const globalDrop = el('globalDrop');
    window.addEventListener('dragenter', (e) => {
      if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
      clearTimeout(globalDropTimer);
      dragCounter++;
      globalDrop.hidden = false;
      requestAnimationFrame(() => globalDrop.classList.add('show'));
    });
    window.addEventListener('dragleave', (e) => {
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) {
        globalDrop.classList.remove('show');
        clearTimeout(globalDropTimer);
        globalDropTimer = setTimeout(() => {
          if (!globalDrop.classList.contains('show')) globalDrop.hidden = true;
        }, 200);
      }
    });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragCounter = 0;
      clearTimeout(globalDropTimer);
      globalDrop.classList.remove('show');
      globalDropTimer = setTimeout(() => {
        if (!globalDrop.classList.contains('show')) globalDrop.hidden = true;
      }, 200);
      if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
    });

    el('backupBtn').addEventListener('click', exportMetadata);

    document.querySelectorAll('.view-toggle-btn').forEach((b) => b.addEventListener('click', () => {
      document.querySelectorAll('.view-toggle-btn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      const layout = b.dataset.layout;
      state.settings.layout = layout;
      window.MbiGallery.setLayout(layout);
      saveSettings();
    }));

    // Gallery toolbar
    el('searchInput').addEventListener('input', U.debounce((e) => window.MbiGallery.setSearch(e.target.value), 150));
    el('sortSelect').addEventListener('change', (e) => window.MbiGallery.setSort(e.target.value));
    el('selectModeBtn').addEventListener('click', () => window.MbiGallery.toggleSelectMode(true));
    el('homeSelectModeBtn').addEventListener('click', () => window.MbiGallery.toggleSelectMode(true));
    el('bulkCancelBtn').addEventListener('click', () => window.MbiGallery.toggleSelectMode(false));
    el('homeBulkCancelBtn').addEventListener('click', () => window.MbiGallery.toggleSelectMode(false));
    el('bulkDelBtn').addEventListener('click', () => window.MbiGallery.bulkDelete());
    el('homeBulkDelBtn').addEventListener('click', () => window.MbiGallery.bulkDelete());
    el('bulkZipBtn').addEventListener('click', () => window.MbiGallery.bulkZip());
    el('homeBulkZipBtn').addEventListener('click', () => window.MbiGallery.bulkZip());
    el('bulkPdfBtn').addEventListener('click', () => window.MbiGallery.bulkPdf());
    el('homeBulkPdfBtn').addEventListener('click', () => window.MbiGallery.bulkPdf());
    el('bulkInvertBtn').addEventListener('click', () => window.MbiGallery.bulkInvert());
    el('homeBulkInvertBtn').addEventListener('click', () => window.MbiGallery.bulkInvert());
    el('selectAllBtn').addEventListener('click', () => window.MbiGallery.selectAll(true));
    el('homeSelectAllBtn').addEventListener('click', () => window.MbiGallery.selectAll());

    window.MbiRouter.onViewChange((v) => { if (v === 'settings') refreshDbStats(); });
  }

  function registerCommands() {
    const cmd = window.MbiCommandPalette;
    const showShortcuts = () => {
      window.MbiRouter.switchTo('settings');
      requestAnimationFrame(() => el('keyboardShortcuts').scrollIntoView({ behavior: 'smooth', block: 'center' }));
    };
    cmd.register({ title: 'Open file picker', icon: 'i-upload', shortcut: 'Ctrl/⌘+O', run: () => el('fileInput').click() });
    cmd.register({ title: 'Download selected as ZIP', icon: 'i-download', shortcut: 'Ctrl/⌘+S', run: () => window.MbiGallery.bulkZip() });
    cmd.register({ title: 'Download selected as PDF', icon: 'i-download', run: () => window.MbiGallery.bulkPdf() });
    cmd.register({ title: 'Go to Invert', icon: 'i-invert', run: () => window.MbiRouter.switchTo('invert') });
    cmd.register({ title: 'Go to Gallery', icon: 'i-grid', run: () => window.MbiRouter.switchTo('gallery') });
    cmd.register({ title: 'Go to Settings', icon: 'i-settings', run: () => window.MbiRouter.switchTo('settings') });
    cmd.register({ title: 'Toggle theme', icon: 'i-moon', run: () => el('themeToggle').click() });
    cmd.register({ title: 'Export metadata (JSON)', icon: 'i-clipboard', run: () => exportMetadata() });
    cmd.register({ title: 'Toggle select mode', icon: 'i-check', run: () => window.MbiGallery.toggleSelectMode() });
    cmd.register({ title: 'Show keyboard shortcuts', icon: 'i-command', shortcut: '?', run: showShortcuts });
  }

  async function boot() {
    loadSettings();
    bindUI();
    bindSettings();
    window.MbiLightbox.bind();
    window.MbiEditor.bind();
    window.MbiCommandPalette.bind();
    window.MbiShortcuts.bind();
    registerCommands();

    window.MbiUI.showLoading('Loading stored images…');
    try {
      const stored = await window.MbiDB.getAllImages();
      const items = stored.map((r) => ({
        id: r.id,
        originalName: r.originalName || r.filename,
        filename: r.filename,
        blob: r.blob,
        originalBlob: r.originalBlob,
        thumbBlob: r.thumbBlob || r.blob,
        size: r.size || (r.blob ? r.blob.size : 0),
        width: r.width,
        height: r.height,
        createdAt: r.createdAt || Date.now(),
      }));
      window.MbiGallery.setItems(items);
      refreshDbStats();
      window.MbiUI.setPillStatus('ok', 'Ready');
      window.MbiUI.setStatus(`Loaded ${items.length} stored image${items.length === 1 ? '' : 's'}.`);
    } catch (err) {
      console.error('Boot error:', err);
      window.MbiUI.toast('Failed to load storage.', true);
      window.MbiUI.setPillStatus('error', 'Storage error');
    } finally {
      window.MbiUI.hideLoading();
    }

    // Topbar scroll shadow
    window.addEventListener('scroll', () => {
      document.querySelector('.topbar')?.classList.toggle('scrolled', window.scrollY > 4);
    });

    // Persist request
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persisted().then((persisted) => {
        if (!persisted) navigator.storage.persist().catch(() => {});
      }).catch(() => {});
    }

    console.log('%c MBI Dark · Image Lab ', 'background:#111;color:#fff;font-weight:bold;padding:3px 8px;border-radius:4px;', 'v4.7.4');
  }

  // Expose for other modules
  window.MbiApp = {
    deleteItem,
    getNextId: createImageId,
    isBusy: () => state.busy,
  };

  boot();
})();
