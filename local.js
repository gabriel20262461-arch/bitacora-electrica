// Guardado en este dispositivo (IndexedDB). Reemplaza los servicios de claude.ai que usa app.js:
// db = registros, assets = fotos, downloads = descargas, user = identidad. También hace y restaura respaldos.
(function () {
  const FORMATO = 'bitacora-electrica', VERSION = 1, YO = 'local';
  const COLECCIONES = ['reportes', 'frentes', 'pendientes', 'equipos', 'preventivos', 'objetivos', 'costos', 'meses', 'config', 'listas', 'paneles', `data/users/${YO}`];
  const docs = new Map(), urls = new Map(), oyentes = new Set(), canal = 'BroadcastChannel' in window ? new BroadcastChannel(FORMATO) : null;
  let base = null, ocupado = false;
  const coleccion = ruta => ruta.slice(0, ruta.lastIndexOf('/'));
  const pedir = r => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  const error = (e, lleno = 'quota_exceeded') => (e?.name === 'QuotaExceededError' ? Object.assign(new Error('Espacio lleno'), { code: lleno }) : new Error('No se pudo guardar en este dispositivo. Haz un respaldo y vuelve a abrir la app.'));

  function abrir() {
    return new Promise((ok, mal) => {
      if (!window.indexedDB) { mal(new Error('Este navegador no permite guardar datos.')); return; }
      const r = indexedDB.open(FORMATO, VERSION);
      r.onupgradeneeded = () => ['docs', 'fotos', 'ajustes'].forEach(n => r.result.createObjectStore(n));
      r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
    });
  }
  // Todo lo que se hace dentro de «f» se guarda completo o no se guarda
  function escribir(f) {
    return new Promise((ok, mal) => {
      let t;
      try { t = base.transaction(['docs', 'fotos', 'ajustes'], 'readwrite', { durability: 'strict' }); } catch (e) { mal(e); return; }
      t.oncomplete = () => ok(); t.onabort = () => mal(t.error || new Error('Guardado cancelado'));
      try { f(t.objectStore('docs'), t.objectStore('fotos'), t.objectStore('ajustes')); } catch (e) { t.abort(); mal(e); }
    });
  }
  async function leerTodo() {
    const t = base.transaction(['docs', 'fotos', 'ajustes'], 'readonly'), d = t.objectStore('docs'), f = t.objectStore('fotos'), a = t.objectStore('ajustes');
    const [dk, dv, fk, fv, cambio, respaldo] = await Promise.all([pedir(d.getAllKeys()), pedir(d.getAll()), pedir(f.getAllKeys()), pedir(f.getAll()), pedir(a.get('cambio')), pedir(a.get('respaldo'))]);
    return { docs: dk.map((k, i) => [k, dv[i]]), fotos: fk.map((k, i) => [k, fv[i]]), cambio, respaldo };
  }
  const foto = col => ({ docs: [...docs].filter(([r]) => coleccion(r) === col).sort(([a], [b]) => (a < b ? -1 : 1)).map(([r, v]) => ({ id: r.slice(col.length + 1), exists: true, data: () => structuredClone(v) })), metadata: { fromCache: false, hasPendingWrites: false } });
  const avisar = col => oyentes.forEach(o => { if (o.col === col) o.f(foto(col)); });
  function cambio(col) { avisar(col); canal?.postMessage('cambio'); pintar(); }

  // Trae lo que se haya guardado en otra pestaña
  async function actualizar() {
    if (!base || ocupado) return;
    const x = await leerTodo(), nuevos = new Map(x.docs), cambiadas = new Set();
    for (const [r, v] of nuevos) if (JSON.stringify(docs.get(r)) !== JSON.stringify(v)) cambiadas.add(coleccion(r));
    for (const r of docs.keys()) if (!nuevos.has(r)) cambiadas.add(coleccion(r));
    for (const [id, b] of x.fotos) if (!urls.has(id)) urls.set(id, URL.createObjectURL(b));
    if (!cambiadas.size) return;
    docs.clear(); nuevos.forEach((v, r) => docs.set(r, v)); cambiadas.forEach(avisar); pintar();
  }
  const alDia = () => actualizar().catch(() => {});
  if (canal) canal.onmessage = e => (e.data === 'restaurado' ? location.reload() : alDia());
  addEventListener('focus', alDia);

  const db = {
    doc: ruta => ({
      set: async v => {
        const limpio = JSON.parse(JSON.stringify(v));
        try { await escribir((d, f, a) => { d.put(limpio, ruta); a.put(Date.now(), 'cambio'); }); } catch (e) { throw error(e); }
        docs.set(ruta, limpio); cambio(coleccion(ruta));
      },
      delete: async () => {
        try { await escribir((d, f, a) => { d.delete(ruta); a.put(Date.now(), 'cambio'); }); } catch (e) { throw error(e); }
        docs.delete(ruta); cambio(coleccion(ruta));
      },
    }),
    collection: col => ({ onSnapshot: f => { const o = { col, f }; oyentes.add(o); queueMicrotask(() => oyentes.has(o) && f(foto(col))); return () => oyentes.delete(o); } }),
  };
  const assets = {
    upload: async blob => {
      const id = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
      try { await escribir((d, f, a) => { f.put(blob, id); a.put(Date.now(), 'cambio'); }); } catch (e) { throw error(e, 'quota_or_state'); }
      urls.set(id, URL.createObjectURL(blob)); pintar();
      return { id };
    },
    delete: async id => {
      try { await escribir((d, f, a) => { f.delete(id); a.put(Date.now(), 'cambio'); }); } catch (e) { throw error(e); }
      if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
      pintar(); return { deleted: true };
    },
  };
  const downloads = {
    save: async ({ filename, data }) => {
      const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])), a = document.createElement('a');
      a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 120000);
      return { status: 'saved' };
    },
  };
  const API = { db, assets, downloads, user: { can: async () => true, id: async () => YO } };

  // ---------- respaldo ----------
  const fecha = n => new Date(n).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });
  const hoy = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].map(x => String(x).padStart(2, '0')).join('-'); };
  const usadas = lista => new Set(lista.flatMap(([r, v]) => (r.startsWith('reportes/') ? v.fotos || [] : r.startsWith('paneles/') ? [...(v.fotos || []), ...(v.aparte || [])] : [])).map(f => f?.asset).filter(Boolean));
  async function respaldar() {
    if (typeof JSZip === 'undefined') throw new Error('Falta JSZip. Conéctate a internet y vuelve a abrir la app.');
    const x = await leerTodo(), zip = new JSZip();
    zip.file('datos.json', JSON.stringify({ formato: FORMATO, version: VERSION, creado: new Date().toISOString(), docs: x.docs.map(([ruta, datos]) => ({ ruta, datos })), fotos: x.fotos.map(([id, b]) => ({ id, tipo: b.type, bytes: b.size })) }));
    for (const [id, b] of x.fotos) zip.file(`fotos/${id}`, b, { createFolders: false });
    const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
    await downloads.save({ filename: `Respaldo_Bitacora_${hoy()}.zip`, data: blob });
    // Si algo cambió mientras se preparaba, el aviso de cambios sin respaldo se mantiene
    await escribir((d, f, a) => a.put({ creado: Date.now(), cambio: x.cambio || 0 }, 'respaldo'));
    return `Se generó el respaldo: ${x.docs.length} registros y ${x.fotos.length} fotos. Revisa que esté en tu carpeta de descargas.`;
  }
  // Revisa todo el archivo antes de cambiar algo
  async function leerRespaldo(archivo) {
    const malo = t => { throw new Error(`No se restauró nada. ${t}`); };
    let zip = null, texto;
    if (/\.json$/i.test(archivo.name)) texto = await archivo.text();
    else {
      if (typeof JSZip === 'undefined') malo('Falta JSZip. Conéctate a internet y vuelve a abrir la app.');
      try { zip = await JSZip.loadAsync(archivo); } catch { malo('El archivo está dañado o no es un respaldo.'); }
      texto = await zip.file('datos.json')?.async('string');
    }
    let x; try { x = JSON.parse(texto); } catch { malo('El archivo está dañado o no es un respaldo.'); }
    if (x?.formato !== FORMATO || !Array.isArray(x.docs) || !Array.isArray(x.fotos)) malo('El archivo no es un respaldo de esta bitácora.');
    if (x.version !== VERSION) malo('El respaldo es de otra versión de la app.');
    const lista = x.docs.map(d => [d?.ruta, d?.datos]);
    const valida = ([r, v]) => typeof r === 'string' && COLECCIONES.includes(coleccion(r)) && r.length > coleccion(r).length + 1 && v && typeof v === 'object' && !Array.isArray(v);
    if (!lista.every(valida) || new Set(lista.map(d => d[0])).size !== lista.length) malo('Hay registros que no se reconocen o están repetidos.');
    const fotos = [];
    for (const f of x.fotos) {
      const b = /^[0-9a-f]{32}$/.test(f?.id || '') && /^image\/(jpeg|png|webp)$/.test(f.tipo) && zip ? await zip.file(`fotos/${f.id}`)?.async('blob') : null;
      if (!b || b.size !== f.bytes) malo('Falta una foto o está incompleta.');
      fotos.push([f.id, new Blob([b], { type: f.tipo })]);
    }
    const hay = new Set(fotos.map(f => f[0])), faltan = [...usadas(lista)].filter(id => !hay.has(id)).length;
    return { lista, fotos, faltan };
  }
  async function restaurar(archivo) {
    const x = await leerRespaldo(archivo);
    const pregunta = `El respaldo tiene ${x.lista.length} registros y ${x.fotos.length} fotos.${x.faltan ? `\nOJO: le faltan ${x.faltan} fotos que sí aparecen en los registros.` : ''}\n\nReemplazará TODO lo que hay ahora: ${docs.size} registros y ${urls.size} fotos. También se perderá lo que no hayas guardado. No se puede deshacer.\n\nSi necesitas lo actual, cancela y descarga primero un respaldo.\n\n¿Reemplazar todo?`;
    if (!confirm(pregunta)) return 'No se cambió nada.';
    try {
      await escribir((d, f, a) => {
        d.clear(); f.clear(); a.clear();
        x.lista.forEach(([r, v]) => d.put(v, r)); x.fotos.forEach(([id, b]) => f.put(b, id));
        a.put({ creado: Date.now(), cambio: 0 }, 'respaldo');
      });
    } catch (e) { throw new Error(e?.name === 'QuotaExceededError' ? 'No hay espacio para restaurar. Tus datos anteriores siguen igual.' : 'No se pudo restaurar. Tus datos anteriores siguen igual.'); }
    canal?.postMessage('restaurado'); location.reload();
    return 'Datos restaurados.';
  }

  // ---------- cuadro de respaldo ----------
  const crear = (tag, o = {}, ...h) => { const n = Object.assign(document.createElement(tag), o); n.append(...h); return n; };
  let mensaje = '', malo = false;
  async function pintar() {
    const caja = document.getElementById('respaldo'); if (!caja) return;
    if (!base) { caja.replaceChildren(crear('p', { className: 'aviso mal', textContent: 'No se puede guardar en este navegador. Usa Chrome, Edge o Safari, sin ventana privada o de incógnito.' })); return; }
    const a = base.transaction('ajustes').objectStore('ajustes'), [ultimo, r] = await Promise.all([pedir(a.get('cambio')), pedir(a.get('respaldo'))]);
    const falta = (ultimo || 0) > (r?.cambio || 0), abierto = caja.querySelector('details')?.open ?? !docs.size;
    const hacer = f => async () => {
      if (ocupado) return; ocupado = true; mensaje = 'Trabajando… No cierres la página.'; malo = false; pintar();
      try { mensaje = await f(); } catch (e) { mensaje = e?.message || 'Ocurrió un error.'; malo = true; }
      ocupado = false; pintar();
    };
    const entrada = crear('input', { type: 'file', accept: '.zip,.json', id: 'archivo-respaldo', disabled: ocupado });
    entrada.addEventListener('change', () => { const x = entrada.files[0]; if (x) hacer(() => restaurar(x))(); });
    const bajar = crear('button', { type: 'button', className: 'pri', textContent: 'Descargar respaldo completo', disabled: ocupado }); bajar.addEventListener('click', hacer(respaldar));
    const etiqueta = crear('label', { className: 'campo' }, 'Restaurar un respaldo (.zip) o cargar los datos iniciales (.json)', entrada); etiqueta.htmlFor = entrada.id;
    const estado = falta ? 'Hay cambios sin respaldo' : r ? `Al día (${fecha(r.creado)})` : 'Todavía no hay datos';
    caja.replaceChildren(crear('details', { className: 'bloque', open: abierto }, crear('summary', { textContent: `Respaldo: ${estado}` }),
      crear('div', { className: 'lista' }, crear('p', { className: 'nota', textContent: `En este dispositivo hay ${docs.size} registros y ${urls.size} fotos. Si borras los datos del navegador, también se borran. Guarda cada respaldo en un lugar seguro fuera de este dispositivo y no lo subas a GitHub. Incluye tu ayuda memoria.` }),
      crear('div', { className: 'acciones' }, bajar), etiqueta, ...(mensaje ? [crear('p', { className: malo ? 'aviso mal' : 'aviso bien', textContent: mensaje })] : []))));
  }

  const listo = (async () => {
    base = await abrir();
    base.onversionchange = () => base.close();
    const x = await leerTodo();
    x.docs.forEach(([r, v]) => docs.set(r, v)); x.fotos.forEach(([id, b]) => urls.set(id, URL.createObjectURL(b)));
    navigator.storage?.persist?.().catch(() => {});
    pintar();
  })().catch(() => { base = null; pintar(); });
  window.BITACORA_LOCAL = { url: id => urls.get(id) || '' };
  window.claude = { use: async n => { await listo; return base ? API[n] || null : null; } };
  addEventListener('DOMContentLoaded', pintar);
})();
