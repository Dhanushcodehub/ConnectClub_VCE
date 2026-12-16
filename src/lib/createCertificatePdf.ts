function dataUrlToBytes(dataUrl: string) {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

function asciiBytes(value: string) {
  return new TextEncoder().encode(value);
}

export async function canvasToPdfBlob(canvas: HTMLCanvasElement) {
  const jpegBytes = dataUrlToBytes(canvas.toDataURL("image/jpeg", 0.98));
  const imageWidth = canvas.width;
  const imageHeight = canvas.height;

  // Use a standard certificate-sized page while preserving the template ratio.
  const pageWidth = imageWidth >= imageHeight ? 792 : 612;
  const pageHeight = pageWidth * (imageHeight / imageWidth);
  const content = `q\n${pageWidth} 0 0 ${pageHeight} 0 0 cm\n/CertificateImage Do\nQ\n`;
  const objects: Uint8Array[] = [];
  const offsets: number[] = [];
  let byteLength = 0;

  const append = (bytes: Uint8Array) => {
    objects.push(bytes);
    byteLength += bytes.length;
  };

  const addObject = (objectNumber: number, body: Uint8Array, stream?: Uint8Array) => {
    offsets[objectNumber] = byteLength;
    append(asciiBytes(`${objectNumber} 0 obj\n`));
    append(body);
    if (stream) {
      append(asciiBytes("\nstream\n"));
      append(stream);
      append(asciiBytes("\nendstream"));
    }
    append(asciiBytes("\nendobj\n"));
  };

  append(asciiBytes("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"));
  addObject(1, asciiBytes("<< /Type /Catalog /Pages 2 0 R >>"));
  addObject(2, asciiBytes("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"));
  addObject(
    3,
    asciiBytes(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /CertificateImage 5 0 R >> >> /Contents 4 0 R >>`,
    ),
  );
  addObject(
    4,
    asciiBytes(`<< /Length ${asciiBytes(content).length} >>`),
    asciiBytes(content),
  );
  addObject(
    5,
    asciiBytes(
      `<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>`,
    ),
    jpegBytes,
  );

  const xrefOffset = byteLength;
  append(asciiBytes("xref\n0 6\n0000000000 65535 f \n"));
  for (let objectNumber = 1; objectNumber <= 5; objectNumber += 1) {
    append(asciiBytes(`${String(offsets[objectNumber]).padStart(10, "0")} 00000 n \n`));
  }
  append(
    asciiBytes(
      `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`,
    ),
  );

  const pdfBuffer = new ArrayBuffer(byteLength);
  const pdfBytes = new Uint8Array(pdfBuffer);
  let cursor = 0;

  for (const object of objects) {
    pdfBytes.set(object, cursor);
    cursor += object.length;
  }

  return new Blob([pdfBuffer], { type: "application/pdf" });
}
