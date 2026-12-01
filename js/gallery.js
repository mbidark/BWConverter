(() => {
  'use strict';
  const state = {
    items: [],
    filtered: [],
    selected: new Set(),
    selectMode: false,
    search: '',
    sort: 'newest',
    liveInverted: new Set(),
    layout: 'grid',
  };
  const listeners = [];
  let bulkActionBusy = false;
  let singleExportBusy = false;
  const MAX_ZIP_EXPORT_BYTES = 128 * 1024 * 1024;
  const galleryEmpty = document.getElementById('galleryEmpty');
  const homeEmpty = document.getElementById('empty');

  const getObjectUrl = (item) => {
    if (!item._previewUrl) item._previewUrl = URL.createObjectURL(item.thumbBlob || item.blob);
    return item._previewUrl;
  };

  const fmtSize = (n) => U.formatBytes(n);

  function buildCard(item) {
    const card = document.createElement('article');
    card.className = 'card' + (state.selected.has(item.id) ? ' selected' : '');
    card.dataset.id = item.id;

    const sel = document.createElement('button');
    sel.className = 'card-select';
    sel.type = 'button';
    sel.setAttribute('aria-label', `${state.selected.has(item.id) ? 'Deselect' : 'Select'} ${item.filename}`);
    sel.setAttribute('aria-pressed', String(state.selected.has(item.id)));
    sel.innerHTML = '<svg class="icon"><use href="#i-check"/></svg>';
    sel.addEventListener('click', (e) => { e.stopPropagation(); toggleSelect(item.id); });
    card.appendChild(sel);

    const head = document.createElement('div');
    head.className = 'card-head';
    const name = document.createElement('div');
    name.className = 'filename';
    name.textContent = item.originalName || item.filename;
    name.title = `${item.originalName || item.filename} — ${fmtSize(item.size)}`;
    const remove = document.createElement('button');
    remove.className = 'remove';
    remove.type = 'button';
    remove.title = 'Delete';
    remove.innerHTML = '<svg class="icon"><use href="#i-x"/></svg>';
    remove.addEventListener('click', (e) => { e.stopPropagation(); window.MbiApp.deleteItem(item.id); });
    head.append(name, remove);

    const preview = document.createElement('div');
    preview.className = 'preview';
    const img = document.createElement('img');
    img.src = getObjectUrl(item);
    img.alt = item.originalName || item.filename;
    img.loading = 'lazy';
    img.style.filter = state.liveInverted.has(item.id) ? 'invert(1)' : '';
    preview.appendChild(img);
    preview.addEventListener('click', () => {
      if (state.selectMode) toggleSelect(item.id);
      else window.MbiLightbox.open(item.id);
    });

    const label = document.createElement('div');
    label.className = 'preview-label';
    label.innerHTML = `<span>${item.width} × ${item.height}</span><span class="meta-right"><svg class="icon"><use href="#i-invert"/></svg>${fmtSize(item.size)}</span>`;

    const foot = document.createElement('div');
    foot.className = 'card-foot';
    const invert = document.createElement('button');
    invert.className = 'btn small';
    invert.type = 'button';
    invert.setAttribute('aria-pressed', String(state.liveInverted.has(item.id)));
    invert.title = state.liveInverted.has(item.id) ? 'Restore original appearance' : 'Invert image';
    invert.innerHTML = `<svg class="icon"><use href="#i-invert"/></svg> ${state.liveInverted.has(item.id) ? 'Restore' : 'Invert'}`;
    invert.addEventListener('click', (e) => { e.stopPropagation(); toggleLiveInvert(item.id); });
    const downloads = document.createElement('div');
    downloads.className = 'download-actions';
    ['png', 'pdf'].forEach((format) => {
      const button = document.createElement('button');
      button.className = 'btn small';
      button.type = 'button';
      button.textContent = format.toUpperCase();
      button.setAttribute('aria-label', `Download ${item.filename} as ${format.toUpperCase()}`);
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        downloadItem(item.id, format);
      });
      downloads.appendChild(button);
    });
    foot.append(invert, downloads);

    card.append(head, preview, label, foot);
    return card;
  }

  function applyFiltersAndSort() {
    const q = state.search.trim().toLowerCase();
    let list = state.items.filter((it) => {
      if (q && !(it.originalName || '').toLowerCase().includes(q) && !(it.filename || '').toLowerCase().includes(q)) return false;
      return true;
    });
    const cmp = {
      newest: (a, b) => b.createdAt - a.createdAt,
      oldest: (a, b) => a.createdAt - b.createdAt,
      'name-asc': (a, b) => (a.filename || '').localeCompare(b.filename || ''),
      'name-desc': (a, b) => (b.filename || '').localeCompare(a.filename || ''),
      'size-desc': (a, b) => (b.size || 0) - (a.size || 0),
      'size-asc': (a, b) => (a.size || 0) - (b.size || 0),
    }[state.sort] || ((a, b) => b.createdAt - a.createdAt);
    list = list.slice().sort(cmp);
    state.filtered = list;
  }

  function render() {
    applyFiltersAndSort();
    const el = document.getElementById('galleryFull');
    el.innerHTML = '';
    if (state.filtered.length === 0) {
      el.appendChild(galleryEmpty);
      galleryEmpty.hidden = false;
    } else {
      const frag = document.createDocumentFragment();
      state.filtered.forEach((it) => frag.appendChild(buildCard(it)));
      el.appendChild(frag);
    }
    // Also render main gallery (active/invert view) with full unfiltered list
    const main = document.getElementById('gallery');
    main.innerHTML = '';
    if (state.items.length === 0) {
      main.appendChild(homeEmpty);
      homeEmpty.hidden = false;
    } else {
      const frag = document.createDocumentFragment();
      state.items.forEach((it) => frag.appendChild(buildCard(it)));
      main.appendChild(frag);
    }
    homeEmpty.hidden = state.items.length > 0;

    document.getElementById('gallery').classList.toggle('list-layout', state.layout === 'list');
    document.getElementById('galleryFull').classList.toggle('list-layout', state.layout === 'list');

    updateBulkBar();
    updateSelectMode();
    updateCounters();
    listeners.forEach((fn) => fn());
  }

  function updateCounters() {
    const empty = state.items.length === 0;
    const badge = document.getElementById('galleryBadge');
    if (badge) badge.textContent = state.items.length;
    const count = document.getElementById('count');
    if (count) count.innerHTML = `<strong>${state.items.length}</strong> image${state.items.length === 1 ? '' : 's'} saved`;
    const stat = document.getElementById('statProcessed');
    if (stat) stat.textContent = state.items.length;
    const size = state.items.reduce((s, i) => s + (i.size || 0) + (i.originalBlob?.size || 0), 0);
    const statS = document.getElementById('statStorage');
    if (statS) statS.textContent = U.formatBytes(size);
    const toggle = document.getElementById('viewToggle');
    if (toggle) toggle.hidden = empty;
  }

  function updateBulkBar() {
    const count = `${state.selected.size} selected`;
    const actionsDisabled = state.selected.size === 0 || bulkActionBusy || singleExportBusy || (window.MbiApp?.isBusy?.() || false);
    [
      {
        bar: 'bulkActions', button: 'selectModeBtn', count: 'bulkCount', selectAll: 'selectAllBtn',
        invert: 'bulkInvertBtn', zip: 'bulkZipBtn', pdf: 'bulkPdfBtn', del: 'bulkDelBtn', visibleOnly: true,
      },
      {
        bar: 'homeBulkActions', button: 'homeSelectModeBtn', count: 'homeBulkCount', selectAll: 'homeSelectAllBtn',
        invert: 'homeBulkInvertBtn', zip: 'homeBulkZipBtn', pdf: 'homeBulkPdfBtn', del: 'homeBulkDelBtn', visibleOnly: false,
      },
    ].forEach((ids) => {
      const bar = document.getElementById(ids.bar);
      const button = document.getElementById(ids.button);
      if (!bar || !button) return;
      bar.hidden = !state.selectMode;
      button.hidden = state.selectMode;
      document.getElementById(ids.count).textContent = count;
      button.disabled = state.items.length === 0;
      const selectAll = document.getElementById(ids.selectAll);
      const allItems = ids.visibleOnly ? state.filtered : state.items;
      const allSelected = allItems.length > 0 && allItems.every((item) => state.selected.has(item.id));
      selectAll.disabled = allItems.length === 0 || allSelected || bulkActionBusy || singleExportBusy;
      selectAll.textContent = allSelected ? 'All selected' : 'Select all';
      document.getElementById(ids.invert).disabled = actionsDisabled;
      document.getElementById(ids.zip).disabled = actionsDisabled || typeof JSZip === 'undefined';
      document.getElementById(ids.pdf).disabled = actionsDisabled;
      document.getElementById(ids.del).disabled = actionsDisabled;
    });
  }

  function updateSelectMode() {
    document.body.classList.toggle('select-mode', state.selectMode);
  }

  function toggleSelectMode(force) {
    state.selectMode = typeof force === 'boolean' ? force : !state.selectMode;
    if (!state.selectMode) state.selected.clear();
    render();
  }

  function toggleSelect(id) {
    if (state.selected.has(id)) state.selected.delete(id);
    else state.selected.add(id);
    render();
  }

  function selectAll(visibleOnly = false) {
    const items = visibleOnly ? state.filtered : state.items;
    if (!items.length) return;
    state.selectMode = true;
    items.forEach((item) => state.selected.add(item.id));
    render();
  }

  function bulkInvert() {
    if (!state.selected.size || bulkActionBusy) return;
    const shouldInvert = [...state.selected].some((id) => !state.liveInverted.has(id));
    state.selected.forEach((id) => {
      if (shouldInvert) state.liveInverted.add(id);
      else state.liveInverted.delete(id);
    });
    render();
    window.MbiUI.toast(shouldInvert ? 'Selected images inverted.' : 'Original appearance restored.');
  }

  function toggleLiveInvert(id) {
    if (state.liveInverted.has(id)) state.liveInverted.delete(id);
    else state.liveInverted.add(id);
    render();
  }

  async function getDownload(item) {
    if (!state.liveInverted.has(item.id)) return { blob: item.blob, filename: item.filename };
    const result = await window.MbiProcessor.applyFiltersToBlob(item.blob, { invert: true });
    const base = item.filename.replace(/\.[^.]+$/, '') + '_inverted';
    const filename = U.uniqueName(base, state.items.map((image) => image.filename));
    return { blob: result.blob, filename };
  }

  async function downloadItem(id, format = 'png') {
    if (bulkActionBusy || singleExportBusy) {
      window.MbiUI.toast('Wait until the current export finishes.', true);
      return;
    }
    if (window.MbiApp.isBusy()) {
      window.MbiUI.toast('Wait until the current operation finishes before downloading images.', true);
      return;
    }
    const item = state.items.find((image) => image.id === id);
    if (!item) {
      window.MbiUI.toast('That image is no longer available.', true);
      return;
    }
    singleExportBusy = true;
    updateBulkBar();
    try {
      const download = await getDownload(item);
      if (format === 'pdf') {
        const blob = await window.MbiPdfExport.createPdf([download]);
        const filename = download.filename.replace(/\.png$/i, '') + '.pdf';
        U.downloadBlob(blob, filename);
        window.MbiUI.toast(`Downloading ${filename}`);
      } else {
        U.downloadBlob(download.blob, download.filename);
        window.MbiUI.toast(`Downloading ${download.filename}`);
      }
    } catch (err) {
      console.error(`Could not download image ${item.filename}:`, err);
      window.MbiUI.toast(`Download failed: ${err.message}`, true);
    } finally {
      singleExportBusy = false;
      updateBulkBar();
    }
  }

  async function bulkDelete() {
    if (!state.selected.size) return;
    if (bulkActionBusy || singleExportBusy) {
      window.MbiUI.toast('Wait until the current selected-image operation finishes.', true);
      return;
    }
    if (window.MbiApp.isBusy()) {
      window.MbiUI.toast('Wait until the current operation finishes before deleting images.', true);
      return;
    }
    if (!confirm(`Delete ${state.selected.size} image(s) permanently?`)) return;
    const failed = [];
    bulkActionBusy = true;
    updateBulkBar();
    window.MbiUI.showLoading('Deleting selected images…');
    try {
      for (const id of [...state.selected]) {
        try {
          await window.MbiDB.deleteImage(id);
        } catch (err) {
          console.error(`Could not delete image ${id}:`, err);
          failed.push(id);
          continue;
        }
        const idx = state.items.findIndex((i) => i.id === id);
        if (idx !== -1) { const [it] = state.items.splice(idx, 1); if (it._previewUrl) URL.revokeObjectURL(it._previewUrl); }
        state.liveInverted.delete(id);
        state.selected.delete(id);
      }
    } finally {
      bulkActionBusy = false;
      window.MbiUI.hideLoading();
      updateBulkBar();
    }
    if (failed.length === 0) state.selectMode = false;
    window.MbiUI.toast(failed.length ? `${failed.length} image(s) could not be deleted; selection kept for retry.` : 'Deleted selected images.', failed.length > 0);
    render();
  }

  async function bulkZip() {
    if (!state.selected.size) {
      window.MbiUI.toast('Select one or more images before downloading a ZIP.', true);
      return;
    }
    if (bulkActionBusy || singleExportBusy) {
      window.MbiUI.toast('Wait until the current export finishes.', true);
      return;
    }
    if (window.MbiApp.isBusy()) {
      window.MbiUI.toast('Wait until the current operation finishes before building a ZIP.', true);
      return;
    }
    if (typeof JSZip === 'undefined') { window.MbiUI.toast('ZIP unavailable.', true); return; }
    bulkActionBusy = true;
    updateBulkBar();
    window.MbiUI.showLoading('Building ZIP…');
    try {
      const selectedItems = [...state.selected]
        .map((id) => state.items.find((item) => item.id === id))
        .filter(Boolean);
      const totalBytes = selectedItems.reduce((sum, item) => sum + (item.blob?.size || 0), 0);
      if (totalBytes > MAX_ZIP_EXPORT_BYTES) {
        throw new Error('Selected files exceed the 128 MB ZIP export limit. Select fewer images and try again.');
      }
      const zip = new JSZip();
      let outputBytes = 0;
      for (const item of selectedItems) {
        const download = await getDownload(item);
        outputBytes += download.blob.size;
        if (outputBytes > MAX_ZIP_EXPORT_BYTES) {
          throw new Error('Generated files exceed the 128 MB ZIP export limit. Select fewer images and try again.');
        }
        zip.file(download.filename, download.blob);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      U.downloadBlob(blob, 'mbi-dark-selected.zip');
      window.MbiUI.toast('ZIP download started.');
    } catch (e) {
      console.error('Selected ZIP failed:', e);
      window.MbiUI.toast(`ZIP failed: ${e.message}`, true);
    }
    finally { bulkActionBusy = false; window.MbiUI.hideLoading(); updateBulkBar(); }
  }

  async function bulkPdf() {
    if (!state.selected.size) {
      window.MbiUI.toast('Select one or more images before downloading a PDF.', true);
      return;
    }
    if (bulkActionBusy || singleExportBusy) {
      window.MbiUI.toast('Wait until the current export finishes.', true);
      return;
    }
    if (window.MbiApp.isBusy()) {
      window.MbiUI.toast('Wait until the current operation finishes before building a PDF.', true);
      return;
    }
    const selectedIds = [...state.selected];
    bulkActionBusy = true;
    updateBulkBar();
    window.MbiUI.showLoading('Building PDF…');
    try {
      const downloads = [];
      for (const id of selectedIds) {
        const item = state.items.find((image) => image.id === id);
        if (item) downloads.push(await getDownload(item));
      }
      const blob = await window.MbiPdfExport.createPdf(downloads);
      U.downloadBlob(blob, 'mbi-dark-selected-images.pdf');
      window.MbiUI.toast('PDF download started.');
    } catch (err) {
      console.error('Selected PDF failed:', err);
      window.MbiUI.toast(`PDF export failed: ${err.message}`, true);
    } finally {
      bulkActionBusy = false;
      window.MbiUI.hideLoading();
      updateBulkBar();
    }
  }

  /* Public API */
  window.MbiGallery = {
    state,
    setItems(items) {
      state.items = items;
      const itemIds = new Set(items.map((item) => item.id));
      state.liveInverted.forEach((id) => { if (!itemIds.has(id)) state.liveInverted.delete(id); });
      state.selected.forEach((id) => { if (!itemIds.has(id)) state.selected.delete(id); });
      if (state.selected.size === 0) state.selectMode = false;
      render();
    },
    addItem(item) { state.items.unshift(item); render(); },
    removeItem(id) {
      const idx = state.items.findIndex((i) => i.id === id);
      if (idx !== -1) { const [it] = state.items.splice(idx, 1); if (it._previewUrl) URL.revokeObjectURL(it._previewUrl); }
      state.selected.delete(id);
      state.liveInverted.delete(id);
      render();
    },
    render,
    toggleSelectMode,
    selectAll,
    bulkDelete,
    bulkZip,
    bulkPdf,
    bulkInvert,
    downloadItem,
    getItems: () => state.items,
    getSelected: () => [...state.selected],
    setLayout(layout) {
      state.layout = layout;
      document.querySelectorAll('.view-toggle-btn').forEach((button) => button.classList.toggle('active', button.dataset.layout === layout));
      render();
    },
    setSearch(q) { state.search = q; render(); },
    setSort(s) { state.sort = s; render(); },
    toggleLiveInvert,
    isLiveInverted: (id) => state.liveInverted.has(id),
    isBusy: () => bulkActionBusy || singleExportBusy,
    getDownload,
    onUpdate(fn) { listeners.push(fn); },
  };
})();
