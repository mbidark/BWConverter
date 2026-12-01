(() => {
  'use strict';
  let customCursorEnabled = false;
  let shortcutsBound = false;

  function bindCustomCursor() {
    const cursor = document.getElementById('customCursor');
    const toggleButton = document.getElementById('cursorToggleBtn');
    if (!cursor) return { toggle() {} };

    const finePointer = window.matchMedia('(any-hover: hover) and (any-pointer: fine)');
    const supportsTouchEvents = 'ontouchstart' in window || 'TouchEvent' in window;
    const cursorImage = cursor.querySelector('img');
    let cursorReady = !!(cursorImage?.complete && cursorImage.naturalWidth > 0);
    let cursorFrame = 0;
    let latestX = 0;
    let latestY = 0;
    let latestMode = null;
    let positionPending = false;
    let activeTouchPointerId = null;
    const activeTouchPointers = new Map();
    let activeTouchIdentifier = null;

    function renderPosition() {
      cursorFrame = 0;
      if (!positionPending || !latestMode) return;
      positionPending = false;
      if (latestMode === 'mouse' && !customCursorEnabled) return;
      if (!cursorReady) return;

      cursor.style.setProperty('--cursor-x', `${latestX}px`);
      cursor.style.setProperty('--cursor-y', `${latestY}px`);
      cursor.classList.toggle('is-touch', latestMode === 'touch');
      cursor.classList.add('is-visible');
      document.documentElement.classList.toggle('custom-cursor-active', latestMode === 'mouse');
    }

    function queuePosition(x, y, mode) {
      latestX = x;
      latestY = y;
      latestMode = mode;
      positionPending = true;
      if (!cursorFrame) cursorFrame = requestAnimationFrame(renderPosition);
    }

    function hideCursor(mode) {
      if (mode && latestMode && latestMode !== mode) return;
      if (cursorFrame) cancelAnimationFrame(cursorFrame);
      cursorFrame = 0;
      positionPending = false;
      latestMode = null;
      cursor.classList.remove('is-visible', 'is-clicking', 'is-touch');
      document.documentElement.classList.remove('custom-cursor-active');
    }

    function readPreference() {
      try { return localStorage.getItem('mbi-dark-custom-cursor'); } catch { return null; }
    }

    const setEnabled = (enabled, persist = true) => {
      if (enabled && !finePointer.matches) {
        if (persist) window.MbiUI.toast('Custom cursor requires a mouse or trackpad.', true);
        return false;
      }

      customCursorEnabled = enabled;
      if (!enabled || latestMode === 'mouse') hideCursor('mouse');
      document.documentElement.classList.toggle('custom-cursor-enabled', enabled);
      if (toggleButton) {
        toggleButton.setAttribute('aria-pressed', String(enabled));
        toggleButton.setAttribute('aria-label', `${enabled ? 'Disable' : 'Enable'} custom cursor`);
        toggleButton.textContent = enabled ? 'On' : 'Off';
      }
      if (persist) {
        try { localStorage.setItem('mbi-dark-custom-cursor', String(enabled)); } catch { /* ignore */ }
      }
      return true;
    };

    toggleButton?.addEventListener('click', () => {
      if (setEnabled(!customCursorEnabled)) {
        window.MbiUI.toast(`Custom cursor: ${customCursorEnabled ? 'On' : 'Off'}`);
      }
    });
    const savedPreference = readPreference();
    setEnabled(savedPreference === null ? finePointer.matches : savedPreference === 'true', false);

    const onPointerCapabilityChange = (event) => {
      const preference = readPreference();
      setEnabled(event.matches && (preference === null || preference === 'true'), false);
    };
    if (finePointer.addEventListener) finePointer.addEventListener('change', onPointerCapabilityChange);
    else finePointer.addListener?.(onPointerCapabilityChange);

    function isTextEntry(target) {
      return target instanceof Element && target.closest(
        'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable="true"]',
      );
    }

    function onMouseMove(event) {
      if (!customCursorEnabled) return;
      if (isTextEntry(event.target)) {
        hideCursor('mouse');
        return;
      }
      queuePosition(event.clientX, event.clientY, 'mouse');
    }

    function onPointerDown(event) {
      if (event.pointerType === 'touch') {
        if (supportsTouchEvents) return;
        if (activeTouchPointers.has(event.pointerId)) return;
        const point = { x: event.clientX, y: event.clientY };
        activeTouchPointers.set(event.pointerId, point);
        if (activeTouchPointerId === null) {
          activeTouchPointerId = event.pointerId;
          cursor.classList.add('is-clicking');
          queuePosition(point.x, point.y, 'touch');
        }
        return;
      }
      if (event.pointerType === 'mouse' && customCursorEnabled) {
        if (!isTextEntry(event.target)) queuePosition(event.clientX, event.clientY, 'mouse');
        cursor.classList.add('is-clicking');
      }
    }

    function onPointerMove(event) {
      if (event.pointerType === 'touch') {
        if (supportsTouchEvents) return;
        const point = activeTouchPointers.get(event.pointerId);
        if (!point) return;
        point.x = event.clientX;
        point.y = event.clientY;
        if (event.pointerId === activeTouchPointerId) queuePosition(point.x, point.y, 'touch');
        return;
      }
      if (event.pointerType === 'mouse') onMouseMove(event);
    }

    function onPointerEnd(event) {
      if (event.pointerType === 'touch') {
        if (supportsTouchEvents) return;
        activeTouchPointers.delete(event.pointerId);
        if (event.pointerId !== activeTouchPointerId) return;
        const nextTouch = activeTouchPointers.entries().next();
        if (nextTouch.done) {
          activeTouchPointerId = null;
          hideCursor('touch');
        } else {
          activeTouchPointerId = nextTouch.value[0];
          queuePosition(nextTouch.value[1].x, nextTouch.value[1].y, 'touch');
        }
        return;
      }
      if (event.pointerType === 'mouse') cursor.classList.remove('is-clicking');
    }

    function clearActiveTouches() {
      activeTouchPointerId = null;
      activeTouchPointers.clear();
      activeTouchIdentifier = null;
    }

    function findTouch(touches, identifier) {
      for (let index = 0; index < touches.length; index++) {
        if (touches[index].identifier === identifier) return touches[index];
      }
      return null;
    }

    if ('PointerEvent' in window) {
      document.addEventListener('pointermove', onPointerMove, { passive: true });
      document.addEventListener('pointerdown', onPointerDown, { passive: true });
      document.addEventListener('pointerup', onPointerEnd, { passive: true });
      document.addEventListener('pointercancel', onPointerEnd, { passive: true });
      document.addEventListener('pointerout', (event) => {
        if (event.pointerType === 'mouse' && !event.relatedTarget) hideCursor('mouse');
      });
    } else {
      document.addEventListener('mousemove', onMouseMove, { passive: true });
      document.addEventListener('mousedown', (event) => {
        if (customCursorEnabled && !isTextEntry(event.target)) {
          queuePosition(event.clientX, event.clientY, 'mouse');
          cursor.classList.add('is-clicking');
        }
      }, { passive: true });
      document.addEventListener('mouseup', () => cursor.classList.remove('is-clicking'));
      document.addEventListener('mouseout', (event) => {
        if (!event.relatedTarget) hideCursor('mouse');
      });

    }

    if (supportsTouchEvents) {
      document.addEventListener('touchstart', (event) => {
        if (activeTouchIdentifier !== null || !event.changedTouches.length) return;
        const touch = event.changedTouches[0];
        activeTouchIdentifier = touch.identifier;
        cursor.classList.add('is-clicking');
        queuePosition(touch.clientX, touch.clientY, 'touch');
      }, { passive: true });
      document.addEventListener('touchmove', (event) => {
        const touch = findTouch(event.touches, activeTouchIdentifier);
        if (touch) queuePosition(touch.clientX, touch.clientY, 'touch');
      }, { passive: true });
      const onTouchEnd = (event) => {
        if (!findTouch(event.changedTouches, activeTouchIdentifier)) return;
        const nextTouch = event.touches[0];
        if (nextTouch) {
          activeTouchIdentifier = nextTouch.identifier;
          queuePosition(nextTouch.clientX, nextTouch.clientY, 'touch');
        } else {
          activeTouchIdentifier = null;
          hideCursor('touch');
        }
        cursor.classList.remove('is-clicking');
      };
      document.addEventListener('touchend', onTouchEnd, { passive: true });
      document.addEventListener('touchcancel', onTouchEnd, { passive: true });
    }

    if (cursorImage && !cursorReady) {
      const onCursorImageLoad = () => {
        cursorReady = true;
        if (latestMode) queuePosition(latestX, latestY, latestMode);
      };
      const onCursorImageError = () => {
        cursorReady = false;
        hideCursor();
        console.error('Custom cursor image failed to load; native cursor remains enabled.');
      };
      if (cursorImage.complete) onCursorImageError();
      else {
        cursorImage.addEventListener('load', onCursorImageLoad, { once: true });
        cursorImage.addEventListener('error', onCursorImageError, { once: true });
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        clearActiveTouches();
        hideCursor();
      }
    });
    window.addEventListener('blur', () => {
      clearActiveTouches();
      hideCursor();
    });
    window.addEventListener('resize', () => {
      if (latestMode === 'mouse' &&
        (latestX < 0 || latestY < 0 || latestX > window.innerWidth || latestY > window.innerHeight)) {
        hideCursor('mouse');
      }
    }, { passive: true });

    return {
      toggle() {
        if (setEnabled(!customCursorEnabled)) {
          window.MbiUI.toast(`Custom cursor: ${customCursorEnabled ? 'On' : 'Off'}`);
        }
      },
    };
  }

  function bind() {
    if (shortcutsBound) return;
    shortcutsBound = true;
    const customCursor = bindCustomCursor();
    document.addEventListener('keydown', (e) => {
      const palette = document.getElementById('commandPalette');
      const editor = document.getElementById('editor');
      const lightbox = document.getElementById('lightbox');
      if (e.ctrlKey && e.altKey && !e.metaKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        customCursor.toggle();
        return;
      }
      if (e.key === 'Escape') {
        if (!palette.hidden) window.MbiCommandPalette.close();
        else if (!editor.hidden) window.MbiEditor.close();
        else if (!lightbox.hidden) window.MbiLightbox.close();
        return;
      }

      if (!editor.hidden && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) window.MbiEditor.redo();
        else window.MbiEditor.undo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        if (!palette.hidden) window.MbiCommandPalette.close();
        document.getElementById('fileInput').click();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!palette.hidden) window.MbiCommandPalette.close();
        window.MbiGallery.bulkZip();
        return;
      }

      const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if (inInput) return;
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey &&
        lightbox.hidden && editor.hidden && palette.hidden) {
        e.preventDefault();
        window.MbiRouter.switchTo('settings');
        requestAnimationFrame(() => document.getElementById('keyboardShortcuts').scrollIntoView({ behavior: 'smooth', block: 'center' }));
        return;
      }
    });
  }
  window.MbiShortcuts = { bind };
})();
