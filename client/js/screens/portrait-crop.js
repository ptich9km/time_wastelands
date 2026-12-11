// v0.4: square crop dialog for a player-supplied portrait. The browser does the
// cropping and sends a 128x128 PNG data URL; the server validates the PNG.

import { t } from '../i18n.js';

export const CROP_VIEW = 320;
export const CROP_OUTPUT = 128;
const MAX_ZOOM = 4;

/**
 * @param {number} width
 * @param {number} height
 * @param {number} [view]
 * @returns {number}
 */
export function minCoverScale(width, height, view = CROP_VIEW) {
  return Math.max(view / width, view / height);
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} scale
 * @param {number} width
 * @param {number} height
 * @param {number} [view]
 * @returns {{ x: number, y: number }}
 */
export function clampCropOffset(x, y, scale, width, height, view = CROP_VIEW) {
  const drawnW = width * scale;
  const drawnH = height * scale;
  return {
    x: Math.min(0, Math.max(view - drawnW, x)),
    y: Math.min(0, Math.max(view - drawnH, y)),
  };
}

/**
 * @param {number} width
 * @param {number} height
 * @param {number} [view]
 * @returns {{ scale: number, x: number, y: number }}
 */
export function centeredCrop(width, height, view = CROP_VIEW) {
  const scale = minCoverScale(width, height, view);
  const offset = clampCropOffset(
    (view - width * scale) / 2,
    (view - height * scale) / 2,
    scale,
    width,
    height,
    view,
  );
  return { scale, ...offset };
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLImageElement} image
 * @param {{ x: number, y: number, scale: number }} state
 * @param {number} [view]
 */
function drawCrop(ctx, image, state, view = CROP_VIEW) {
  ctx.clearRect(0, 0, view, view);
  ctx.fillStyle = '#1a1614';
  ctx.fillRect(0, 0, view, view);
  ctx.drawImage(image, state.x, state.y, image.width * state.scale, image.height * state.scale);
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {MouseEvent} event
 * @returns {{ x: number, y: number }}
 */
function canvasPoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) * canvas.width) / rect.width,
    y: ((event.clientY - rect.top) * canvas.height) / rect.height,
  };
}

/**
 * Opens a modal over the current page. Resolves with a PNG data URL or null
 * when the user cancels.
 */
/**
 * @param {File} file
 * @returns {Promise<string | null>}
 */
export function openPortraitCrop(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image_load_failed'));
    };
    image.onload = () => {
      let state = centeredCrop(image.naturalWidth, image.naturalHeight);
      const minScale = state.scale;
      let dragging = false;
      /** @type {{ x: number, y: number } | null} */
      let last = null;

      const overlay = document.createElement('div');
      overlay.className = 'portrait-crop-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');

      const dialog = document.createElement('div');
      dialog.className = 'panel portrait-crop-dialog';
      const title = document.createElement('h3');
      title.textContent = t('ui.character.create.crop.title');
      const hint = document.createElement('p');
      hint.className = 'portrait-crop-hint';
      hint.textContent = t('ui.character.create.crop.hint');

      const canvas = document.createElement('canvas');
      canvas.className = 'portrait-crop-canvas';
      canvas.width = CROP_VIEW;
      canvas.height = CROP_VIEW;
      canvas.tabIndex = 0;
      const ctx = canvas.getContext('2d');

      const actions = document.createElement('div');
      actions.className = 'portrait-crop-actions';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn btn-secondary';
      cancel.textContent = t('ui.character.create.crop.cancel');
      const apply = document.createElement('button');
      apply.type = 'button';
      apply.className = 'btn';
      apply.textContent = t('ui.character.create.crop.apply');
      actions.append(cancel, apply);

      dialog.append(title, hint, canvas, actions);
      overlay.append(dialog);
      document.body.append(overlay);

      const paint = () => {
        if (ctx) drawCrop(ctx, image, state);
      };
      paint();

      /** @param {string | null} value */
      const close = (value) => {
        overlay.remove();
        URL.revokeObjectURL(url);
        resolve(value);
      };

      cancel.addEventListener('click', () => close(null));
      overlay.addEventListener('pointerdown', (event) => {
        if (event.target === overlay) close(null);
      });

      canvas.addEventListener('pointerdown', (/** @type {PointerEvent} */ event) => {
        dragging = true;
        last = canvasPoint(canvas, event);
        canvas.setPointerCapture(event.pointerId);
      });
      canvas.addEventListener('pointermove', (/** @type {PointerEvent} */ event) => {
        if (!dragging || !last) return;
        const point = canvasPoint(canvas, event);
        const offset = clampCropOffset(
          state.x + point.x - last.x,
          state.y + point.y - last.y,
          state.scale,
          image.naturalWidth,
          image.naturalHeight,
        );
        state = { ...state, ...offset };
        last = point;
        paint();
      });
      const stopDrag = () => {
        dragging = false;
        last = null;
      };
      canvas.addEventListener('pointerup', stopDrag);
      canvas.addEventListener('pointercancel', stopDrag);
      canvas.addEventListener(
        'wheel',
        (/** @type {WheelEvent} */ event) => {
          event.preventDefault();
          const point = canvasPoint(canvas, event);
          const imageX = (point.x - state.x) / state.scale;
          const imageY = (point.y - state.y) / state.scale;
          const nextScale = Math.min(
            minScale * MAX_ZOOM,
            Math.max(minScale, state.scale * Math.exp(-event.deltaY * 0.001)),
          );
          const offset = clampCropOffset(
            point.x - imageX * nextScale,
            point.y - imageY * nextScale,
            nextScale,
            image.naturalWidth,
            image.naturalHeight,
          );
          state = { scale: nextScale, ...offset };
          paint();
        },
        { passive: false },
      );

      apply.addEventListener('click', () => {
        const out = document.createElement('canvas');
        out.width = CROP_OUTPUT;
        out.height = CROP_OUTPUT;
        const ratio = CROP_OUTPUT / CROP_VIEW;
        const outCtx = out.getContext('2d');
        if (!outCtx) return;
        outCtx.drawImage(
          image,
          state.x * ratio,
          state.y * ratio,
          image.naturalWidth * state.scale * ratio,
          image.naturalHeight * state.scale * ratio,
        );
        close(out.toDataURL('image/png'));
      });
      apply.focus();
    };
    image.src = url;
  });
}
