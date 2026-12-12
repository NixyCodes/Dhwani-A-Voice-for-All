// Turn the filled form on screen into a PDF and hand it to the phone's share
// sheet (WhatsApp, Drive, Bluetooth, a print shop), or download it where
// sharing files is not supported. Everything happens in the browser: the
// form never leaves the device unless the person shares it.

// Draw each rendered .form-page (official page image plus the answer overlay)
// onto a canvas at the page image's own resolution. Returns JPEG pages.
async function drawPages(container) {
  await document.fonts?.ready;
  const out = [];
  for (const page of container.querySelectorAll('.form-page')) {
    const img = page.querySelector('img');
    if (!img.complete) await img.decode().catch(() => {});
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const box = page.getBoundingClientRect();
    const sx = canvas.width / box.width;
    const sy = canvas.height / box.height;
    for (const ov of page.querySelectorAll('.ov')) {
      const r = ov.getBoundingClientRect();
      const x = (r.left - box.left) * sx;
      const y = (r.top - box.top) * sy;
      const w = r.width * sx;
      const h = r.height * sy;
      // Boxes that cover printed sample text are painted white, as in print.
      if (ov.classList.contains('cover')) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(x, y, w, h);
      }
      if (ov.classList.contains('ov-circle')) {
        const cs = getComputedStyle(ov);
        ctx.strokeStyle = cs.borderTopColor;
        ctx.lineWidth = parseFloat(cs.borderTopWidth) * sx;
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
        continue;
      }
      if (!ov.textContent) continue;
      const cs = getComputedStyle(ov);
      ctx.font = `${cs.fontWeight} ${parseFloat(cs.fontSize) * sx}px ${cs.fontFamily}`;
      ctx.fillStyle = cs.color;
      ctx.textBaseline = 'middle';
      const centered = cs.justifyContent === 'center';
      ctx.textAlign = centered ? 'center' : 'left';
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.fillText(ov.textContent, centered ? x + w / 2 : x + parseFloat(cs.paddingLeft) * sx, y + h / 2);
      ctx.restore();
    }
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.88));
    out.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), px: [canvas.width, canvas.height] });
  }
  return out;
}

// A minimal PDF: one JPEG image filling each page. `size` is the page size in
// PDF points, from the form's schema, so it prints at the official size.
function buildPdf(pages, size) {
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [];
  let length = 0;
  const push = (chunk) => {
    const bytes = typeof chunk === 'string' ? enc.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const obj = (n, body, stream) => {
    offsets[n] = length;
    push(`${n} 0 obj\n${body}\n`);
    if (stream) {
      push('stream\n');
      push(stream);
      push('\nendstream\n');
    }
    push('endobj\n');
  };

  const { width: W, height: H } = size;
  // objects: 1 catalog, 2 page tree, then per page: page, contents, image
  const pageIds = pages.map((_, i) => 3 + i * 3);
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  pages.forEach((p, i) => {
    const id = pageIds[i];
    const draw = enc.encode(`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`);
    obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
    obj(id + 1, `<< /Length ${draw.length} >>`, draw);
    obj(id + 2, `<< /Type /XObject /Subtype /Image /Width ${p.px[0]} /Height ${p.px[1]} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg);
  });

  const count = 3 + pages.length * 3;
  const xref = length;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

export async function makeFormPdf(container, size) {
  return buildPdf(await drawPages(container), size);
}

// Share the file if the device can; otherwise download it.
// Returns 'shared', 'downloaded', 'cancelled', or 'needs-tap' when building the
// PDF took so long that the browser no longer counts the share as a response
// to the tap (a slow phone): the caller then asks for one more tap.
export async function shareOrDownload(blob, filename, title) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (err) {
      if (err.name === 'AbortError') return 'cancelled';
      if (err.name === 'NotAllowedError' && !navigator.userActivation?.isActive) return 'needs-tap';
      // any other failure: fall through to a download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}
