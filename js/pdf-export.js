(() => {
  'use strict';

  const encoder = new TextEncoder();
  const text = (value) => encoder.encode(value);
  const MAX_PDF_PAGES = 100;
  const MAX_PDF_INPUT_BYTES = 128 * 1024 * 1024;
  const MAX_PDF_OUTPUT_BYTES = 128 * 1024 * 1024;

  function buildPdf(pages) {
    if (!pages.length) throw new Error('Choose at least one image to export.');

    const objects = [
      text('<< /Type /Catalog /Pages 2 0 R >>'),
      text(`<< /Type /Pages /Kids [${pages.map((_, index) => `${3 + index * 3} 0 R`).join(' ')}] /Count ${pages.length} >>`),
    ];

    pages.forEach((page, index) => {
      const pageObject = 3 + index * 3;
      const contentObject = pageObject + 1;
      const imageObject = pageObject + 2;
      const pageWidth = 595;
      const pageHeight = 842;
      const scale = Math.min((pageWidth - 36) / page.width, (pageHeight - 36) / page.height);
      const imageWidth = page.width * scale;
      const imageHeight = page.height * scale;
      const x = (pageWidth - imageWidth) / 2;
      const y = (pageHeight - imageHeight) / 2;

      objects.push(text(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] ` +
        `/Resources << /XObject << /Im0 ${imageObject} 0 R >> >> /Contents ${contentObject} 0 R >>`,
      ));
      objects.push(text(
        `<< /Length ${text(`q ${imageWidth} 0 0 ${imageHeight} ${x} ${y} cm /Im0 Do Q`).length} >>\n` +
        `stream\nq ${imageWidth} 0 0 ${imageHeight} ${x} ${y} cm /Im0 Do Q\nendstream`,
      ));
      objects.push([
        text(
          `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
        ),
        page.jpeg,
        text('\nendstream'),
      ]);
    });

    const chunks = [text('%PDF-1.4\n%ImageLab\n')];
    const offsets = [0];
    let length = chunks[0].length;
    objects.forEach((object, index) => {
      offsets.push(length);
      const parts = Array.isArray(object) ? object : [object];
      const wrapped = [text(`${index + 1} 0 obj\n`), ...parts, text('\nendobj\n')];
      chunks.push(...wrapped);
      length += wrapped.reduce((sum, part) => sum + part.length, 0);
    });

    const xrefOffset = length;
    const xref = [
      `xref\n0 ${objects.length + 1}\n`,
      '0000000000 65535 f \n',
      ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`),
      `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`,
    ].join('');
    chunks.push(text(xref));
    return new Blob(chunks, { type: 'application/pdf' });
  }

  async function createPdf(items) {
    const pages = [];
    let outputBytes = 0;
    if (items.length > MAX_PDF_PAGES) {
      throw new Error(`PDF export is limited to ${MAX_PDF_PAGES} images at a time. Select fewer images and try again.`);
    }
    const totalBytes = items.reduce((sum, item) => sum + (item.blob?.size || 0), 0);
    if (totalBytes > MAX_PDF_INPUT_BYTES) {
      throw new Error('Selected files exceed the 128 MB PDF export limit. Select fewer images and try again.');
    }
    for (const item of items) {
      const image = await U.loadImageFromBlob(item.blob);
      U.assertImageDimensions(image.naturalWidth, image.naturalHeight, item.filename || 'PDF image');
      const ratio = Math.min(2048 / image.naturalWidth, 2896 / image.naturalHeight, 1);
      const width = Math.max(1, Math.round(image.naturalWidth * ratio));
      const height = Math.max(1, Math.round(image.naturalHeight * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      try {
        if (!context) throw new Error('Canvas is not supported by this browser.');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, width, height);
        context.drawImage(image, 0, 0, width, height);
        const jpeg = await new Promise((resolve, reject) => {
          canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not encode an image for PDF export.')), 'image/jpeg', 0.92);
        });
        if (outputBytes + jpeg.size > MAX_PDF_OUTPUT_BYTES) {
          throw new Error('Generated PDF pages exceed the 128 MB output limit. Select fewer images and try again.');
        }
        outputBytes += jpeg.size;
        pages.push({ width, height, jpeg: new Uint8Array(await jpeg.arrayBuffer()) });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
    return buildPdf(pages);
  }

  window.MbiPdfExport = { createPdf };
})();
