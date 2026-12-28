// The square photo frame: drag to move, slider to zoom.
// The result is redrawn as a new JPEG, which also drops hidden data
// of the original file, such as the location where it was taken.

const SIZE = 512;

export class PhotoCropper {
  constructor(canvas, zoomInput, onChange) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.zoomInput = zoomInput;
    this.onChange = onChange;
    this.image = null;

    zoomInput.addEventListener('input', () => {
      this.setZoom(Number(zoomInput.value));
      this.onChange();
    });

    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      this.drag = { x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!this.drag) return;
      // The canvas is shown smaller than its real 512 pixels.
      const ratio = SIZE / canvas.getBoundingClientRect().width;
      this.x += (event.clientX - this.drag.x) * ratio;
      this.y += (event.clientY - this.drag.y) * ratio;
      this.drag = { x: event.clientX, y: event.clientY };
      this.draw();
    });
    const endDrag = () => {
      if (!this.drag) return;
      this.drag = null;
      this.onChange();
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
  }

  /** Loads a file. Throws if the browser cannot read it as an image. */
  async load(file) {
    this.image = await createImageBitmap(file);
    this.zoomInput.value = 1;
    this.scale = SIZE / Math.min(this.image.width, this.image.height);
    // Start centred; in tall photos a bit higher, where faces usually are.
    this.x = (SIZE - this.image.width * this.scale) / 2;
    this.y = (SIZE - this.image.height * this.scale) / 3;
    this.draw();
  }

  /** Zooms around the centre of the frame. */
  setZoom(zoom) {
    const next = (SIZE / Math.min(this.image.width, this.image.height)) * zoom;
    const factor = next / this.scale;
    this.x = SIZE / 2 - (SIZE / 2 - this.x) * factor;
    this.y = SIZE / 2 - (SIZE / 2 - this.y) * factor;
    this.scale = next;
    this.draw();
  }

  draw() {
    const width = this.image.width * this.scale;
    const height = this.image.height * this.scale;
    // Never leave an empty strip inside the frame.
    this.x = Math.min(0, Math.max(SIZE - width, this.x));
    this.y = Math.min(0, Math.max(SIZE - height, this.y));
    // White behind transparent PNGs, because JPEG has no transparency.
    this.context.fillStyle = '#fff';
    this.context.fillRect(0, 0, SIZE, SIZE);
    this.context.imageSmoothingQuality = 'high';
    this.context.drawImage(this.image, this.x, this.y, width, height);
  }

  toBlob() {
    return new Promise((resolve) => this.canvas.toBlob(resolve, 'image/jpeg', 0.88));
  }
}
