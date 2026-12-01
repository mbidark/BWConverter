(() => {
  'use strict';
  const state = {
    item: null,
    originalImg: null,
    history: [],
    historyIndex: -1,
    activeTab: 'filters',
    pendingFilters: {},
    pendingTransform: { rotate: 0, flipH: false, flipV: false, crop: null, perspective: null },
    cropMode: false,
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
      state.originalImg = await U.loadImageFromBlob(item.originalBlob || item.blob);
    } catch (err) {
      window.MbiUI.toast(`Could not open image for editing: ${err.message}`, true);
      return;
    }
    clearTimeout(closeTimer);
    closeTimer = null;
    state.item = item;
    state.pendingFilters = {};
    state.pendingTransform = { rotate: 0, flipH: false, flipV: false, crop: null, perspective: null };
    state.cropMode = false;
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
    else if (state.activeTab === 'adjust') renderAdjustPanel(body);
    else if (state.activeTab === 'transform') renderTransformPanel(body);
  }

  function renderFiltersPanel(body) {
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

  function renderAdjustPanel(body) {
    const row = document.createElement('div');
    row.className = 'editor-btn-row';
    const resetBtn = document.createElement('button');
    resetBtn.className = 'btn';
    resetBtn.type = 'button';
    resetBtn.innerHTML = '<svg class="icon"><use href="#i-undo"/></svg> Reset all';
    resetBtn.addEventListener('click', () => { state.pendingFilters = {}; pushHistory(); renderPanel(); redraw(); });
    row.appendChild(resetBtn);
    body.appendChild(row);

    const info = document.createElement('div');
    info.className = 'settings-desc';
    info.style.marginBottom = '12px';
    info.textContent = 'Fine-tune image adjustments. Changes preview live.';
    body.appendChild(info);

    FILTER_DEFS.forEach((def) => {
      if (def.type === 'toggle') return;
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
    });
  }

  function renderTransformPanel(body) {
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
    body.appendChild(angle);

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
    body.appendChild(rotRow);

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
    body.appendChild(flipRow);

    const reset = document.createElement('button');
    reset.className = 'btn';
    reset.type = 'button';
    reset.style.width = '100%';
    reset.style.justifyContent = 'center';
    reset.innerHTML = '<svg class="icon"><use href="#i-undo"/></svg> Reset transform';
    reset.addEventListener('click', () => {
      state.cropMode = false;
      state.cropDraft = null;
      state.pendingTransform = { rotate: 0, flipH: false, flipV: false, crop: null, perspective: null };
      el('editorSave').disabled = false;
      updateStageActions();
      pushHistory();
      renderPanel();
      redraw();
    });
    body.appendChild(reset);

    const cropActions = document.createElement('div');
    cropActions.className = 'editor-btn-row editor-crop-actions';
    const cropButton = document.createElement('button');
    cropButton.className = 'btn';
    cropButton.type = 'button';
    cropButton.textContent = state.cropMode ? 'Adjusting corners…' : 'Adjust corners';
    cropButton.disabled = state.cropMode;
    cropButton.addEventListener('click', () => startCrop());
    const applyCropButton = document.createElement('button');
    applyCropButton.className = 'btn primary';
    applyCropButton.type = 'button';
    applyCropButton.textContent = 'Apply perspective';
    applyCropButton.disabled = !state.cropMode;
    applyCropButton.addEventListener('click', applyCrop);
    const cropHint = document.createElement('p');
    cropHint.className = 'settings-desc';
    cropHint.textContent = 'Drag each corner to square up a tilted photo.';
    body.appendChild(cropHint);
    cropActions.append(cropButton, applyCropButton);
    body.appendChild(cropActions);

    if (state.cropMode) {
      const cancelCropButton = document.createElement('button');
      cancelCropButton.className = 'btn';
      cancelCropButton.type = 'button';
      cancelCropButton.textContent = 'Cancel crop';
      cancelCropButton.addEventListener('click', cancelCrop);
      body.appendChild(cancelCropButton);
    }

    const resetCropButton = document.createElement('button');
    resetCropButton.className = 'btn';
    resetCropButton.type = 'button';
    resetCropButton.style.width = '100%';
    resetCropButton.style.justifyContent = 'center';
    resetCropButton.textContent = 'Reset perspective crop';
    resetCropButton.disabled = !state.pendingTransform.crop && !state.pendingTransform.perspective && !state.cropMode;
    resetCropButton.addEventListener('click', resetCrop);
    body.appendChild(resetCropButton);
  }

  function startCrop() {
    if (state.cropMode) return;
    state.cropMode = true;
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

  function applyCrop() {
    if (!state.cropMode || !state.cropDraft) return;
    if (!window.MbiPerspective.isValidQuad(state.cropDraft)) {
      window.MbiUI.toast('Keep the four crop corners inside the image without crossing them.', true);
      return;
    }
    const previousPerspective = state.pendingTransform.perspective;
    const previousCrop = state.pendingTransform.crop;
    state.pendingTransform.perspective = state.cropDraft.map((point) => ({ ...point }));
    state.pendingTransform.crop = null;
    state.cropMode = false;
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
    state.cropDraft = null;
    state.cropDrag = null;
    el('editorSave').disabled = false;
    updateStageActions();
    renderPanel();
    redraw();
  }

  function resetCrop() {
    state.cropMode = false;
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
    event.preventDefault();
  }

  function moveCropDrag(event) {
    const drag = state.cropDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const point = cropPoint(event);
    const dx = point.x - drag.start.x;
    const dy = point.y - drag.start.y;
    if (drag.mode === 'new') {
      const left = U.clamp(Math.min(drag.start.x, point.x), 0, 0.97);
      const top = U.clamp(Math.min(drag.start.y, point.y), 0, 0.97);
      const right = U.clamp(Math.max(drag.start.x, point.x), left + 0.03, 1);
      const bottom = U.clamp(Math.max(drag.start.y, point.y), top + 0.03, 1);
      state.cropDraft = [
        { x: left, y: top }, { x: right, y: top },
        { x: right, y: bottom }, { x: left, y: bottom },
      ];
    } else if (drag.mode === 'move') {
      const minX = Math.min(...drag.initial.map((cropPoint) => cropPoint.x));
      const maxX = Math.max(...drag.initial.map((cropPoint) => cropPoint.x));
      const minY = Math.min(...drag.initial.map((cropPoint) => cropPoint.y));
      const maxY = Math.max(...drag.initial.map((cropPoint) => cropPoint.y));
      const offsetX = U.clamp(dx, -minX, 1 - maxX);
      const offsetY = U.clamp(dy, -minY, 1 - maxY);
      state.cropDraft = drag.initial.map((cropPoint) => ({ x: cropPoint.x + offsetX, y: cropPoint.y + offsetY }));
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

      const perspective = !state.cropMode && state.pendingTransform.perspective;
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
    const snapshot = JSON.stringify({ filters: state.pendingFilters, transform: state.pendingTransform });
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

  function undo() {
    if (state.historyIndex <= 0) return;
    state.historyIndex--;
    const snap = JSON.parse(state.history[state.historyIndex]);
    state.pendingFilters = snap.filters;
    state.pendingTransform = snap.transform;
    state.cropMode = false;
    state.cropDraft = null;
    state.cropDrag = null;
    el('editorSave').disabled = false;
    updateStageActions();
    updateHistoryButtons();
    renderPanel();
    redraw();
  }

  function redo() {
    if (state.historyIndex >= state.history.length - 1) return;
    state.historyIndex++;
    const snap = JSON.parse(state.history[state.historyIndex]);
    state.pendingFilters = snap.filters;
    state.pendingTransform = snap.transform;
    state.cropMode = false;
    state.cropDraft = null;
    state.cropDrag = null;
    el('editorSave').disabled = false;
    updateStageActions();
    updateHistoryButtons();
    renderPanel();
    redraw();
  }

  function restoreOriginal() {
    state.pendingFilters = {};
    state.pendingTransform = { rotate: 0, flipH: false, flipV: false, crop: null, perspective: null };
    state.cropMode = false;
    state.cropDraft = null;
    state.cropDrag = null;
    el('editorSave').disabled = false;
    updateStageActions();
    pushHistory();
    renderPanel();
    if (!redraw()) return;
    window.MbiUI.toast(state.item.originalBlob
      ? 'Restored the original color image.'
      : 'Original color data is unavailable for this older image; re-import it to restore color.',
    !state.item.originalBlob);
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
    el('editorSave').addEventListener('click', saveAsNew);
    el('editorQuickCrop').addEventListener('click', () => {
      setActiveTab('transform');
      startCrop();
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
