(() => {
  'use strict';
  const state = {
    item: null,
    originalImg: null,
    usingOriginalColor: false,
    history: [],
    historyIndex: -1,
    activeTab: 'filters',
    pendingFilters: {},
    pendingTransform: { rotate: 0, flipH: false, flipV: false, crop: null, perspective: null },
    cropMode: false,
    aspectCropMode: false,
    cropPreset: 'free',
    activeCropAspectRatio: null,
    cropDraft: null,
    cropDrag: null,
    zoom: 1,
    previewValid: false,
    saving: false,
  };
  let closeTimer = null;
  const MIN_ZOOM = 0.5;
  const MAX_ZOOM = 4;

  const el = (id) => document.getElementById(id);

  const CROP_PRESETS = [
    { key: 'a4', label: 'A4 · 210 × 297 mm', ratio: 210 / 297 },
    { key: 'legal', label: 'US Legal · 8.5 × 14 in', ratio: 8.5 / 14 },
    { key: 'id-card', label: 'ID Card (CR80) · 85.6 × 54 mm', ratio: 85.6 / 54 },
    { key: 'id-35x45', label: 'ID / Passport · 35 × 45 mm', ratio: 35 / 45 },
    { key: 'passport-45x55', label: 'Bangladesh Passport · 45 × 55 mm', ratio: 45 / 55 },
    { key: 'passport-2x2', label: 'US Passport · 2 × 2 in', ratio: 1 },
    { key: 'square', label: 'Square · 1 × 1', ratio: 1 },
    { key: 'free', label: 'Free', ratio: null },
    { key: 'photo-3.5x5', label: 'Photo · 3.5 × 5 in', ratio: 3.5 / 5 },
    { key: 'photo-5x3.5', label: 'Photo Landscape · 5 × 3.5 in', ratio: 5 / 3.5 },
    { key: 'photo-4x6', label: 'Photo · 4 × 6 in', ratio: 4 / 6 },
    { key: 'photo-6x4', label: 'Photo Landscape · 6 × 4 in', ratio: 6 / 4 },
    { key: 'photo-10x15cm', label: 'Photo · 10 × 15 cm', ratio: 10 / 15 },
    { key: 'photo-5x7', label: 'Photo · 5 × 7 in', ratio: 5 / 7 },
    { key: 'photo-7x5', label: 'Photo Landscape · 7 × 5 in', ratio: 7 / 5 },
    { key: 'photo-13x18cm', label: 'Photo · 13 × 18 cm', ratio: 13 / 18 },
    { key: 'photo-8x10', label: 'Photo · 8 × 10 in', ratio: 8 / 10 },
    { key: 'photo-10x8', label: 'Photo Landscape · 10 × 8 in', ratio: 10 / 8 },
    { key: 'photo-20x25cm', label: 'Photo · 20 × 25 cm', ratio: 20 / 25 },
    { key: 'a0', label: 'A0 · 841 × 1189 mm', ratio: 841 / 1189 },
    { key: 'a0-landscape', label: 'A0 Landscape · 1189 × 841 mm', ratio: 1189 / 841 },
    { key: 'a1', label: 'A1 · 594 × 841 mm', ratio: 594 / 841 },
    { key: 'a1-landscape', label: 'A1 Landscape · 841 × 594 mm', ratio: 841 / 594 },
    { key: 'a2', label: 'A2 · 420 × 594 mm', ratio: 420 / 594 },
    { key: 'a2-landscape', label: 'A2 Landscape · 594 × 420 mm', ratio: 594 / 420 },
    { key: 'a3', label: 'A3 · 297 × 420 mm', ratio: 297 / 420 },
    { key: 'a3-landscape', label: 'A3 Landscape · 420 × 297 mm', ratio: 420 / 297 },
    { key: 'a4-landscape', label: 'A4 Landscape · 297 × 210 mm', ratio: 297 / 210 },
    { key: 'a5', label: 'A5 · 148 × 210 mm', ratio: 148 / 210 },
    { key: 'a5-landscape', label: 'A5 Landscape · 210 × 148 mm', ratio: 210 / 148 },
    { key: 'a6', label: 'A6 · 105 × 148 mm', ratio: 105 / 148 },
    { key: 'a6-landscape', label: 'A6 Landscape · 148 × 105 mm', ratio: 148 / 105 },
    { key: 'a7', label: 'A7 · 74 × 105 mm', ratio: 74 / 105 },
    { key: 'a7-landscape', label: 'A7 Landscape · 105 × 74 mm', ratio: 105 / 74 },
    { key: 'b4', label: 'B4 · 250 × 353 mm', ratio: 250 / 353 },
    { key: 'b4-landscape', label: 'B4 Landscape · 353 × 250 mm', ratio: 353 / 250 },
    { key: 'b5', label: 'B5 · 176 × 250 mm', ratio: 176 / 250 },
    { key: 'b5-landscape', label: 'B5 Landscape · 250 × 176 mm', ratio: 250 / 176 },
    { key: 'letter', label: 'US Letter · 8.5 × 11 in', ratio: 8.5 / 11 },
    { key: 'letter-landscape', label: 'US Letter Landscape · 11 × 8.5 in', ratio: 11 / 8.5 },
    { key: 'legal-landscape', label: 'US Legal Landscape · 14 × 8.5 in', ratio: 14 / 8.5 },
    { key: 'tabloid', label: 'US Tabloid · 11 × 17 in', ratio: 11 / 17 },
    { key: 'tabloid-landscape', label: 'US Tabloid Landscape · 17 × 11 in', ratio: 17 / 11 },
    { key: 'executive', label: 'US Executive · 7.25 × 10.5 in', ratio: 7.25 / 10.5 },
    { key: 'statement', label: 'US Statement · 5.5 × 8.5 in', ratio: 5.5 / 8.5 },
    { key: 'envelope-dl', label: 'Envelope DL · 110 × 220 mm', ratio: 110 / 220 },
    { key: 'envelope-c5', label: 'Envelope C5 · 162 × 229 mm', ratio: 162 / 229 },
    { key: 'envelope-10', label: 'US Envelope #10 · 4.125 × 9.5 in', ratio: 4.125 / 9.5 },
  ];

  const FILTER_DEFS = [
    { key: 'brightness', label: 'Brightness', min: 0, max: 200, def: 100, unit: '%' },
    { key: 'contrast', label: 'Contrast', min: 0, max: 200, def: 100, unit: '%' },
    { key: 'saturate', label: 'Saturation', min: 0, max: 200, def: 100, unit: '%' },
    { key: 'hueRotate', label: 'Hue', min: -180, max: 180, def: 0, unit: '°' },
    { key: 'blur', label: 'Blur', min: 0, max: 20, def: 0, unit: 'px' },
    { key: 'sharpen', label: 'Sharpen', min: 0, max: 100, def: 0, unit: '%' },
    { key: 'grayscale', label: 'Grayscale', type: 'toggle' },
    { key: 'sepia', label: 'Sepia', type: 'toggle' },
    { key: 'invert', label: 'Invert', type: 'toggle' },
  ];

  const PRESETS = {
    None: {},
    Noir: { grayscale: true, contrast: 130 },
    Vintage: { sepia: true, contrast: 90, brightness: 110 },
    Cyberpunk: { hueRotate: 180, saturate: 200, contrast: 120 },
    'X-Ray': { invert: true, contrast: 140 },
    Cool: { hueRotate: 30, saturate: 130 },
    Warm: { hueRotate: -20, saturate: 140, brightness: 105 },
    Fade: { contrast: 85, brightness: 110, saturate: 80 },
  };

  async function open(item) {
    try {
      state.originalImg = await U.loadImageFromBlob(item.blob);
    } catch (err) {
      window.MbiUI.toast(`Could not open image for editing: ${err.message}`, true);
      return;
    }
    clearTimeout(closeTimer);
    closeTimer = null;
    state.item = item;
    state.usingOriginalColor = false;
    state.pendingFilters = {};
    state.pendingTransform = { rotate: 0, flipH: false, flipV: false, crop: null, perspective: null };
    state.cropMode = false;
    state.aspectCropMode = false;
    state.cropPreset = 'free';
    state.activeCropAspectRatio = null;
    state.cropDraft = null;
    state.cropDrag = null;
    state.zoom = 1;
    state.previewValid = false;
    state.history = [];
    state.historyIndex = -1;
    state.activeTab = 'filters';
    el('editorTitle').textContent = `Editing: ${item.filename}`;
    el('editor').hidden = false;
    requestAnimationFrame(() => el('editor').classList.add('show'));
    document.body.style.overflow = 'hidden';
    setActiveTab('filters');
    if (!redraw()) {
      close();
      return;
    }
    pushHistory();
  }

  function close() {
    const editor = el('editor');
    editor.classList.remove('show');
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      editor.hidden = true;
      if (el('lightbox').hidden) document.body.style.overflow = '';
    }, 220);
  }

  function setActiveTab(tab) {
    if (state.cropMode && tab !== 'transform') return;
    state.activeTab = tab;
    document.querySelectorAll('.editor-tab').forEach((t) => {
      t.disabled = state.cropMode && t.dataset.tab !== 'transform';
      t.classList.toggle('active', t.dataset.tab === tab);
    });
    renderPanel();
  }

  function renderPanel() {
    document.querySelectorAll('.editor-tab').forEach((tab) => {
      tab.disabled = state.cropMode && tab.dataset.tab !== 'transform';
    });
    const body = el('editorTabBody');
    body.innerHTML = '';
    if (state.activeTab === 'filters') renderFiltersPanel(body);
    else if (state.activeTab === 'transform') renderTransformPanel(body);
  }

  function renderFiltersPanel(body) {
    const restoreColor = document.createElement('button');
    restoreColor.className = 'btn ghost editor-restore-color';
    restoreColor.type = 'button';
    restoreColor.textContent = 'Restore original color';
    restoreColor.addEventListener('click', restoreOriginalColor);
    body.appendChild(restoreColor);

    const presetWrap = document.createElement('div');
    presetWrap.className = 'editor-ctrl';
    presetWrap.innerHTML = '<div class="editor-ctrl-label">Presets</div>';
    const grid = document.createElement('div');
    grid.className = 'editor-presets';
    Object.keys(PRESETS).forEach((name) => {
      const btn = document.createElement('button');
      btn.className = 'editor-preset';
      btn.type = 'button';
      btn.textContent = name;
      btn.addEventListener('click', () => {
        state.pendingFilters = { ...PRESETS[name] };
        document.querySelectorAll('.editor-preset').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        pushHistory();
        redraw();
      });
      grid.appendChild(btn);
    });
    presetWrap.appendChild(grid);
    body.appendChild(presetWrap);

    FILTER_DEFS.forEach((def) => {
      if (def.type === 'toggle') {
        const ctrl = document.createElement('div');
        ctrl.className = 'editor-ctrl';
        const label = document.createElement('label');
        label.className = 'editor-ctrl-label';
        label.style.cursor = 'pointer';
        label.innerHTML = `<span>${def.label}</span><input type="checkbox" ${state.pendingFilters[def.key] ? 'checked' : ''} style="width:auto;cursor:pointer">`;
        label.querySelector('input').addEventListener('change', (e) => {
          if (e.target.checked) state.pendingFilters[def.key] = true;
          else delete state.pendingFilters[def.key];
          pushHistory();
          redraw();
        });
        ctrl.appendChild(label);
        body.appendChild(ctrl);
      } else {
        const ctrl = document.createElement('div');
        ctrl.className = 'editor-ctrl';
        const val = state.pendingFilters[def.key] ?? def.def;
        ctrl.innerHTML = `
          <div class="editor-ctrl-label"><span>${def.label}</span><span class="val">${val}${def.unit}</span></div>
          <input type="range" min="${def.min}" max="${def.max}" value="${val}">
        `;
        const range = ctrl.querySelector('input');
        const valEl = ctrl.querySelector('.val');
        range.addEventListener('input', (e) => {
          const v = parseInt(e.target.value, 10);
          valEl.textContent = `${v}${def.unit}`;
          state.pendingFilters[def.key] = v;
          redraw();
        });
        range.addEventListener('change', pushHistory);
        body.appendChild(ctrl);
      }
    });
  }

  function renderTransformPanel(body) {
    const cropPresetControl = document.createElement('div');
    cropPresetControl.className = 'editor-ctrl editor-crop-preset-control';
    const cropPresetLabel = document.createElement('div');
    cropPresetLabel.className = 'editor-ctrl-label';
    cropPresetLabel.textContent = 'Output crop size';
    const cropPresetTrigger = document.createElement('button');
    cropPresetTrigger.className = 'editor-crop-preset-trigger';
    cropPresetTrigger.type = 'button';
    cropPresetTrigger.setAttribute('aria-haspopup', 'listbox');
    cropPresetTrigger.setAttribute('aria-expanded', 'false');
    cropPresetTrigger.disabled = state.cropMode && !state.aspectCropMode;
    const selectedPreset = CROP_PRESETS.find(({ key }) => key === state.cropPreset) || CROP_PRESETS[0];
    const selectedLabel = document.createElement('span');
    selectedLabel.textContent = selectedPreset.label;
    const caret = document.createElement('span');
    caret.className = 'editor-crop-preset-caret';
    caret.setAttribute('aria-hidden', 'true');
    caret.textContent = '⌄';
    cropPresetTrigger.append(selectedLabel, caret);

    const cropPresetMenu = document.createElement('div');
    cropPresetMenu.className = 'editor-crop-preset-menu';
    cropPresetMenu.id = 'editorCropPresetMenu';
    cropPresetMenu.setAttribute('role', 'listbox');
    cropPresetMenu.setAttribute('aria-label', 'Print crop size options');
    cropPresetMenu.hidden = true;
    CROP_PRESETS.forEach(({ key, label }) => {
      const option = document.createElement('button');
      option.className = 'editor-crop-preset-option';
      option.type = 'button';
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(state.cropPreset === key));
      option.textContent = label;
      option.addEventListener('click', () => {
        state.cropPreset = key;
        selectedLabel.textContent = label;
        if (state.aspectCropMode) {
          state.activeCropAspectRatio = CROP_PRESETS.find((preset) => preset.key === key).ratio;
          if (state.activeCropAspectRatio) {
            const xs = state.cropDraft.map((point) => point.x);
            const ys = state.cropDraft.map((point) => point.y);
            state.cropDraft = getCenteredAspectRect(state.activeCropAspectRatio, {
              x: Math.min(...xs),
              y: Math.min(...ys),
              w: Math.max(...xs) - Math.min(...xs),
              h: Math.max(...ys) - Math.min(...ys),
            });
          }
          updateCropOverlay();
        }
        cropPresetMenu.querySelectorAll('[role="option"]').forEach((entry) => {
          entry.setAttribute('aria-selected', String(entry === option));
        });
        cropPresetMenu.hidden = true;
        cropPresetTrigger.setAttribute('aria-expanded', 'false');
        cropPresetTrigger.focus();
      });
      cropPresetMenu.appendChild(option);
    });
    const closePresetMenu = (returnFocus = false) => {
      cropPresetMenu.hidden = true;
      cropPresetTrigger.setAttribute('aria-expanded', 'false');
      if (returnFocus) cropPresetTrigger.focus();
    };
    cropPresetTrigger.addEventListener('click', () => {
      cropPresetMenu.hidden = !cropPresetMenu.hidden;
      cropPresetTrigger.setAttribute('aria-expanded', String(!cropPresetMenu.hidden));
      if (!cropPresetMenu.hidden) {
        (cropPresetMenu.querySelector('[aria-selected="true"]') || cropPresetMenu.firstElementChild).focus();
      }
    });
    cropPresetMenu.addEventListener('keydown', (event) => {
      const options = [...cropPresetMenu.querySelectorAll('[role="option"]')];
      const index = options.indexOf(document.activeElement);
      if (event.key === 'Escape') {
        event.preventDefault();
        closePresetMenu(true);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        const next = event.key === 'Home' ? 0
          : event.key === 'End' ? options.length - 1
            : (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        options[next].focus();
      }
    });
    cropPresetLabel.appendChild(cropPresetTrigger);
    cropPresetControl.append(cropPresetLabel, cropPresetMenu);
    const cropPresetHint = document.createElement('p');
    cropPresetHint.className = 'settings-desc';
    cropPresetHint.textContent = 'Set the corners first, then choose a size to fit the crop. You can also choose a size before starting.';
    cropPresetControl.appendChild(cropPresetHint);
    body.appendChild(cropPresetControl);

    const cropHelp = document.createElement('p');
    cropHelp.className = 'settings-desc editor-crop-help';
    cropHelp.textContent = 'Move the box or drag its corners. Choosing a size fits the crop to that ratio.';
    body.appendChild(cropHelp);

    const aspectCropButton = document.createElement('button');
    aspectCropButton.className = 'btn primary editor-start-crop';
    aspectCropButton.type = 'button';
    aspectCropButton.textContent = state.aspectCropMode ? 'Apply crop' : 'Start crop';
    aspectCropButton.disabled = state.cropMode && !state.aspectCropMode;
    aspectCropButton.addEventListener('click', () => {
      if (state.aspectCropMode) applyCrop();
      else {
        const preset = CROP_PRESETS.find(({ key }) => key === state.cropPreset);
        startAspectCrop(preset?.ratio ?? null);
      }
    });
    body.appendChild(aspectCropButton);

    if (state.cropMode) {
      const cancelCropButton = document.createElement('button');
      cancelCropButton.className = 'btn editor-cancel-crop';
      cancelCropButton.type = 'button';
      cancelCropButton.textContent = 'Cancel crop';
      cancelCropButton.addEventListener('click', cancelCrop);
      body.appendChild(cancelCropButton);
    }

    const advancedTools = document.createElement('details');
    advancedTools.className = 'editor-advanced-tools';
    advancedTools.open = state.cropMode && !state.aspectCropMode;
    const advancedSummary = document.createElement('summary');
    advancedSummary.textContent = 'Perspective & transform (advanced)';
    advancedTools.appendChild(advancedSummary);
    body.appendChild(advancedTools);

    const angle = document.createElement('div');
    angle.className = 'editor-ctrl';
    angle.innerHTML = `
      <div class="editor-ctrl-label"><span>Straighten</span><span class="val">${state.pendingTransform.rotate.toFixed(1)}°</span></div>
      <input type="range" min="-180" max="180" step="0.1" value="${state.pendingTransform.rotate}">
    `;
    const angleRange = angle.querySelector('input');
    const angleValue = angle.querySelector('.val');
    angleRange.addEventListener('input', (e) => {
      state.pendingTransform.rotate = parseFloat(e.target.value);
      angleValue.textContent = `${state.pendingTransform.rotate.toFixed(1)}°`;
      redraw();
    });
    angleRange.addEventListener('change', pushHistory);
    advancedTools.appendChild(angle);

    const rotRow = document.createElement('div');
    rotRow.className = 'editor-btn-row';
    ['-90', '90'].forEach((deg) => {
      const btn = document.createElement('button');
      btn.className = 'btn';
      btn.type = 'button';
      btn.innerHTML = `<svg class="icon"><use href="#i-rotate"/></svg> ${deg}°`;
      btn.addEventListener('click', () => {
        state.pendingTransform.rotate = ((state.pendingTransform.rotate + parseInt(deg, 10) + 180) % 360 + 360) % 360 - 180;
        pushHistory();
        renderPanel();
        redraw();
      });
      rotRow.appendChild(btn);
    });
    advancedTools.appendChild(rotRow);

    const flipRow = document.createElement('div');
    flipRow.className = 'editor-btn-row';
    const flipH = document.createElement('button');
    flipH.className = 'btn';
    flipH.type = 'button';
    flipH.innerHTML = '<svg class="icon"><use href="#i-image"/></svg> Flip H';
    flipH.addEventListener('click', () => { state.pendingTransform.flipH = !state.pendingTransform.flipH; pushHistory(); redraw(); });
    const flipV = document.createElement('button');
    flipV.className = 'btn';
    flipV.type = 'button';
    flipV.innerHTML = '<svg class="icon"><use href="#i-image"/></svg> Flip V';
    flipV.addEventListener('click', () => { state.pendingTransform.flipV = !state.pendingTransform.flipV; pushHistory(); redraw(); });
    flipRow.append(flipH, flipV);
    advancedTools.appendChild(flipRow);

    const reset = document.createElement('button');
    reset.className = 'btn';
    reset.type = 'button';
    reset.style.width = '100%';
    reset.style.justifyContent = 'center';
    reset.innerHTML = '<svg class="icon"><use href="#i-undo"/></svg> Reset transform';
    reset.addEventListener('click', () => {
      state.cropMode = false;
      state.aspectCropMode = false;
      state.activeCropAspectRatio = null;
      state.cropDraft = null;
      state.pendingTransform = { rotate: 0, flipH: false, flipV: false, crop: null, perspective: null };
      el('editorSave').disabled = false;
      updateStageActions();
      pushHistory();
      renderPanel();
      redraw();
    });
    advancedTools.appendChild(reset);

    const cropActions = document.createElement('div');
    cropActions.className = 'editor-btn-row editor-crop-actions';
    const cropButton = document.createElement('button');
    cropButton.className = 'btn';
    cropButton.type = 'button';
    cropButton.textContent = state.cropMode && !state.aspectCropMode ? 'Adjusting corners…' : 'Perspective crop';
    cropButton.disabled = state.cropMode;
    cropButton.addEventListener('click', () => startCrop());
    const applyCropButton = document.createElement('button');
    applyCropButton.className = 'btn primary';
    applyCropButton.type = 'button';
    applyCropButton.textContent = 'Apply perspective';
    applyCropButton.disabled = !state.cropMode || state.aspectCropMode;
    applyCropButton.addEventListener('click', applyCrop);
    const cropHint = document.createElement('p');
    cropHint.className = 'settings-desc';
    cropHint.textContent = 'Drag each corner to square up a tilted photo.';
    advancedTools.appendChild(cropHint);
    cropActions.append(cropButton, applyCropButton);
    advancedTools.appendChild(cropActions);

    const resetCropButton = document.createElement('button');
    resetCropButton.className = 'btn';
    resetCropButton.type = 'button';
    resetCropButton.style.width = '100%';
    resetCropButton.style.justifyContent = 'center';
    resetCropButton.textContent = 'Reset crop';
    resetCropButton.disabled = !state.pendingTransform.crop && !state.pendingTransform.perspective && !state.cropMode;
    resetCropButton.addEventListener('click', resetCrop);
    advancedTools.appendChild(resetCropButton);
  }

  function startCrop() {
    if (state.cropMode) return;
    state.cropMode = true;
    state.aspectCropMode = false;
    state.activeTab = 'transform';
    if (state.pendingTransform.perspective) {
      state.cropDraft = state.pendingTransform.perspective.map((point) => ({ ...point }));
    } else {
      const crop = state.pendingTransform.crop || { x: 0.06, y: 0.06, w: 0.88, h: 0.88 };
      state.cropDraft = [
        { x: crop.x, y: crop.y },
        { x: crop.x + crop.w, y: crop.y },
        { x: crop.x + crop.w, y: crop.y + crop.h },
        { x: crop.x, y: crop.y + crop.h },
      ];
    }
    el('editorSave').disabled = true;
    updateStageActions();
    renderPanel();
    redraw();
  }

  function getAspectRect(anchor, point, ratio, directionX = Math.sign(point.x - anchor.x), directionY = Math.sign(point.y - anchor.y)) {
    directionX ||= 1;
    directionY ||= 1;
    const canvas = el('editorCanvas');
    const normalizedHeightPerWidth = canvas.width / canvas.height / ratio;
    const roomX = directionX > 0 ? 1 - anchor.x : anchor.x;
    const roomY = directionY > 0 ? 1 - anchor.y : anchor.y;
    const maxWidth = Math.min(roomX, roomY / normalizedHeightPerWidth);
    const width = Math.min(Math.max(Math.abs(point.x - anchor.x), Math.abs(point.y - anchor.y) / normalizedHeightPerWidth), maxWidth);
    const height = width * normalizedHeightPerWidth;
    const other = { x: anchor.x + directionX * width, y: anchor.y + directionY * height };
    const left = Math.min(anchor.x, other.x);
    const top = Math.min(anchor.y, other.y);
    const right = Math.max(anchor.x, other.x);
    const bottom = Math.max(anchor.y, other.y);
    return [
      { x: left, y: top }, { x: right, y: top },
      { x: right, y: bottom }, { x: left, y: bottom },
    ];
  }

  function getCenteredAspectRect(ratio, bounds = { x: 0, y: 0, w: 1, h: 1 }) {
    const canvas = el('editorCanvas');
    const heightPerWidth = canvas.width / canvas.height / ratio;
    const width = Math.min(bounds.w, bounds.h / heightPerWidth);
    const height = width * heightPerWidth;
    const left = bounds.x + (bounds.w - width) / 2;
    const top = bounds.y + (bounds.h - height) / 2;
    return [
      { x: left, y: top }, { x: left + width, y: top },
      { x: left + width, y: top + height }, { x: left, y: top + height },
    ];
  }

  function startAspectCrop(ratio) {
    if (state.cropMode) return;
    state.cropMode = true;
    state.aspectCropMode = true;
    state.activeCropAspectRatio = ratio;
    state.activeTab = 'transform';
    if (!redraw()) {
      state.cropMode = false;
      state.aspectCropMode = false;
      state.activeCropAspectRatio = null;
      updateStageActions();
      renderPanel();
      return;
    }
    state.cropDraft = ratio
      ? getCenteredAspectRect(ratio)
      : [
        { x: 0.06, y: 0.06 }, { x: 0.94, y: 0.06 },
        { x: 0.94, y: 0.94 }, { x: 0.06, y: 0.94 },
      ];
    el('editorSave').disabled = true;
    updateStageActions();
    renderPanel();
    redraw();
  }

  function applyCrop() {
    if (!state.cropMode || !state.cropDraft) return;
    if (!window.MbiPerspective.isValidQuad(state.cropDraft)) {
      window.MbiUI.toast('Keep the four crop corners inside the image without crossing them.', true);
      return;
    }
    if (state.aspectCropMode) {
      const xs = state.cropDraft.map((point) => point.x);
      const ys = state.cropDraft.map((point) => point.y);
      const previousCrop = state.pendingTransform.crop;
      state.pendingTransform.crop = {
        x: Math.min(...xs),
        y: Math.min(...ys),
        w: Math.max(...xs) - Math.min(...xs),
        h: Math.max(...ys) - Math.min(...ys),
      };
      state.cropMode = false;
      state.aspectCropMode = false;
      if (!redraw()) {
        state.pendingTransform.crop = previousCrop;
        state.cropMode = true;
        state.aspectCropMode = true;
        el('editorSave').disabled = true;
        updateStageActions();
        renderPanel();
        redraw();
        return;
      }
      state.cropDraft = null;
      state.activeCropAspectRatio = null;
      el('editorSave').disabled = false;
      updateStageActions();
      pushHistory();
      renderPanel();
      return;
    }
    const previousPerspective = state.pendingTransform.perspective;
    const previousCrop = state.pendingTransform.crop;
    state.pendingTransform.perspective = state.cropDraft.map((point) => ({ ...point }));
    state.pendingTransform.crop = null;
    state.cropMode = false;
    state.aspectCropMode = false;
    if (!redraw()) {
      state.pendingTransform.perspective = previousPerspective;
      state.pendingTransform.crop = previousCrop;
      state.cropMode = true;
      el('editorSave').disabled = true;
      updateStageActions();
      renderPanel();
      redraw();
      return;
    }
    state.cropDraft = null;
    el('editorSave').disabled = false;
    updateStageActions();
    pushHistory();
    renderPanel();
  }

  function cancelCrop() {
    state.cropMode = false;
    state.aspectCropMode = false;
    state.activeCropAspectRatio = null;
    state.cropDraft = null;
    state.cropDrag = null;
    el('editorSave').disabled = false;
    updateStageActions();
    renderPanel();
    redraw();
  }

  function resetCrop() {
    state.cropMode = false;
    state.aspectCropMode = false;
    state.activeCropAspectRatio = null;
    state.cropDraft = null;
    state.cropDrag = null;
    state.pendingTransform.crop = null;
    state.pendingTransform.perspective = null;
    el('editorSave').disabled = false;
    updateStageActions();
    pushHistory();
    renderPanel();
    redraw();
  }

  function updateStageActions() {
    const cropButton = el('editorQuickCrop');
    cropButton.disabled = state.cropMode || !state.originalImg;
    cropButton.title = state.cropMode ? 'Finish or cancel the current crop' : 'Start perspective crop';
    const cropLabel = state.cropMode ? 'Cropping…' : 'Crop';
    if (cropButton.dataset.label !== cropLabel) {
      cropButton.innerHTML = `<svg class="icon"><use href="#i-crop"/></svg> ${cropLabel}`;
      cropButton.dataset.label = cropLabel;
    }
    el('editorZoomOut').disabled = state.zoom <= MIN_ZOOM;
    el('editorZoomIn').disabled = state.zoom >= MAX_ZOOM;
    el('editorZoomLevel').textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function updateCanvasViewport(preserveCenter = false) {
    const canvas = el('editorCanvas');
    const viewport = el('editorCanvasViewport');
    if (!canvas.width || !canvas.height || !viewport.clientWidth || !viewport.clientHeight) return;

    const centerX = preserveCenter
      ? (viewport.scrollLeft + viewport.clientWidth / 2) / Math.max(1, viewport.scrollWidth)
      : 0.5;
    const centerY = preserveCenter
      ? (viewport.scrollTop + viewport.clientHeight / 2) / Math.max(1, viewport.scrollHeight)
      : 0.5;
    const padding = getComputedStyle(viewport);
    const availableWidth = Math.max(1, viewport.clientWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight));
    const availableHeight = Math.max(1, viewport.clientHeight - parseFloat(padding.paddingTop) - parseFloat(padding.paddingBottom));
    const fitScale = Math.min(availableWidth / canvas.width, availableHeight / canvas.height, 1);
    const width = Math.max(1, Math.round(canvas.width * fitScale * state.zoom));
    const height = Math.max(1, Math.round(width * canvas.height / canvas.width));
    const wrap = el('editorCanvasWrap');
    wrap.style.width = `${width}px`;
    wrap.style.height = `${height}px`;
    updateCropOverlay();
    updateStageActions();

    if (preserveCenter) {
      viewport.scrollLeft = centerX * viewport.scrollWidth - viewport.clientWidth / 2;
      viewport.scrollTop = centerY * viewport.scrollHeight - viewport.clientHeight / 2;
    }
  }

  function setZoom(zoom) {
    state.zoom = U.clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    updateCanvasViewport(true);
  }

  function updateCropOverlay() {
    const overlay = el('editorCropOverlay');
    if (!state.cropMode || !state.cropDraft) {
      overlay.hidden = true;
      el('editorCropMagnifier').hidden = true;
      return;
    }
    const canvas = el('editorCanvas').getBoundingClientRect();
    const viewHeight = 1000 * el('editorCanvas').height / el('editorCanvas').width;
    el('editorCropSvg').setAttribute('viewBox', `0 0 1000 ${viewHeight}`);
    el('editorCropMaskBackground').setAttribute('height', viewHeight);
    el('editorCropShade').setAttribute('height', viewHeight);
    const polygonPoints = state.cropDraft.map((point) => `${point.x * 1000},${point.y * viewHeight}`).join(' ');
    el('editorCropPolygon').setAttribute('points', polygonPoints);
    el('editorCropMask').setAttribute('points', polygonPoints);
    state.cropDraft.forEach((point, index) => {
      const handle = el(`editorCropCorner${index}`);
      handle.setAttribute('cx', point.x * 1000);
      handle.setAttribute('cy', point.y * viewHeight);
      handle.setAttribute('r', 12 * 1000 / Math.max(1, canvas.width));
    });
    overlay.hidden = false;
    updateCropMagnifier();
  }

  function updateCropMagnifier() {
    const magnifier = el('editorCropMagnifier');
    const drag = state.cropDrag;
    if (!state.cropMode || !drag || drag.mode !== 'corner' || drag.corner === null) {
      magnifier.hidden = true;
      return;
    }
    const image = el('editorCanvas');
    const context = el('editorCropMagnifierCanvas').getContext('2d');
    if (!context) throw new Error('Canvas is not supported by this browser.');

    const size = Math.min(image.width, image.height, Math.max(1, Math.round(Math.min(image.width, image.height) / 4)));
    const corner = state.cropDraft[drag.corner];
    const centerX = corner.x * image.width;
    const centerY = corner.y * image.height;
    const left = U.clamp(centerX - size / 2, 0, Math.max(0, image.width - size));
    const top = U.clamp(centerY - size / 2, 0, Math.max(0, image.height - size));
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
    context.drawImage(image, left, top, size, size, 0, 0, context.canvas.width, context.canvas.height);

    const mapX = (point) => ((point.x * image.width - left) / size) * context.canvas.width;
    const mapY = (point) => ((point.y * image.height - top) / size) * context.canvas.height;
    context.beginPath();
    state.cropDraft.forEach((point, index) => {
      const x = mapX(point), y = mapY(point);
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.closePath();
    context.strokeStyle = '#fff';
    context.lineWidth = 2;
    context.stroke();
    const handleX = mapX(corner), handleY = mapY(corner);
    context.beginPath();
    context.arc(handleX, handleY, 6, 0, Math.PI * 2);
    context.fillStyle = '#fff';
    context.fill();
    context.strokeStyle = '#111';
    context.lineWidth = 2;
    context.stroke();
    el('editorCropMagnifierLabel').textContent = `Corner ${drag.corner + 1} · zoomed in`;
    magnifier.hidden = false;
  }

  function pointInQuad(point, quad) {
    let inside = false;
    for (let i = 0, j = quad.length - 1; i < quad.length; j = i++) {
      const a = quad[i], b = quad[j];
      if ((a.y > point.y) !== (b.y > point.y) &&
        point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }

  function cropPoint(event) {
    const rect = el('editorCanvas').getBoundingClientRect();
    return {
      x: U.clamp((event.clientX - rect.left) / Math.max(1, rect.width), 0, 1),
      y: U.clamp((event.clientY - rect.top) / Math.max(1, rect.height), 0, 1),
    };
  }

  function startCropDrag(event) {
    if (!state.cropMode || event.button !== 0) return;
    const point = cropPoint(event);
    const cornerTarget = event.target.closest('[data-corner]');
    const corner = cornerTarget ? Number(cornerTarget.dataset.corner) : null;
    state.cropDrag = {
      pointerId: event.pointerId,
      start: point,
      initial: state.cropDraft.map((cropPoint) => ({ ...cropPoint })),
      mode: corner !== null ? 'corner' : (pointInQuad(point, state.cropDraft) ? 'move' : 'new'),
      corner,
    };
    el('editorCropOverlay').setPointerCapture(event.pointerId);
    updateCropMagnifier();
    event.preventDefault();
  }

  function moveCropDrag(event) {
    const drag = state.cropDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const point = cropPoint(event);
    const dx = point.x - drag.start.x;
    const dy = point.y - drag.start.y;
    if (drag.mode === 'new') {
      if (state.aspectCropMode && state.activeCropAspectRatio) {
        state.cropDraft = getAspectRect(drag.start, point, state.activeCropAspectRatio);
      } else {
        const left = U.clamp(Math.min(drag.start.x, point.x), 0, 0.97);
        const top = U.clamp(Math.min(drag.start.y, point.y), 0, 0.97);
        const right = U.clamp(Math.max(drag.start.x, point.x), left + 0.03, 1);
        const bottom = U.clamp(Math.max(drag.start.y, point.y), top + 0.03, 1);
        state.cropDraft = [
          { x: left, y: top }, { x: right, y: top },
          { x: right, y: bottom }, { x: left, y: bottom },
        ];
      }
    } else if (drag.mode === 'move') {
      const minX = Math.min(...drag.initial.map((cropPoint) => cropPoint.x));
      const maxX = Math.max(...drag.initial.map((cropPoint) => cropPoint.x));
      const minY = Math.min(...drag.initial.map((cropPoint) => cropPoint.y));
      const maxY = Math.max(...drag.initial.map((cropPoint) => cropPoint.y));
      const offsetX = U.clamp(dx, -minX, 1 - maxX);
      const offsetY = U.clamp(dy, -minY, 1 - maxY);
      state.cropDraft = drag.initial.map((cropPoint) => ({ x: cropPoint.x + offsetX, y: cropPoint.y + offsetY }));
    } else if (state.aspectCropMode && state.activeCropAspectRatio) {
      const oppositeCorners = [2, 3, 0, 1];
      const anchors = drag.initial;
      const corner = drag.corner;
      const anchor = anchors[oppositeCorners[corner]];
      const directionX = corner === 0 || corner === 3 ? -1 : 1;
      const directionY = corner === 0 || corner === 1 ? -1 : 1;
      const candidate = getAspectRect(anchor, point, state.activeCropAspectRatio, directionX, directionY);
      if (window.MbiPerspective.isValidQuad(candidate)) state.cropDraft = candidate;
    } else {
      const candidate = drag.initial.map((cropPoint) => ({ ...cropPoint }));
      candidate[drag.corner] = {
        x: U.clamp(drag.initial[drag.corner].x + dx, 0, 1),
        y: U.clamp(drag.initial[drag.corner].y + dy, 0, 1),
      };
      if (window.MbiPerspective.isValidQuad(candidate)) state.cropDraft = candidate;
    }
    updateCropOverlay();
  }

  function stopCropDrag(event) {
    if (state.cropDrag?.pointerId !== event.pointerId) return;
    state.cropDrag = null;
    el('editorCropMagnifier').hidden = true;
  }

  function applySharpen(context, width, height, amount) {
    if (!amount) return;
    const source = context.getImageData(0, 0, width, height);
    const output = context.createImageData(width, height);
    const strength = amount / 100;
    const centerWeight = 1 + strength * 4;
    const { data } = source;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = (y * width + x) * 4;
        const top = (Math.max(0, y - 1) * width + x) * 4;
        const bottom = (Math.min(height - 1, y + 1) * width + x) * 4;
        const left = (y * width + Math.max(0, x - 1)) * 4;
        const right = (y * width + Math.min(width - 1, x + 1)) * 4;
        for (let channel = 0; channel < 3; channel++) {
          output.data[index + channel] = data[index + channel] * centerWeight -
            strength * (data[top + channel] + data[bottom + channel] + data[left + channel] + data[right + channel]);
        }
        output.data[index + 3] = data[index + 3];
      }
    }
    context.putImageData(output, 0, 0);
  }

  function redraw() {
    try {
      if (!state.originalImg) return true;
      const canvas = el('editorCanvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas is not supported by this browser.');
      const img = state.originalImg;

      const filters = { ...state.pendingFilters };
      const sharpness = filters.sharpen || 0;
      delete filters.sharpen;
      const filterStr = window.MbiProcessor.buildFilterString(filters);
      const { rotate, flipH, flipV } = state.pendingTransform;
      const rad = (rotate * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
      const sw = img.naturalWidth, sh = img.naturalHeight;
      const nw = Math.round(sw * cos + sh * sin);
      const nh = Math.round(sw * sin + sh * cos);
      U.assertImageDimensions(nw, nh, 'Edited image');

      const transformed = document.createElement('canvas');
      transformed.width = nw;
      transformed.height = nh;
      const transformContext = transformed.getContext('2d');
      if (!transformContext) throw new Error('Canvas is not supported by this browser.');
      transformContext.filter = filterStr || 'none';
      transformContext.translate(nw / 2, nh / 2);
      transformContext.rotate(rad);
      transformContext.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      transformContext.drawImage(img, -sw / 2, -sh / 2, sw, sh);

      const perspective = (!state.cropMode || state.aspectCropMode) && state.pendingTransform.perspective;
      const processed = perspective ? window.MbiPerspective.warp(transformed, perspective) : transformed;
      const crop = state.cropMode ? null : state.pendingTransform.crop;
      const cropX = crop ? U.clamp(Math.round(crop.x * processed.width), 0, processed.width - 1) : 0;
      const cropY = crop ? U.clamp(Math.round(crop.y * processed.height), 0, processed.height - 1) : 0;
      const cropWidth = crop ? U.clamp(Math.round(crop.w * processed.width), 1, processed.width - cropX) : processed.width;
      const cropHeight = crop ? U.clamp(Math.round(crop.h * processed.height), 1, processed.height - cropY) : processed.height;
      canvas.width = cropWidth;
      canvas.height = cropHeight;
      ctx.clearRect(0, 0, cropWidth, cropHeight);
      ctx.drawImage(processed, cropX, cropY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
      applySharpen(ctx, cropWidth, cropHeight, sharpness);
      updateCanvasViewport(true);
      state.previewValid = true;
      el('editorSave').disabled = state.cropMode || state.saving;
      return true;
    } catch (err) {
      state.previewValid = false;
      el('editorSave').disabled = true;
      console.error('Editor preview failed:', err);
      window.MbiUI.toast(`Preview failed: ${err.message}`, true);
      return false;
    }
  }

  function pushHistory() {
    const snapshot = JSON.stringify({
      filters: state.pendingFilters,
      transform: state.pendingTransform,
      usingOriginalColor: state.usingOriginalColor,
    });
    if (state.history[state.historyIndex] === snapshot) {
      updateHistoryButtons();
      return;
    }
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push(snapshot);
    state.historyIndex++;
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    el('editorUndo').disabled = state.historyIndex <= 0;
    el('editorRedo').disabled = state.historyIndex >= state.history.length - 1;
  }

  async function restoreSnapshot(snapshot) {
    const item = state.item;
    const usingOriginalColor = Boolean(snapshot.usingOriginalColor);
    let originalImg = state.originalImg;
    if (usingOriginalColor !== state.usingOriginalColor) {
      const sourceBlob = usingOriginalColor ? item.originalBlob : item.blob;
      originalImg = await U.loadImageFromBlob(sourceBlob);
    }
    if (state.item !== item) return false;
    state.originalImg = originalImg;
    state.usingOriginalColor = usingOriginalColor;
    state.pendingFilters = snapshot.filters;
    state.pendingTransform = snapshot.transform;
    state.cropMode = false;
    state.aspectCropMode = false;
    state.activeCropAspectRatio = null;
    state.cropDraft = null;
    state.cropDrag = null;
    el('editorSave').disabled = false;
    updateStageActions();
    renderPanel();
    redraw();
    return true;
  }

  async function undo() {
    if (state.historyIndex <= 0) return;
    const nextIndex = state.historyIndex - 1;
    try {
      if (await restoreSnapshot(JSON.parse(state.history[nextIndex]))) {
        state.historyIndex = nextIndex;
        updateHistoryButtons();
      }
    } catch (err) {
      window.MbiUI.toast(`Could not restore the previous edit: ${err.message}`, true);
    }
  }

  async function redo() {
    if (state.historyIndex >= state.history.length - 1) return;
    const nextIndex = state.historyIndex + 1;
    try {
      if (await restoreSnapshot(JSON.parse(state.history[nextIndex]))) {
        state.historyIndex = nextIndex;
        updateHistoryButtons();
      }
    } catch (err) {
      window.MbiUI.toast(`Could not restore the next edit: ${err.message}`, true);
    }
  }

  async function restoreOriginal() {
    const item = state.item;
    if (state.usingOriginalColor) {
      try {
        const image = await U.loadImageFromBlob(item.blob);
        if (state.item !== item) return;
        state.originalImg = image;
      } catch (err) {
        window.MbiUI.toast(`Could not reset the image: ${err.message}`, true);
        return;
      }
      state.usingOriginalColor = false;
    }
    state.pendingFilters = {};
    state.pendingTransform = { rotate: 0, flipH: false, flipV: false, crop: null, perspective: null };
    state.cropMode = false;
    state.aspectCropMode = false;
    state.activeCropAspectRatio = null;
    state.cropDraft = null;
    state.cropDrag = null;
    el('editorSave').disabled = false;
    updateStageActions();
    pushHistory();
    renderPanel();
    if (!redraw()) return;
    window.MbiUI.toast('Reset all edits to the image as it was opened.');
  }

  async function restoreOriginalColor() {
    const item = state.item;
    if (item.originalBlob && !state.usingOriginalColor) {
      try {
        const image = await U.loadImageFromBlob(item.originalBlob);
        if (state.item !== item) return;
        state.originalImg = image;
      } catch (err) {
        window.MbiUI.toast(`Could not restore the original color: ${err.message}`, true);
        return;
      }
      state.usingOriginalColor = true;
    }
    state.pendingFilters = {};
    pushHistory();
    renderPanel();
    if (!redraw()) return;
    window.MbiUI.toast(item.originalBlob
      ? 'Restored the original color.'
      : 'This image has no saved color original; color adjustments were reset only.',
    !item.originalBlob);
  }

  async function saveAsNew() {
    if (state.saving) return;
    if (state.cropMode) {
      window.MbiUI.toast('Apply or cancel the crop before saving.', true);
      return;
    }
    if (!state.previewValid) {
      window.MbiUI.toast('The current preview is invalid. Adjust the image before saving.', true);
      return;
    }
    const item = state.item;
    const canvas = el('editorCanvas');
    const width = canvas.width;
    const height = canvas.height;
    state.saving = true;
    el('editorSave').disabled = true;
    try {
      const blob = await new Promise((res, rej) => canvas.toBlob((result) => result ? res(result) : rej(new Error('PNG export failed.')), 'image/png'));
      const originalName = item.filename.replace(/\.png$/i, '');
      const filename = U.uniqueName(`${originalName}_edited`, window.MbiGallery.getItems().map((i) => i.filename));
      const thumbRes = await window.MbiProcessor.generateThumbnail(blob, 300);
      const record = {
        id: window.MbiApp.getNextId(),
        originalName: filename,
        filename,
        blob,
        originalBlob: item.originalBlob,
        thumbBlob: thumbRes.blob,
        size: blob.size,
        width,
        height,
        createdAt: Date.now(),
      };
      await window.MbiDB.putImage(record);
      window.MbiGallery.addItem(record);
      window.MbiUI.toast('Saved edited image.');
      if (state.item === item) close();
    } catch (err) {
      console.error('Could not save edited image:', err);
      window.MbiUI.toast(`Could not save edited image: ${err.message}`, true);
    } finally {
      state.saving = false;
      if (state.previewValid && !state.cropMode) el('editorSave').disabled = false;
    }
  }

  function bind() {
    el('editorClose').addEventListener('click', close);
    el('editorBackdrop').addEventListener('click', close);
    document.querySelectorAll('.editor-tab').forEach((tab) => tab.addEventListener('click', () => setActiveTab(tab.dataset.tab)));
    el('editorUndo').addEventListener('click', undo);
    el('editorRedo').addEventListener('click', redo);
    el('editorRestore').addEventListener('click', restoreOriginal);
    document.addEventListener('pointerdown', (event) => {
      const menu = el('editorCropPresetMenu');
      const control = document.querySelector('.editor-crop-preset-control');
      if (menu && control && !control.contains(event.target)) {
        menu.hidden = true;
        control.querySelector('[aria-haspopup="listbox"]').setAttribute('aria-expanded', 'false');
      }
    });
    el('editorSave').addEventListener('click', saveAsNew);
    el('editorQuickCrop').addEventListener('click', () => {
      setActiveTab('transform');
      const preset = CROP_PRESETS.find(({ key }) => key === state.cropPreset);
      startAspectCrop(preset?.ratio ?? null);
    });
    el('editorZoomOut').addEventListener('click', () => setZoom(state.zoom / 1.25));
    el('editorZoomIn').addEventListener('click', () => setZoom(state.zoom * 1.25));
    el('editorZoomFit').addEventListener('click', () => setZoom(1));
    const cropOverlay = el('editorCropOverlay');
    cropOverlay.addEventListener('pointerdown', startCropDrag);
    cropOverlay.addEventListener('pointermove', moveCropDrag);
    cropOverlay.addEventListener('pointerup', stopCropDrag);
    cropOverlay.addEventListener('pointercancel', stopCropDrag);
    cropOverlay.addEventListener('lostpointercapture', stopCropDrag);
    window.addEventListener('resize', () => updateCanvasViewport(true));
  }

  window.MbiEditor = { open, close, bind, undo, redo, restoreOriginal };
})();
