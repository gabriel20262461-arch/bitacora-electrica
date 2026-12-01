// Lee un reporte diario .pptx en el navegador: tabla, fecha y fotos con su título.
(function () {
  const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const xml = t => new DOMParser().parseFromString(t, 'application/xml');
  const todos = (n, ns, tag) => [...n.getElementsByTagNameNS(ns, tag)];
  const texto = n => todos(n, A, 'p').map(p => todos(p, A, 't').map(t => t.textContent).join('')).filter(t => t.trim()).join(' ');
  const ruta = (base, destino) => {
    if (destino.startsWith('/')) return destino.slice(1);
    const partes = base.split('/').slice(0, -1);
    destino.split('/').forEach(x => { if (x === '..') partes.pop(); else if (x !== '.') partes.push(x); });
    return partes.join('/');
  };
  async function relaciones(zip, parte) {
    const i = parte.lastIndexOf('/'), f = zip.file(`${parte.slice(0, i)}/_rels/${parte.slice(i + 1)}.rels`), m = new Map();
    if (f) for (const r of todos(xml(await f.async('string')), 'http://schemas.openxmlformats.org/package/2006/relationships', 'Relationship')) if (r.getAttribute('TargetMode') !== 'External') m.set(r.getAttribute('Id'), ruta(parte, r.getAttribute('Target')));
    return m;
  }
  function caja(n) {
    const x = todos(n, A, 'xfrm')[0] || todos(n, P, 'xfrm')[0];
    const o = x && todos(x, A, 'off')[0], e = x && todos(x, A, 'ext')[0];
    return o && e ? { x: +o.getAttribute('x'), y: +o.getAttribute('y'), w: +e.getAttribute('cx'), h: +e.getAttribute('cy') } : null;
  }

  // Reduce la foto a 1100 px y aplica el recorte (fracciones) que tenga en la lámina
  async function prepararFoto(blob, r = { l: 0, t: 0, r: 0, b: 0 }) {
    const im = await createImageBitmap(blob);
    try {
      const sx = im.width * r.l, sy = im.height * r.t, sw = im.width * (1 - r.l - r.r), sh = im.height * (1 - r.t - r.b);
      if (sw < 200 || sh < 100) return null; // logos e íconos
      const s = Math.min(1, 1100 / Math.max(sw, sh)), c = document.createElement('canvas');
      c.width = Math.round(sw * s); c.height = Math.round(sh * s);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, sx, sy, sw, sh, 0, 0, c.width, c.height);
      return await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.82));
    } finally { im.close?.(); }
  }

  async function huella(blob) {
    try { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].slice(0, 16).map(x => x.toString(16).padStart(2, '0')).join(''); } catch { return ''; }
  }

  async function leerPptx(archivo, anio) {
    let zip;
    try { zip = await JSZip.loadAsync(archivo); } catch { throw new Error('No se pudo abrir. Guárdalo de nuevo en PowerPoint como .pptx.'); }
    const pres = zip.file('ppt/presentation.xml');
    if (!pres) throw new Error('No es una presentación de PowerPoint (.pptx).');
    const rp = await relaciones(zip, 'ppt/presentation.xml');
    let filas = [], portada = ''; const fotos = [], avisos = [];
    for (const s of todos(xml(await pres.async('string')), P, 'sldId')) {
      const parte = rp.get(s.getAttributeNS(R, 'id')), f = parte && zip.file(parte);
      if (!f) continue;
      const doc = xml(await f.async('string')), rel = await relaciones(zip, parte);
      const textos = todos(doc, P, 'sp').map(n => ({ t: texto(n), c: caja(n) })).filter(x => x.t);
      portada = portada || (textos.map(x => x.t).find(t => /reporte\s+diario/i.test(t)) || '');
      for (const tb of todos(doc, A, 'tbl')) {
        const m = todos(tb, A, 'tr').map(tr => [...tr.children].filter(c => c.localName === 'tc').map(texto));
        if (m.some(x => /actividades\s+ejecutadas/i.test(x.join(' ')))) filas = filas.concat(m);
      }
      for (const pic of todos(doc, P, 'pic')) {
        const b = todos(pic, A, 'blip')[0], img = b && rel.get(b.getAttributeNS(R, 'embed')), fi = img && zip.file(img);
        if (!fi || !/\.(jpe?g|png|webp|gif|bmp)$/i.test(img)) continue;
        const datos = await fi.async('blob');
        if (datos.size < 15000) continue;
        const rc = todos(pic, A, 'srcRect')[0], v = k => Math.max(0, Number(rc?.getAttribute(k) || 0) / 100000);
        try {
          const foto = await prepararFoto(datos, { l: v('l'), t: v('t'), r: v('r'), b: v('b') });
          if (!foto) continue;
          const c = caja(pic); let leyenda = '';
          if (c) {
            const centro = c.x + c.w / 2;
            const cerca = textos.filter(x => x.c && x.c.y < c.y + c.h * 0.2 && centro > x.c.x - x.c.w * 0.2 && centro < x.c.x + x.c.w * 1.2 && c.y - (x.c.y + x.c.h) < 900000)
              .sort((p, q) => Math.abs(c.y - (p.c.y + p.c.h)) - Math.abs(c.y - (q.c.y + q.c.h)))[0];
            leyenda = cerca ? cerca.t.replace(/\s+/g, ' ').trim().slice(0, 160) : '';
          }
          fotos.push({ blob: foto, huella: await huella(foto), leyenda, actividad: '' });
        } catch { avisos.push('No se pudo leer una de las fotos.'); }
      }
    }
    if (!filas.length) throw new Error('No encontré la tabla «ACTIVIDADES EJECUTADAS».');
    const r = L.leerFilas(filas, { portada, archivo: archivo.name || '', anio });
    if (!r.fecha) throw new Error('No encontré la fecha del reporte en la tabla, la portada ni el nombre.');
    return { ...r, avisos: [...r.avisos, ...avisos], fotos, archivo: archivo.name || '' };
  }
  window.PPT = { leerPptx, prepararFoto, huella };
})();
