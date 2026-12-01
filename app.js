// Pantallas de la bitácora y guardado de datos.
(function () {
  const { corta, nombreMes, num } = L;
  const $ = s => document.querySelector(s);
  const ahora = new Date(), hoy = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
  const VISTAS = [['panel', 'Panel'], ['diario', 'Diario'], ['atenciones', 'Reportes'], ['seguimiento', 'Seguimiento'], ['pendientes', 'Pendientes'], ['plan', 'Plan del mes'], ['listas', 'Listas'], ['fotos', 'Fotos'], ['informe', 'Informe']];
  const COLECCIONES = ['reportes', 'frentes', 'pendientes', 'equipos', 'preventivos', 'objetivos', 'costos', 'meses', 'config', 'listas', 'paneles'];
  const S = {
    // crudos: como están guardados. datos: con los nombres actuales de las listas
    vista: 'panel', mes: hoy.slice(0, 7), crudos: Object.fromEntries(COLECCIONES.map(c => [c, []])), datos: Object.fromEntries(COLECCIONES.map(c => [c, []])), llegaron: new Set(),
    conclu: null, db: null, assets: null, descargas: null, soloLectura: false, estado: 'abriendo',
    borrador: null, sucio: false, importar: [], ocupado: false, textos: null, textosSucios: false, fotosInforme: '', frente: '', panel: null, pasoFotos: 'elegir', diaFotos: '',
    // Ayuda memoria: está en el espacio privado de cada persona, aparte de los datos compartidos
    yo: null, notas: [], notasListas: null, verPendientes: 'abiertos', verNotas: 'abiertas',
  };
  const uid = () => Math.random().toString(36).slice(2, 10);
  const urlFoto = f => f._url || (f.asset ? window.BITACORA_LOCAL.url(f.asset) : '');
  const reporte = f => S.datos.reportes.find(r => r.fecha === f);
  const docMes = () => S.datos.meses.find(m => m.id === S.mes) || {};
  const empresa = () => S.datos.config.find(c => c.id === 'empresa') || {};
  const tareasDe = mes => S.datos.frentes.filter(t => t.mes === mes);
  const meta = () => (num(docMes().meta) ?? 95) / 100;
  const ruta = col => (col === 'notas' ? `data/users/${S.yo}` : col);
  const docsDe = col => (col === 'notas' ? S.notas : S.datos[col]);
  const puedeNotas = () => puede() && !!S.yo && S.notasListas === true;
  const puede = () => !!S.db && !S.soloLectura && S.estado !== 'cortado';
  const deLista = tipo => S.datos.listas.filter(x => x.tipo === tipo).sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));
  const nombreTecnico = id => S.datos.listas.find(x => x.id === id)?.nombre || 'Técnico borrado';
  const nombres = a => (a.tecnicos || []).map(nombreTecnico).join(', ');

  // Si se corrige un nombre de una lista, los registros anteriores muestran el nombre nuevo
  function aplicarListas() {
    const items = S.crudos.listas;
    L.usarListas(items); RM.usarListas(items);
    const alias = [['lugar', 'campamento'], ['actividad', 'actividad'], ['tipoReporte', 'reporte']].map(([k, t]) => [k, new Map(items.filter(x => x.tipo === t).flatMap(x => (x.antes || []).map(n => [n, x.nombre])))]);
    const poner = o => { const c = alias.filter(([k, m]) => m.has(o[k])); return c.length ? { ...o, ...Object.fromEntries(c.map(([k, m]) => [k, m.get(o[k])])) } : o; };
    for (const c of COLECCIONES) S.datos[c] = c === 'listas' ? items : c === 'reportes' ? S.crudos[c].map(r => ({ ...r, actividades: r.actividades.map(poner) })) : S.crudos[c].map(poner);
    document.querySelectorAll('[data-cat]').forEach(n => n._poner?.());
  }

  // ---------- piezas ----------
  function el(tag, at = {}, ...hijos) {
    const n = document.createElement(tag); let valor;
    for (const [k, v] of Object.entries(at || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v; else if (k === 'value') valor = v;
      else if (k === 'checked' || k === 'disabled') n[k] = !!v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...hijos.flat(3).filter(x => x != null && x !== false));
    if (valor !== undefined) n.value = valor;
    return n;
  }
  const boton = (t, f, clase = '', o = {}) => el('button', { type: 'button', class: clase, onclick: f, ...o }, t);
  const nota = t => el('p', { class: 'nota' }, t);
  const dato = (v, t) => el('div', {}, el('b', {}, v), el('span', {}, t));
  const bloque = (titulo, ...h) => el('section', { class: 'bloque' }, typeof titulo === 'string' ? el('h2', {}, titulo) : titulo, h);
  const CHIPS = { Vencido: ['mal', '!'], Hoy: ['ojo', '●'], 'Próximos 7 días': ['', '○'], Cerrado: ['bien', '✓'], Hecho: ['bien', '✓'], Registrado: ['bien', '●'], Atendida: ['bien', '●'], Parcial: ['ojo', '◐'], 'No atendida': ['mal', '○'], 'Sin datos': ['mal', '○'], 'Sin dato': ['', '○'] };
  const chip = t => el('span', { class: 'chip ' + (CHIPS[t]?.[0] || '') }, el('span', { 'aria-hidden': 'true' }, CHIPS[t]?.[1] || '•'), t);
  const tabla = (cab, filas) => el('div', { class: 'tabla' }, el('table', {}, cab && el('thead', {}, el('tr', {}, cab.map(c => el('th', { scope: 'col' }, c)))), el('tbody', {}, filas.map(f => el('tr', {}, f.map(c => el('td', {}, c)))))));
  function avisar(t, tipo = 'bien') {
    const n = el('div', { class: 'aviso ' + tipo }, t); $('#mensajes').append(n);
    setTimeout(() => n.remove(), tipo === 'bien' ? 4500 : 9000);
  }
  // Pide un segundo clic antes de borrar
  function confirmar(t, t2, f) {
    let listo = false, reloj;
    const b = boton(t, () => {
      if (listo) { clearTimeout(reloj); f(); return; }
      listo = true; b.textContent = t2; reloj = setTimeout(() => { listo = false; b.textContent = t; }, 5000);
    }, 'chico peligro');
    return b;
  }
  const ERRORES = {
    quota_exceeded: 'El espacio de datos está lleno. Descarga un respaldo completo y libera espacio en el disco.', quota_or_state: 'El espacio para fotos está lleno.',
    resource_exhausted: 'Hay demasiados cambios seguidos. Espera un minuto y vuelve a guardar.', rate_limited: 'Hay demasiadas solicitudes. Espera un minuto e inténtalo otra vez.',
    revoked: 'Tu acceso cambió. Vuelve a abrir la bitácora.', invalid_argument: 'No se pudo guardar. Revisa si tienes permiso para editar o si el reporte es demasiado grande.',
    not_granted: 'Esta vista no tiene permiso para esa acción.', declined: 'Cancelaste la descarga.', too_large: 'El archivo es demasiado grande.',
    host_unavailable: 'Esta aplicación no puede guardar archivos. Abre la bitácora en un navegador.', extension_not_enabled: 'Este tipo de archivo no está disponible aquí.',
  };
  const explicar = e => ERRORES[e?.code] || (e?.code ? 'El servicio no respondió. Inténtalo otra vez.' : e?.message || 'Ocurrió un error. Inténtalo otra vez.');
  async function conReintento(f) {
    try { return await f(); } catch (e) {
      if (!['unavailable', 'store_unavailable'].includes(e?.code)) throw e;
      await new Promise(r => setTimeout(r, 700 + Math.random() * 800)); return f();
    }
  }
  async function guardarDoc(col, id, datos) {
    if (col === 'notas' ? !puedeNotas() : !puede()) throw new Error('No puedes guardar en esta vista.');
    await conReintento(() => S.db.doc(`${ruta(col)}/${id}`).set(datos));
  }

  // ---------- formularios ----------
  // def: { k, t: etiqueta, tipo, op: opciones, cat: lista que se puede ampliar, w: ancho de 12, mas: va en "Más datos" }
  const NUEVO = '+nuevo';
  function selectorTecnicos(def, obj, id, listo) {
    const elegidos = el('div', { class: 'acciones' });
    const sel = el('select', { id, 'data-cat': 'tecnico', onchange: () => {
      const v = sel.value; sel._poner();
      if (v === NUEVO) abrirLista('tecnico', null, x => poner([...(obj[def.k] || []), x.id])); else if (v) poner([...(obj[def.k] || []), v]);
    } });
    const poner = xs => { listo([...new Set(xs)]); sel._poner(); };
    sel._poner = () => {
      const ya = obj[def.k] || [];
      elegidos.replaceChildren(...ya.map(t => puede() ? boton(`${nombreTecnico(t)} ×`, () => poner((obj[def.k] || []).filter(x => x !== t)), 'chico elegido', { 'aria-label': `Quitar a ${nombreTecnico(t)}` }) : el('span', { class: 'chip' }, nombreTecnico(t))));
      sel.replaceChildren(...[['', ya.length ? 'Agregar otro…' : 'Elegir…'], ...deLista('tecnico').filter(x => x.activo !== false && !ya.includes(x.id)).map(x => [x.id, x.cargo ? `${x.nombre} · ${x.cargo}` : x.nombre]), ...(puede() ? [[NUEVO, '+ Agregar a la lista…']] : [])].map(([v, t]) => el('option', { value: v }, t)));
      sel.value = '';
    };
    sel._poner();
    return el('div', { class: `tecnicos c${def.w || 12}` }, el('label', { class: 'campo', for: id }, def.t, sel), elegidos);
  }
  function campo(def, obj, pref, cambio = () => {}) {
    const id = `${pref}-${def.k}`, listo = v => { obj[def.k] = v; cambio(def.k); };
    if (def.tipo === 'tecnicos') return selectorTecnicos(def, obj, id, listo);
    if (def.tipo === 'marca') return el('label', { class: `marca c${def.w || 4}`, for: id }, el('input', { id, type: 'checkbox', checked: obj[def.k], onchange: e => listo(e.target.checked) }), def.t);
    let n;
    if (def.tipo === 'lista') {
      n = el('select', { id, 'data-cat': def.cat, onchange: () => {
        if (n.value !== NUEVO) { listo(n.value); return; }
        n._poner(); abrirLista(def.cat, null, x => { listo(x.nombre); n._poner(); });
      } });
      n._poner = () => {
        const v = obj[def.k] ?? '', ops = (def.vacio === false ? def.op : ['', ...def.op.filter(Boolean)]).map(o => Array.isArray(o) ? o : [o, o || 'Sin indicar']);
        if (!ops.some(o => o[0] === v)) ops.push([v, v || 'Sin indicar']); // un valor oculto de la lista se sigue viendo
        if (def.cat && puede()) ops.push([NUEVO, '+ Agregar a la lista…']);
        n.replaceChildren(...ops.map(([x, t]) => el('option', { value: x }, t))); n.value = v;
      };
      n._poner();
    } else if (def.tipo === 'area') n = el('textarea', { id, rows: def.filas || 2, value: obj[def.k] ?? '', oninput: e => listo(e.target.value) });
    else if (def.tipo === 'num') n = el('input', { id, type: 'number', min: 0, max: def.max, step: 'any', inputmode: 'decimal', value: obj[def.k] ?? '', oninput: e => listo(e.target.value === '' ? null : Number(e.target.value)) });
    else n = el('input', { id, type: def.tipo === 'fecha' ? 'date' : def.tipo === 'hora' ? 'datetime-local' : 'text', required: def.req, list: def.sug ? id + '-sug' : null, value: obj[def.k] ?? '', oninput: e => listo(e.target.value) });
    if (def.req && n.tagName === 'TEXTAREA') n.required = true;
    const sug = def.sug && el('datalist', { id: id + '-sug' }, def.sug().map(x => el('option', { value: x })));
    return el('label', { class: `campo c${def.w || 4}`, for: id }, def.t, n, sug);
  }
  const campos = (defs, obj, pref, cambio) => el('div', { class: 'campos' }, defs.map(d => campo(d, obj, pref, cambio)));

  const ACORDAR = 'Opcional: datos por acordar con el residente';
  const plegado = (titulo, ...h) => el('details', {}, el('summary', {}, titulo), el('div', { class: 'lista' }, h));
  function listaEditable(obj, clave, defs, { nuevo, agregar, vacio, extra, pref, alCambiar }) {
    const caja = el('div', { class: 'lista' });
    const pintarFilas = () => {
      const xs = obj[clave] = obj[clave] || [];
      caja.replaceChildren(
        ...(xs.length ? xs.map((x, i) => {
          const mas = defs.filter(d => d.mas), otros = defs.filter(d => d.acordar), p = `${pref}-${i}`, cambio = k => { alCambiar?.(x, k, p); tocar(); };
          return el('div', { class: 'fila' }, campos(defs.filter(d => !d.mas && !d.acordar), x, p, cambio),
            mas.length ? el('details', {}, el('summary', {}, 'Más datos: ambiente, tiempos, observaciones y si es un reporte'), campos(mas, x, p, cambio)) : null,
            otros.length ? plegado(ACORDAR, campos(otros, x, p, cambio)) : null,
            el('div', { class: 'pie' }, el('div', {}, extra ? extra(x, i) : null), puede() && boton('Quitar', () => { xs.splice(i, 1); tocar(); pintarFilas(); }, 'chico peligro')));
        }) : [nota(vacio)]),
        ...(puede() ? [el('div', {}, boton(agregar, () => { xs.push(nuevo()); tocar(); pintarFilas(); }))] : []));
    };
    pintarFilas();
    return caja;
  }

  // ---------- reportes diarios ----------
  const VACIOS = { trabajadores: null, horasEfectivas: null, cantidad: null, meta: null, unidad: '', motivo: '', obs: '' };
  const actividad = (a = {}) => ({ ...L.nuevaActividad('', '', null, false), clase: '', id: uid(), ...VACIOS, tecnicos: [], tarea: '', ...a });
  function reporteVacio(fecha, o = {}) {
    return { fecha, origen: 'Manual', archivo: '', guardia: '', evidencia: '', actividades: [], programadas: [], personalDisponible: null, personalAsignado: null, hhDirectas: null, hhIndirectas: null, materiales: [], sinMateriales: false, restricciones: [], sinRestricciones: false, pruebas: [], fotos: [], notas: '', ...o };
  }
  const copia = r => JSON.parse(JSON.stringify(r));
  function tocar() { S.sucio = true; pintarBarra(); pintarFaltantes(); }
  let relojFaltantes;
  function pintarFaltantes(ya) {
    clearTimeout(relojFaltantes);
    if (!ya) { relojFaltantes = setTimeout(() => pintarFaltantes(true), 350); return; }
    const n = $('#faltantes'), b = S.borrador; if (!n || !b) return;
    const { falta, alertas } = RM.faltantes(b, S.datos);
    n.replaceChildren(...[...alertas.map(t => el('p', { class: 'aviso mal' }, t)),
      !b.actividades.some(a => (a.desc || '').trim()) ? nota('Agrega las actividades para revisar qué falta.') : falta.length ? el('p', { class: 'aviso' }, el('b', {}, 'Falta completar: '), falta.join(', ') + '.') : el('p', { class: 'aviso bien' }, 'Tus datos de este día están completos.')]);
  }
  function libre() {
    if (S.ocupado) { avisar('Espera a que termine de guardar.', 'ojo'); return false; }
    if (S.borrador && S.sucio) { avisar(`Guarda o descarta los cambios del ${corta(S.borrador.fecha)} antes de salir.`, 'ojo'); return false; }
    if (S.textosSucios) { avisar('Guarda o descarta los textos del informe antes de salir.', 'ojo'); return false; }
    if (S.conclu) { avisar('Guarda o descarta la conclusión de los reportes antes de salir.', 'ojo'); return false; }
    if (S.panel?.cargando) { avisar('Espera a que terminen de prepararse las fotos.', 'ojo'); return false; }
    if (S.panel?.sucio) { avisar('Guarda o descarta los cambios del panel de fotos antes de salir.', 'ojo'); return false; }
    if (S.importar.some(x => x.r)) { avisar('Guarda o cancela los PPTX que cargaste antes de salir.', 'ojo'); return false; }
    return true;
  }
  function cerrarDia() { (S.borrador?.fotos || []).forEach(f => f._url && URL.revokeObjectURL(f._url)); S.borrador = null; S.sucio = false; }
  function abrirDia(fecha) {
    if (!libre()) return;
    if (!L.esFecha(fecha)) { avisar('Elige una fecha válida.', 'ojo'); return; }
    cerrarDia();
    const r = reporte(fecha);
    S.borrador = reporteVacio(fecha, r ? copia(r) : {});
    S.borrador._base = r?.actualizado || null; S.borrador._nuevo = !r;
    // Se muestran los valores propuestos para que se revisen; se guardan solo si se guarda el día
    S.borrador.actividades = S.borrador.actividades.map(a => { const t = RM.tareaDe(a, tareasDe(fecha.slice(0, 7))); return { ...VACIOS, ...a, tecnicos: a.tecnicos || [], id: a.id || uid(), tarea: t?.idTarea || '', ...RM.campos(a, t) }; });
    S.mes = fecha.slice(0, 7); irA('diario', true); window.scrollTo(0, 0);
  }

  // Sube las fotos nuevas y guarda el día. Devuelve cuántas fotos no se pudieron subir.
  async function guardarDia(b, progreso = () => {}) {
    const fotos = [], datos = f => ({ asset: f.asset, leyenda: f.leyenda || '', actividad: f.actividad || '', ...(f.huella ? { huella: f.huella } : {}) }); let fallidas = 0, causa = '';
    for (const [i, f] of (b.fotos || []).entries()) {
      if (!f.blob) { fotos.push(datos(f)); continue; }
      progreso(`Subiendo foto ${i + 1} de ${b.fotos.length}…`);
      try {
        if (!S.assets) throw new Error('Solo quien puede editar la bitácora puede subir fotos.');
        const r = await conReintento(() => S.assets.upload(f.blob, { type: 'image/jpeg' }));
        f.asset = r.id; delete f.blob; // si falla el guardado, no se vuelve a subir
        fotos.push(datos(f));
      } catch (e) { fallidas++; causa = explicar(e); }
    }
    // Al guardar desde el Diario o un PPTX, el día deja de ser «solo reportes»
    const limpio = Object.fromEntries(Object.entries(b).filter(([k]) => !k.startsWith('_') && k !== 'id' && k !== 'parcial'));
    const con = (xs, ...ks) => (xs || []).filter(x => ks.some(k => x[k] !== '' && x[k] != null));
    Object.assign(limpio, {
      fotos, actividades: con(b.actividades, 'desc'), programadas: con(b.programadas, 'desc'), materiales: con(b.materiales, 'desc'),
      restricciones: con(b.restricciones, 'desc'), pruebas: con(b.pruebas, 'equipo', 'prueba', 'resultado'), actualizado: new Date().toISOString() + '-' + uid(),
    });
    await guardarDoc('reportes', b.fecha, limpio);
    return { fallidas, causa, limpio };
  }
  async function borrarFotos(ids, excepto) {
    if (!S.assets) return;
    // Una foto que sigue en un reporte o en un panel no se borra
    const enUso = new Set([...S.datos.reportes.filter(r => r.fecha !== excepto).flatMap(r => r.fotos || []), ...S.datos.paneles.flatMap(p => [...(p.fotos || []), ...(p.aparte || [])])].map(f => f.asset));
    for (const id of new Set(ids.filter(Boolean))) if (!enUso.has(id)) { try { await S.assets.delete(id); } catch { /* la foto ya no se muestra en ningún reporte */ } }
  }

  async function guardarBorrador(forzar) {
    const b = S.borrador; if (!b || S.ocupado) return;
    const actual = reporte(b.fecha);
    if (!forzar && (actual?.actualizado || null) !== b._base) { b._conflicto = true; pintarBarra(); return; }
    const negativa = b.actividades.some(a => ['avance', 'trabajadores', 'horasEfectivas', 'cantidad', 'meta'].some(k => num(a[k]) < 0));
    if (negativa) { avisar('Las cantidades y horas no pueden ser negativas.', 'ojo'); return; }
    const malas = (b.programadas || []).filter(p => p.desc && !L.esFecha(p.fecha));
    if (malas.length) { avisar('Pon una fecha en cada actividad programada.', 'ojo'); return; }
    S.ocupado = true; pintarBarra('Guardando…');
    const antes = (actual?.fotos || []).map(f => f.asset);
    try {
      const { fallidas, causa, limpio } = await guardarDia(b, pintarBarra);
      S.ocupado = false;
      if (fallidas) {
        // Se guardó el resto; las fotos que fallaron siguen en la pantalla para volver a intentar
        b._base = limpio.actualizado; b._nuevo = false; b._conflicto = false; pintarBarra();
        avisar(`Se guardó el reporte, pero faltan ${fallidas} fotos. ${causa}`, 'mal'); return;
      }
      cerrarDia(); pintar(true); avisar(`Reporte del ${corta(b.fecha)} guardado.`);
      await borrarFotos(antes.filter(id => !limpio.fotos.some(f => f.asset === id)), b.fecha);
    } catch (e) { S.ocupado = false; pintarBarra(); avisar(explicar(e), 'mal'); }
  }
  async function borrarDia() {
    const b = S.borrador; if (!b || S.ocupado) return;
    S.ocupado = true; pintarBarra('Borrando…');
    try {
      await conReintento(() => S.db.doc('reportes/' + b.fecha).delete());
      S.ocupado = false; cerrarDia(); pintar(true); avisar(`Reporte del ${corta(b.fecha)} borrado.`);
      await borrarFotos((b.fotos || []).map(f => f.asset), b.fecha);
    } catch (e) { S.ocupado = false; pintarBarra(); avisar(explicar(e), 'mal'); }
  }

  function pintarBarra(texto) {
    const n = $('#barra-dia'), b = S.borrador; if (!n || !b) return;
    if (S.ocupado) { if (typeof texto === 'string') n.replaceChildren(el('span', {}, texto)); return; }
    if (b._conflicto) {
      n.replaceChildren(el('span', {}, 'Otra persona cambió este día mientras lo editabas.'), el('div', { class: 'acciones' },
        boton('Ver su versión', () => { cerrarDia(); abrirDia(b.fecha); }), boton('Guardar la mía', () => guardarBorrador(true), 'pri')));
      return;
    }
    n.replaceChildren(el('span', {}, !puede() ? 'Solo lectura' : S.sucio ? 'Cambios sin guardar' : b._nuevo ? 'Reporte nuevo' : 'Sin cambios'), el('div', { class: 'acciones' },
      boton(S.sucio ? 'Descartar' : 'Volver', () => { cerrarDia(); pintar(true); }),
      puede() && boton('Guardar reporte', () => guardarBorrador(), 'pri', { disabled: !S.sucio })));
  }

  function editorDia() {
    const b = S.borrador, pref = 'dia-' + b.fecha;
    const eval_ = b.programadas.length ? [...new Set(b.programadas.map(p => (p.fecha || '').slice(0, 7)).filter(Boolean))].flatMap(m => L.evaluarProgramadas([...S.datos.reportes.filter(r => r.fecha !== b.fecha), b].sort((x, y) => x.fecha.localeCompare(y.fecha)), m)) : [];
    const cajaFotos = el('div', { class: 'lista' });
    // El estado sigue al avance mientras nadie elija otro; al elegir una tarea se copian sus datos
    const avancePrevio = new WeakMap(b.actividades.map(a => [a, a.avance])), tecnicosPrevios = new WeakMap(b.actividades.map(a => [a, (a.tecnicos || []).length]));
    const propuesto = a => RM.campos({ avance: a.avance }, null).estado;
    const alCambiar = (a, k, p) => {
      const poner = (c, v) => { a[c] = v; const n = document.getElementById(`${p}-${c}`); if (n?._poner) n._poner(); else if (n) n.value = v ?? ''; };
      if (k === 'tecnicos') { poner('trabajadores', RM.trabajadoresDe(a, tecnicosPrevios.get(a) || 0)); tecnicosPrevios.set(a, a.tecnicos.length); }
      if (k === 'avance') {
        if ((a.estado || '') === propuesto({ avance: avancePrevio.get(a) ?? null })) poner('estado', propuesto(a));
        avancePrevio.set(a, a.avance);
      }
      const t = k === 'tarea' && RM.tareaDe(a, tareasDe(b.fecha.slice(0, 7)));
      if (t) { if (t.actividad) poner('actividad', t.actividad); if (t.servicio) poner('servicio', t.servicio); if (!a.lugar && t.lugar) poner('lugar', t.lugar); }
    };
    const pintarFotos = () => cajaFotos.replaceChildren(
      b.fotos.length ? el('div', { class: 'fotos' }, b.fotos.map((f, i) => el('figure', {},
        el('img', { src: urlFoto(f), alt: f.leyenda || 'Foto del trabajo', loading: 'lazy' }),
        campo({ k: 'leyenda', t: 'Descripción', w: 12 }, f, `${pref}-foto-${i}`, tocar),
        campo({ k: 'actividad', t: 'Actividad relacionada', tipo: 'lista', w: 12, op: b.actividades.filter(a => a.desc).map(a => [a.id, a.desc.slice(0, 80)]) }, f, `${pref}-foto-${i}`, tocar),
        puede() && el('div', {}, boton('Quitar foto', () => { if (f._url) URL.revokeObjectURL(f._url); b.fotos.splice(i, 1); tocar(); pintarFotos(); }, 'chico peligro'))))) : nota('Este día no tiene fotos.'),
      S.assets && puede() ? el('label', { class: 'campo', for: pref + '-subir' }, 'Agregar fotos', el('input', {
        id: pref + '-subir', type: 'file', accept: 'image/*', multiple: true, onchange: async e => {
          const archivos = [...e.target.files]; let malas = 0; e.target.value = '';
          for (const a of archivos) {
            try { const blob = await PPT.prepararFoto(a); if (!blob) { malas++; continue; } const huella = await PPT.huella(blob); if (S.borrador !== b) return; b.fotos.push({ blob, huella, _url: URL.createObjectURL(blob), leyenda: '', actividad: '' }); } catch { malas++; }
          }
          if (archivos.length > malas) tocar();
          if (malas) avisar(`No se pudieron abrir ${malas} imágenes. Usa JPG o PNG.`, 'ojo');
          pintarFotos();
        },
      })) : nota('Para subir fotos necesitas permiso de edición.'));
    pintarFotos();

    const cuerpo = [
      bloque(el('div', { class: 'titulo' }, el('h2', {}, `Reporte del ${corta(b.fecha)}/${b.fecha.slice(0, 4)}`), el('div', { class: 'acciones' }, el('span', { class: 'chip' }, b.origen), !b._nuevo && puede() && confirmar('Borrar día', 'Confirmar: borrar día y fotos', borrarDia))),
        b.archivo ? nota(`Archivo: ${b.archivo}`) : null,
        b.parcial ? el('p', { class: 'aviso' }, 'Este día solo tiene reportes agregados a mano. Si lo guardas aquí, contará como reporte diario.') : null,
        campos([{ k: 'guardia', t: 'Guardia', tipo: 'lista', op: RM.GUARDIAS, w: 3 }], b, pref, tocar),
        el('div', { id: 'faltantes', class: 'lista', role: 'status' }),
        plegado(ACORDAR, campos([{ k: 'evidencia', t: 'Código de evidencia del día', w: 6 }], b, pref, tocar))),
      bloque('Actividades realizadas', listaEditable(b, 'actividades', [
        { k: 'desc', t: 'Actividad', tipo: 'area', w: 12 }, { k: 'tipo', t: 'Actividad general / objetivo', w: 3 }, { k: 'avance', t: 'Avance (%)', tipo: 'num', max: 100, w: 2 },
        { k: 'clase', t: 'Tipo de trabajo', tipo: 'lista', op: L.CLASES, w: 3 }, { k: 'lugar', t: 'Lugar', tipo: 'lista', op: L.LUGARES, cat: 'campamento', w: 2 }, { k: 'noProg', t: 'No programada', tipo: 'marca', w: 2 },
        { k: 'tarea', t: 'Tarea', tipo: 'lista', w: 6, op: tareasDe(b.fecha.slice(0, 7)).filter(t => t.idTarea).map(t => [t.idTarea, [t.nombre, t.lugar].filter(Boolean).join(' · ')]) }, { k: 'actividad', t: 'Actividad del Registro Maestro', tipo: 'lista', op: RM.ACTIVIDADES, cat: 'actividad', w: 6 },
        { k: 'tecnicos', t: 'Técnicos', tipo: 'tecnicos', w: 12 },
        { k: 'estado', t: 'Estado', tipo: 'lista', op: RM.ESTADOS, w: 6 }, { k: 'motivo', t: 'Motivo de demora', tipo: 'lista', op: RM.MOTIVOS, w: 6 },
        { k: 'trabajadores', t: 'Trabajadores', tipo: 'num', w: 4 }, { k: 'horasEfectivas', t: 'Horas efectivas en total', tipo: 'num', w: 4 }, { k: 'cantidad', t: 'Avance de hoy (cantidad)', tipo: 'num', w: 4 },
        { k: 'servicio', t: 'Tipo de servicio', tipo: 'lista', op: RM.SERVICIOS, w: 6, acordar: true }, { k: 'unidad', t: 'Unidad, si no hay tarea', tipo: 'lista', op: RM.UNIDADES, w: 3, acordar: true }, { k: 'meta', t: 'Meta, si no hay tarea', tipo: 'num', w: 3, acordar: true },
        { k: 'ambiente', t: 'Ambiente o equipo', w: 6, mas: true, sug: () => S.datos.equipos.map(e => [e.codigo, e.nombre].filter(Boolean).join(' – ')) }, { k: 'obs', t: 'Observaciones', tipo: 'area', w: 12, mas: true },
        { k: 'solicitante', t: 'Quién lo solicitó', w: 3, mas: true }, { k: 'hSolicitud', t: 'Hora de solicitud', tipo: 'hora', w: 3, mas: true }, { k: 'hInicio', t: 'Hora de inicio', tipo: 'hora', w: 3, mas: true }, { k: 'hTermino', t: 'Hora de término', tipo: 'hora', w: 3, mas: true },
        { k: 'esReporte', t: '¿Es un reporte?', tipo: 'lista', vacio: false, op: [['', 'Según el texto'], 'Sí', 'No'], w: 3, mas: true },
      ], { alCambiar, pref: pref + '-act', nuevo: () => actividad(), agregar: 'Agregar actividad', vacio: 'Agrega lo que se ejecutó este día.' }),
        nota('Avance de hoy es la cantidad hecha ese día, no el porcentaje ni el acumulado. Horas efectivas es la suma de las horas reales de todos en esa actividad; si alguien hizo varias, reparte sus horas. Si falta una tarea, créala en Seguimiento.'), nota('Al elegir técnicos se completa el número de trabajadores; puedes cambiarlo. Si la actividad es un reporte, guarda el día y completa su tipo y causa en la pestaña Reportes.')),
      bloque('Programado para después', listaEditable(b, 'programadas', [
        { k: 'desc', t: 'Actividad programada', tipo: 'area', w: 12 }, { k: 'fecha', t: 'Fecha programada', tipo: 'fecha', w: 3 }, { k: 'tipo', t: 'Actividad general / objetivo', w: 3 }, { k: 'avance', t: 'Avance (%)', tipo: 'num', max: 100, w: 2 },
        { k: 'estado', t: 'Resultado', tipo: 'lista', vacio: false, op: ['Automático', 'Atendida', 'No atendida', 'No evaluar'], w: 4 }, { k: 'motivo', t: 'Motivo, si no se atendió', tipo: 'lista', op: RM.MOTIVOS.slice(1).filter(m => !m.startsWith('ADELANTO')), w: 6 },
      ], {
        pref: pref + '-prog', nuevo: () => ({ desc: '', fecha: L.moverDia(b.fecha, 1), tipo: '', avance: null, estado: 'Automático', motivo: '' }), agregar: 'Agregar programada', vacio: 'Agrega lo programado para el día siguiente.',
        extra: (p, i) => { const r = !S.sucio && eval_.find(x => x.desde === b.fecha && x.indice === i); return r ? el('span', { class: 'acciones' }, chip(r.estado), el('span', { class: 'nota' }, r.manual ? 'Marcado a mano' : r.con ? `${corta(r.conFecha)}: ${r.con}` : r.estado === 'Sin dato' ? `Falta el reporte del ${corta(r.fecha)}` : 'No hay una actividad parecida en esa fecha')) : null; },
      })),
      bloque('Personal y horas hombre', campos([{ k: 'personalDisponible', t: 'Personal disponible', tipo: 'num', w: 3 }, { k: 'personalAsignado', t: 'Personal asignado', tipo: 'num', w: 3 }, { k: 'hhDirectas', t: 'HH directas', tipo: 'num', w: 3 }], b, pref, tocar),
        nota('Pon el total del equipo. Si dejas vacías las HH directas y todas las actividades tienen horas efectivas, la app suma esas horas.'),
        plegado(ACORDAR, campos([{ k: 'hhIndirectas', t: 'HH indirectas', tipo: 'num', w: 3 }], b, pref, tocar), nota('Son charlas, traslados, permisos y preparación.'))),
      bloque('Materiales', campos([{ k: 'sinMateriales', t: 'No se usaron materiales', tipo: 'marca', w: 12 }], b, pref, tocar), listaEditable(b, 'materiales', [{ k: 'desc', t: 'Material', w: 6 }, { k: 'cantidad', t: 'Cantidad', tipo: 'num', w: 3 }, { k: 'unidad', t: 'Unidad', w: 3 }], { pref: pref + '-mat', nuevo: () => ({ desc: '', cantidad: null, unidad: '' }), agregar: 'Agregar material', vacio: 'No hay materiales registrados.' })),
      bloque('Restricciones', campos([{ k: 'sinRestricciones', t: 'No hubo restricciones', tipo: 'marca', w: 12 }], b, pref, tocar), listaEditable(b, 'restricciones', [{ k: 'desc', t: 'Restricción', w: 6 }, { k: 'horas', t: 'Horas afectadas', tipo: 'num', w: 3 }], { pref: pref + '-res', nuevo: () => ({ desc: '', horas: null }), agregar: 'Agregar restricción', vacio: 'No hay restricciones registradas.' })),
      bloque('Pruebas', listaEditable(b, 'pruebas', [{ k: 'equipo', t: 'Equipo o circuito', w: 6 }, { k: 'prueba', t: 'Prueba', w: 6 }, { k: 'resultado', t: 'Resultado y unidad', w: 6 }, { k: 'conforme', t: 'Conformidad', tipo: 'lista', op: ['Conforme', 'No conforme'], w: 4 }], { pref: pref + '-pru', nuevo: () => ({ equipo: '', prueba: '', resultado: '', conforme: '' }), agregar: 'Agregar prueba', vacio: 'No hay pruebas registradas.' })),
      bloque('Fotos', cajaFotos),
      bloque('Notas', campos([{ k: 'notas', t: 'Observaciones del día', tipo: 'area', filas: 3, w: 12 }], b, pref, tocar), nota('Las notas aparecen en el informe mensual.')),
    ];
    if (!puede()) cuerpo.forEach(s => s.querySelectorAll('input, select, textarea').forEach(n => { n.disabled = true; }));
    return [...cuerpo, el('div', { class: 'barra', id: 'barra-dia' })];
  }

  // ---------- carga de PPTX ----------
  function completar(r) {
    const previos = S.datos.reportes.filter(x => x.fecha < r.fecha && x.fecha >= L.moverDia(r.fecha, -15)).sort((a, b) => b.fecha.localeCompare(a.fecha)).flatMap(x => x.actividades || []);
    const ts = tareasDe(r.fecha.slice(0, 7)), abiertas = S.datos.frentes.length ? ts : [];
    r.actividades = r.actividades.map(a => {
      const p = previos.filter(x => RM.tareaDe(x, abiertas)).find(x => L.parecido(a.desc, x.desc) >= 0.7), t = p ? RM.tareaDe(p, abiertas) : null;
      const n = actividad({ ...a, tarea: t?.idTarea || '' }); return { ...n, ...RM.campos({ ...a }, t) };
    });
    r.fotos.forEach(f => {
      const m = r.actividades.map(a => [L.parecido(f.leyenda, a.desc), a.id]).sort((x, y) => y[0] - x[0]);
      f.actividad = r.actividades.length === 1 ? r.actividades[0].id : m[0]?.[0] >= 0.6 && m[0][0] > (m[1]?.[0] || 0) ? m[0][1] : '';
    });
    return r;
  }
  // Reportes ya guardados con datos propios que no tienen el mismo texto en el PPT: se elige con cuál se unen
  const sueltas = (previo, r) => (previo?.actividades || []).filter(a => a.id && (a.manual || a.causa || a.sustento || a.accion) && !r.actividades.some(x => L.limpiar(x.desc) === L.limpiar(a.desc)));
  function prepararUnion(x) {
    const previo = reporte(x.r.fecha), libres = x.r.actividades.filter(a => !(previo?.actividades || []).some(v => L.limpiar(v.desc) === L.limpiar(a.desc)));
    x.unir = {};
    for (const s of sueltas(previo, x.r)) {
      const m = libres.filter(a => !Object.values(x.unir).includes(a.id)).map(a => [L.parecido(s.desc, a.desc), a.id]).sort((p, q) => q[0] - p[0])[0];
      x.unir[s.id] = m?.[0] >= 0.6 ? m[1] : '';
    }
  }
  async function cargar(archivos) {
    const xs = [...archivos]; if (!xs.length || S.ocupado) return;
    if (!puede()) { avisar('No puedes guardar en esta vista.', 'ojo'); return; }
    if (typeof JSZip === 'undefined') { avisar('No se cargó el lector de PowerPoint. Revisa tu conexión y vuelve a abrir la bitácora.', 'mal'); return; }
    S.ocupado = true; pintarImportar('Leyendo los PPTX…');
    for (const a of xs) {
      if (!/\.pptx$/i.test(a.name)) { S.importar.push({ nombre: a.name, error: /\.pdf$/i.test(a.name) ? 'Los PDF no se leen. Sube el .pptx o registra el día a mano.' : 'No es un archivo .pptx.' }); continue; }
      try {
        const r = completar(await PPT.leerPptx(a, Number(S.mes.slice(0, 4)))), previo = reporte(r.fecha);
        if (S.importar.some(x => x.r?.fecha === r.fecha)) { S.importar.push({ nombre: a.name, error: `Ya cargaste otro PPTX del ${corta(r.fecha)}.` }); continue; }
        const x = { nombre: a.name, r, existe: !!previo, modo: !previo ? 'guardar' : previo.parcial ? 'reemplazar' : (previo.fotos || []).length || !r.fotos.length ? 'omitir' : 'fotos' };
        prepararUnion(x); S.importar.push(x);
      } catch (e) { S.importar.push({ nombre: a.name, error: explicar(e) }); }
    }
    S.importar.sort((x, y) => (x.r?.fecha || '9').localeCompare(y.r?.fecha || '9'));
    S.ocupado = false; pintarImportar();
  }
  // Al reemplazar se conservan HH, materiales y los datos agregados a cada actividad
  function fundir(previo, r, modo, unir = {}) {
    const base = reporteVacio(r.fecha, copia(previo));
    if (modo === 'fotos') {
      const ids = new Map(r.actividades.map(a => [a.id, a.desc]));
      const nuevas = r.fotos.filter(f => !f.huella || !base.fotos.some(x => x.huella === f.huella)).map(f => ({ ...f, actividad: base.actividades.find(a => a.id && L.limpiar(a.desc) === L.limpiar(ids.get(f.actividad)))?.id || (base.actividades.length === 1 ? base.actividades[0].id || '' : '') }));
      return { ...base, fotos: [...base.fotos, ...nuevas] };
    }
    const cambio = new Map(), resto = sueltas(base, r), unidas = new Set();
    const acts = r.actividades.map(a => {
      const v = base.actividades.find(x => L.limpiar(x.desc) === L.limpiar(a.desc)) || resto.find(x => unir[x.id] === a.id && !unidas.has(x));
      if (!v) return a;
      unidas.add(v);
      cambio.set(a.id, v.id || a.id);
      // El estado propuesto sigue al nuevo avance; si alguien eligió otro, se conserva
      const avance = a.avance ?? (v.manual ? v.avance : null), nuevo = RM.campos({ avance }, null).estado;
      const antes = RM.campos({ ...v, estado: undefined }, null).estado, estado = v.estado === undefined || v.estado === antes ? nuevo : v.estado;
      return { ...a, ...v, id: v.id || a.id, desc: a.desc, tipo: a.tipo, avance, noProg: a.noProg, estado, manual: false, tarea: v.tarea ?? (RM.tareaDe(v, tareasDe(r.fecha.slice(0, 7)))?.idTarea || a.tarea) };
    });
    const prog = r.programadas.map(p => { const v = base.programadas.find(x => x.fecha === p.fecha && L.limpiar(x.desc) === L.limpiar(p.desc)); return { ...p, estado: v?.estado || p.estado, motivo: v?.motivo || '' }; });
    return { ...base, origen: 'PPT', archivo: r.archivo, actividades: [...acts, ...resto.filter(x => !unidas.has(x))], programadas: prog, fotos: r.fotos.length ? r.fotos.map(f => {
      const { blob, ...n } = { ...f, actividad: cambio.get(f.actividad) || f.actividad }, igual = f.huella && base.fotos.find(x => x.huella === f.huella);
      return igual ? { ...n, asset: igual.asset } : { ...n, blob }; // la misma foto conserva su archivo
    }) : base.fotos };
  }
  async function guardarImportados() {
    const xs = S.importar.filter(x => x.r && x.modo !== 'omitir' && !x.listo); if (!xs.length || S.ocupado) return;
    S.ocupado = true; let bien = 0, fotosMal = 0, causa = '', error = '';
    for (const [i, x] of xs.entries()) {
      const pre = `Guardando ${i + 1} de ${xs.length} (${corta(x.r.fecha)}). `; pintarImportar(pre);
      const previo = reporte(x.r.fecha);
      if (previo && !x.existe) { x.existe = true; x.modo = 'omitir'; prepararUnion(x); x.r.avisos.push('Otra persona guardó este día. Elige qué hacer.'); continue; }
      const final = x.final || (previo ? fundir(previo, x.r, x.modo, x.unir) : reporteVacio(x.r.fecha, { origen: 'PPT', archivo: x.r.archivo, actividades: x.r.actividades, programadas: x.r.programadas, fotos: x.r.fotos }));
      x.final = final;
      try {
        const g = await guardarDia(final, t => pintarImportar(pre + t));
        x.listo = true; bien++; fotosMal += g.fallidas; causa = g.causa || causa;
        if (previo && x.modo === 'reemplazar') await borrarFotos((previo.fotos || []).map(f => f.asset).filter(id => !g.limpio.fotos.some(f => f.asset === id)), x.r.fecha);
      } catch (e) { error = explicar(e); break; }
    }
    S.ocupado = false;
    if (bien) S.mes = xs.find(x => x.listo).r.fecha.slice(0, 7);
    S.importar = S.importar.filter(x => !x.listo && x.r && (x.modo !== 'omitir' || x.r.avisos.some(a => a.startsWith('Otra persona'))));
    pintar(true);
    if (bien) avisar(`${bien} ${bien === 1 ? 'reporte guardado' : 'reportes guardados'}.`);
    if (fotosMal) avisar(`No se subieron ${fotosMal} fotos. ${causa}`, 'mal');
    if (error) avisar(`Se detuvo el guardado. ${error}`, 'mal');
  }
  function pintarImportar(texto) {
    const n = $('#importar'); if (!n) return;
    if (S.ocupado) { n.replaceChildren(el('p', { class: 'aviso' }, texto || 'Trabajando…')); return; }
    const xs = S.importar; if (!xs.length) { n.replaceChildren(); return; }
    const total = xs.filter(x => x.r && x.modo !== 'omitir').length;
    n.replaceChildren(tabla(['Fecha', 'Archivo', 'Lo que se leyó', 'Qué hacer'], xs.map((x, i) => x.error ? ['—', x.nombre, el('span', { class: 'chip mal' }, x.error), '—'] : [
      corta(x.r.fecha), x.nombre,
      el('div', {}, `${x.r.actividades.filter(a => !a.noProg).length} ejecutadas, ${x.r.actividades.filter(a => a.noProg).length} no programadas, ${x.r.programadas.length} programadas y ${x.r.fotos.length} fotos`, x.r.avisos.map(a => el('div', { class: 'aviso' }, a))),
      x.existe ? el('div', { class: 'lista' }, campo({ k: 'modo', t: 'Ese día ya existe', tipo: 'lista', vacio: false, w: 12, op: reporte(x.r.fecha)?.parcial ? [['reemplazar', 'Guardar el PPT y conservar los reportes'], ['omitir', 'No hacer nada']] : [['fotos', 'Solo agregar las fotos'], ['reemplazar', 'Reemplazar actividades y fotos'], ['omitir', 'No hacer nada']] }, x, 'imp-' + i, () => pintarImportar()),
        x.modo === 'reemplazar' ? sueltas(reporte(x.r.fecha), x.r).map(s => campo({ k: s.id, t: `Ya guardado: «${s.desc}». ¿Cuál es en el PPT?`, tipo: 'lista', vacio: false, w: 12, op: [['', 'No está; conservarlo aparte'], ...x.r.actividades.map(a => [a.id, a.desc.slice(0, 80)])] }, x.unir, 'unir-' + i)) : null) : 'Guardar como nuevo',
    ])), el('div', { class: 'acciones' }, boton(`Guardar ${total} ${total === 1 ? 'reporte' : 'reportes'}`, guardarImportados, 'pri', { disabled: !total }), boton('Cancelar', () => { S.importar = []; pintarImportar(); })));
  }

  // ---------- fichas (frentes, pendientes, equipos, etc.) ----------
  const FICHAS = {
    frentes: { uno: 'tarea', nueva: true, porMes: true, nuevo: () => ({ ejecutado: 0, estado: '' }), ayuda: 'Sirve para llevar el avance de tus trabajos. Lo ejecutado suma el avance inicial y las cantidades que registres cada día. No repitas en el avance inicial lo que vas a registrar por día.', campos: [{ k: 'nombre', t: 'Tarea', req: true, w: 12 }, { k: 'lugar', t: 'Lugar', tipo: 'lista', op: L.LUGARES, cat: 'campamento', w: 4 }, { k: 'unidad', t: 'Unidad', tipo: 'lista', op: RM.UNIDADES, w: 4 }, { k: 'total', t: 'Cantidad total', tipo: 'num', w: 4 }, { k: 'actividad', t: 'Actividad del Registro Maestro', tipo: 'lista', op: RM.ACTIVIDADES, cat: 'actividad', w: 12 }, { k: 'servicio', t: 'Tipo de servicio (por acordar, opcional)', tipo: 'lista', op: RM.SERVICIOS, w: 6 }, { k: 'estado', t: 'Estado especial', tipo: 'lista', op: [RM.ESTADOS[2]], w: 6 }, { k: 'ejecutado', t: 'Avance inicial (sin detalle diario)', tipo: 'num', w: 4 }, { k: 'inicio', t: 'Fecha de inicio real', tipo: 'fecha', w: 4 }, { k: 'fin', t: 'Fecha de fin real', tipo: 'fecha', w: 4 }] },
    notas: { uno: 'nota', nueva: true, nuevo: () => ({ tipo: 'nota', hecho: false, hechoEl: '', creado: hoy }), ayuda: 'Se guarda en este dispositivo. No sale en el informe, pero sí en el respaldo completo.', campos: [{ k: 'texto', t: 'Qué quieres recordar', tipo: 'area', filas: 5, req: true, w: 12 }, { k: 'fecha', t: 'Recordar el día (opcional)', tipo: 'fecha', w: 6 }] },
    pendientes: { uno: 'pendiente', nuevo: () => ({ estado: 'Abierto', creado: hoy }), ayuda: 'Sale en el informe de un mes si se registró hasta el último día de ese mes y seguía abierto.', campos: [{ k: 'desc', t: 'Pendiente', tipo: 'area', req: true, w: 12 }, { k: 'detalle', t: 'Qué falta o qué se necesita (opcional; no sale en el informe)', tipo: 'area', w: 12 }, { k: 'lugar', t: 'Lugar', tipo: 'lista', op: L.LUGARES, cat: 'campamento', w: 4 }, { k: 'prioridad', t: 'Prioridad', tipo: 'lista', op: ['Alta', 'Media', 'Baja'], w: 4 }, { k: 'responsable', t: 'Responsable', w: 4, sug: () => deLista('tecnico').filter(x => x.activo !== false).map(x => x.nombre) }, { k: 'creado', t: 'Fecha de registro', tipo: 'fecha', w: 3 }, { k: 'compromiso', t: 'Fecha de compromiso', tipo: 'fecha', w: 3 }, { k: 'estado', t: 'Estado', tipo: 'lista', vacio: false, op: ['Abierto', 'En proceso', 'Cerrado'], w: 3 }, { k: 'cerrado', t: 'Fecha de cierre', tipo: 'fecha', w: 3 }] },
    equipos: { uno: 'equipo', nuevo: () => ({ estado: 'Por verificar' }), campos: [{ k: 'codigo', t: 'Código', w: 4 }, { k: 'nombre', t: 'Equipo', req: true, w: 4 }, { k: 'tipo', t: 'Tipo', w: 4 }, { k: 'lugar', t: 'Lugar', tipo: 'lista', op: L.LUGARES, cat: 'campamento', w: 4 }, { k: 'ambiente', t: 'Ambiente', w: 4 }, { k: 'estado', t: 'Estado', tipo: 'lista', vacio: false, op: ['Por verificar', 'Operativo', 'En observación', 'Fuera de servicio'], w: 4 }] },
    objetivos: { uno: 'objetivo', porMes: true, campos: [{ k: 'desc', t: 'Objetivo', tipo: 'area', req: true, w: 12 }, { k: 'unidad', t: 'Unidad', w: 4 }, { k: 'meta', t: 'Meta', tipo: 'num', w: 4 }, { k: 'logrado', t: 'Logrado', tipo: 'num', w: 4 }] },
    preventivos: { uno: 'preventivo', porMes: true, nuevo: () => ({ estado: 'Programado' }), campos: [{ k: 'desc', t: 'Trabajo preventivo', tipo: 'area', req: true, w: 12 }, { k: 'equipo', t: 'Equipo', w: 6, sug: () => S.datos.equipos.map(e => [e.codigo, e.nombre].filter(Boolean).join(' – ')) }, { k: 'lugar', t: 'Lugar', tipo: 'lista', op: L.LUGARES, cat: 'campamento', w: 3 }, { k: 'fecha', t: 'Fecha programada', tipo: 'fecha', w: 3 }, { k: 'estado', t: 'Estado', tipo: 'lista', vacio: false, op: ['Programado', 'Ejecutado', 'Reprogramado'], w: 4 }, { k: 'ejecutado', t: 'Fecha de ejecución', tipo: 'fecha', w: 4 }] },
    costos: { uno: 'costo', porMes: true, campos: [{ k: 'desc', t: 'Concepto', req: true, w: 12 }, { k: 'categoria', t: 'Categoría', tipo: 'lista', op: ['Materiales', 'Mano de obra', 'Servicios', 'Transporte', 'Otros'], w: 6 }, { k: 'monto', t: 'Monto (S/)', tipo: 'num', w: 6 }] },
  };
  function abrirFicha(col, doc) {
    const F = FICHAS[col], d = $('#ficha'), obj = doc ? copia(doc) : { ...(F.nuevo?.() || {}), ...(F.porMes ? { mes: S.mes } : {}) };
    const id = doc?.id || uid() + uid(), version = JSON.stringify(doc || null); let ocupado = false;
    const aviso = el('p', { class: 'aviso mal', hidden: true });
    const hacer = async (f, ok) => {
      if (ocupado) return; ocupado = true;
      try { await f(); d.close(); avisar(ok); } catch (e) { aviso.textContent = explicar(e); aviso.hidden = false; } finally { ocupado = false; }
    };
    let avisado = false;
    d.replaceChildren(el('form', {
      onsubmit: e => {
        e.preventDefault();
        const req = F.campos.find(c => c.req);
        if (req && !String(obj[req.k] || '').trim()) { aviso.textContent = `Completa el campo «${req.t}».`; aviso.hidden = false; return; }
        if (col === 'pendientes') {
          // Si se reabre, se quita la fecha de cierre anterior
          obj.cerrado = obj.estado === 'Cerrado' ? obj.cerrado || hoy : '';
          if (obj.cerrado && obj.creado && obj.cerrado < obj.creado) { aviso.textContent = 'La fecha de cierre no puede ser anterior a la de registro.'; aviso.hidden = false; return; }
        }
        const actual = docsDe(col).find(x => x.id === id);
        if (!avisado && doc && JSON.stringify(actual || null) !== version) { avisado = true; aviso.textContent = 'Otra persona cambió este registro. Cierra para ver su versión, o guarda otra vez para usar la tuya.'; aviso.hidden = false; return; }
        if (col === 'frentes') {
          if (obj.inicio && obj.fin && obj.fin < obj.inicio) { aviso.textContent = 'La fecha de fin no puede ser anterior a la de inicio.'; aviso.hidden = false; return; }
          if (!obj.idTarea) obj.idTarea = RM.nuevoId(obj.lugar, S.datos.frentes);
        }
        const { id: _, ...datos } = obj; hacer(() => guardarDoc(col, id, datos), 'Cambios guardados.');
      },
    }, el('h2', {}, doc ? `Editar ${F.uno}` : `${F.nueva ? 'Nueva' : 'Nuevo'} ${F.uno}`), F.ayuda ? nota(F.ayuda) : null, campos(F.campos, obj, `ficha-${col}`), aviso,
    el('div', { class: 'titulo' }, el('div', { class: 'acciones' }, el('button', { class: 'pri', type: 'submit' }, 'Guardar'), boton('Cerrar', () => d.close())),
      doc && confirmar('Borrar', 'Confirmar borrado', () => hacer(() => conReintento(() => S.db.doc(`${ruta(col)}/${id}`).delete()), 'Registro borrado.')))));
    d.showModal();
  }
  // ---------- listas que se pueden ampliar ----------
  const NOMBRE = { k: 'nombre', t: 'Nombre', req: true, w: 12 };
  const CATALOGOS = {
    tecnico: { titulo: 'Técnicos', uno: 'técnico', nuevo: 'Nuevo', ayuda: 'Se eligen en cada actividad o reporte. También se sugieren como responsables de los pendientes.', cab: ['Nombre', 'Cargo'], base: () => [], celdas: x => [x.nombre, x.cargo || '—'], campos: [{ ...NOMBRE, t: 'Nombre y apellido' }, { k: 'cargo', t: 'Cargo (opcional)', w: 12 }] },
    actividad: { titulo: 'Actividades', uno: 'actividad', nuevo: 'Nueva', ayuda: 'Son las opciones de «Actividad del Registro Maestro». Si agregas una nueva, avísale al residente para que la use en su Registro Maestro.', cab: ['Nombre'], base: () => [...RM.DEL_EXCEL.map(n => [[n], 'Registro Maestro']), ...RM.AGREGADAS.map(n => [[n], 'Propuesta por la app'])], celdas: x => [x.nombre], campos: [NOMBRE] },
    campamento: { titulo: 'Campamentos', uno: 'campamento', nuevo: 'Nuevo', ayuda: 'Se usan en todos los campos de lugar. El ID de ubicación lo pone el residente.', cab: ['Nombre', 'Nombre en el Registro Maestro'], base: () => L.SITIOS.slice(0, L.N_SITIOS).map(s => [s.slice(0, 2), 'Registro Maestro']), celdas: x => [x.nombre, x.sitio || `Camp. ${x.nombre}`],
      campos: [{ ...NOMBRE, t: 'Nombre corto, sin «Camp.»' }, { k: 'sitio', t: 'Nombre en el Registro Maestro (opcional)', w: 12 }] },
    reporte: { titulo: 'Tipos de reporte', uno: 'tipo de reporte', nuevo: 'Nuevo', ayuda: 'Sirven para saber qué fallas se repiten más.', cab: ['Nombre'], base: () => L.TIPOS_BASE.map(n => [[n], 'Incluido en la app']), celdas: x => [x.nombre], campos: [NOMBRE] },
  };
  function nombreLimpio(tipo, t) {
    const n = String(t || '').replace(/\s+/g, ' ').trim();
    return tipo === 'actividad' ? n.toUpperCase() : tipo === 'campamento' ? n.replace(/^(campamento\s+|camp\.\s*|camp\s+)/i, '') : n;
  }
  function usos(x) {
    const acts = S.datos.reportes.flatMap(r => r.actividades);
    if (x.tipo === 'tecnico') return acts.filter(a => (a.tecnicos || []).includes(x.id)).length;
    if (x.tipo === 'reporte') return acts.filter(a => a.tipoReporte === x.nombre).length;
    const k = x.tipo === 'campamento' ? 'lugar' : 'actividad';
    return [...acts, ...S.datos.frentes, ...S.datos.pendientes, ...S.datos.equipos, ...S.datos.preventivos].filter(o => o[k] === x.nombre).length;
  }
  function abrirLista(tipo, doc, alGuardar) {
    const C = CATALOGOS[tipo], d = $('#ficha-lista'), id = doc?.id || uid() + uid(), version = JSON.stringify(doc || null);
    const obj = doc ? { activo: true, ...copia(doc) } : { tipo, nombre: '', activo: true }, aviso = el('p', { class: 'aviso mal', hidden: true });
    const decir = t => { aviso.textContent = t; aviso.hidden = false; };
    let ocupado = false, avisado = false;
    const guardar = async otro => {
      const nombre = nombreLimpio(tipo, obj.nombre), clave = L.limpiar(nombre), actual = S.datos.listas.find(x => x.id === id);
      if (!clave) { decir('Escribe un nombre.'); return; }
      const fijos = [...C.base().map(b => b[0][0]), ...(tipo === 'campamento' ? ['Varios', 'Otro'] : [])];
      const igual = deLista(tipo).find(x => x.id !== id && [x.nombre, ...(x.antes || [])].some(n => L.limpiar(n) === clave));
      if (fijos.some(n => L.limpiar(n) === clave) || igual) { decir(igual?.activo === false ? 'Ese nombre ya existe, pero está oculto. Actívalo en la pestaña Listas.' : igual && L.limpiar(igual.nombre) !== clave ? `Ese era el nombre anterior de «${igual.nombre}». Usa otro.` : `Ese nombre ya está en la lista.${tipo === 'tecnico' ? ' Si es otra persona, agrega su segundo apellido.' : ''}`); return; }
      if (!avisado && doc && JSON.stringify(actual || null) !== version) { avisado = true; decir('Otra persona cambió este nombre. Cierra para ver su versión, o guarda otra vez para usar la tuya.'); return; }
      if (ocupado) return; ocupado = true;
      const { id: _, ...datos } = obj; datos.nombre = nombre;
      for (const c of C.campos) if (c.k !== 'nombre') datos[c.k] = String(obj[c.k] || '').replace(/\s+/g, ' ').trim();
      if (doc) datos.antes = [...new Set([...(actual?.antes || doc.antes || []), actual?.nombre || doc.nombre])].filter(n => n !== nombre);
      if (tipo === 'campamento' && !datos.codigo) datos.codigo = L.codigoSitio(nombre, L.SITIOS.map(s => s[3]));
      try {
        await guardarDoc('listas', id, datos);
        // Se ve de inmediato, sin esperar la actualización
        const x = { ...datos, id }; S.crudos.listas = [...S.crudos.listas.filter(y => y.id !== id), x]; aplicarListas();
        d.close(); avisar(`«${nombre}» se guardó en ${C.titulo}.`); alGuardar?.(x); if (!alGuardar) pintar();
        if (otro) abrirLista(tipo);
      } catch (e) { decir(explicar(e)); } finally { ocupado = false; }
    };
    const n = doc ? usos(doc) : 0;
    d.replaceChildren(el('form', { onsubmit: e => { e.preventDefault(); guardar(false); } }, el('h2', {}, doc ? `Editar ${C.uno}` : `${C.nuevo} ${C.uno}`),
      campos(doc ? [...C.campos, { k: 'activo', t: 'Mostrar al llenar', tipo: 'marca', w: 12 }] : C.campos, obj, 'lista-' + tipo),
      doc ? nota(n ? `Se usa en ${n} ${n === 1 ? 'registro' : 'registros'}, por eso no se puede borrar. Si cambias el nombre, también cambia allí. Para dejar de usarlo, quita la marca «Mostrar al llenar».` : 'Todavía no se usa, así que puedes borrarlo.') : null, aviso,
      el('div', { class: 'titulo' }, el('div', { class: 'acciones' }, el('button', { class: 'pri', type: 'submit' }, 'Guardar'), !doc && !alGuardar && boton('Guardar y agregar otro', () => guardar(true)), boton('Cerrar', () => d.close())),
        doc && !n && confirmar('Borrar', 'Confirmar borrado', async () => {
          if (ocupado) return;
          if (usos(doc)) { decir('Ahora se usa en un registro y ya no se puede borrar.'); return; }
          ocupado = true;
          try { await conReintento(() => S.db.doc('listas/' + id).delete()); d.close(); avisar('Nombre borrado.'); } catch (e) { decir(explicar(e)); } finally { ocupado = false; }
        }))));
    if (!d.open) d.showModal();
    d.querySelector('input')?.focus();
  }
  function vistaListas() {
    return [bloque('Listas', nota('Agrega un nombre una sola vez y luego elígelo al llenar. También puedes crearlo desde el mismo campo con «+ Agregar a la lista…».')),
      ...Object.entries(CATALOGOS).map(([tipo, C]) => {
        const mios = deLista(tipo), editar = puede(), filas = [
          ...mios.map(x => [...C.celdas(x), 'Agregado por tu equipo', x.activo === false ? 'Oculto' : 'Activo', ...(editar ? [boton('Editar', () => abrirLista(tipo, x), 'chico', { 'aria-label': `Editar ${x.nombre}` })] : [])]),
          ...C.base().map(([celdas, origen]) => [...celdas, origen, 'Activo', ...(editar ? [''] : [])])];
        return bloque(el('div', { class: 'titulo' }, el('h2', {}, C.titulo), editar && boton(`Agregar ${C.uno}`, () => abrirLista(tipo), 'pri')), nota(C.ayuda),
          filas.length ? tabla([...C.cab, 'Origen', 'Estado', ...(editar ? [''] : [])], filas) : nota(`Todavía no hay ${C.titulo.toLowerCase()}.`));
      })];
  }

  // ---------- reportes atendidos ----------
  // Cada reporte es una actividad del registro diario, así no se escribe ni se cuenta dos veces.
  const claveDe = (a, i) => a.id || 'n' + i;
  let cola = Promise.resolve();
  const enCola = f => { const r = cola.then(f); cola = r.catch(() => {}); return r; };
  // cambiar(actividades) devuelve la lista nueva. Si el día no existe, se crea solo para reportes.
  const guardarActividades = (fecha, cambiar) => enCola(async () => {
    const r = reporte(fecha), { id, ...limpio } = r ? copia(r) : reporteVacio(fecha, { origen: 'Reportes', parcial: true });
    limpio.actividades = cambiar(limpio.actividades);
    const vacio = limpio.parcial && !limpio.actividades.length;
    limpio.actualizado = new Date().toISOString() + '-' + uid();
    if (vacio) await conReintento(() => S.db.doc('reportes/' + fecha).delete()); else await guardarDoc('reportes', fecha, limpio);
    S.crudos.reportes = [...S.crudos.reportes.filter(x => x.fecha !== fecha), ...(vacio ? [] : [{ ...limpio, id: fecha, fecha }])]; aplicarListas();
  });
  const cambiarUna = (fecha, clave, f) => guardarActividades(fecha, xs => {
    const i = xs.findIndex((a, j) => claveDe(a, j) === clave);
    if (i < 0) throw new Error('Este reporte ya no está en ese día. Cierra esta ventana y revisa el Diario.');
    const n = f(xs[i]); return n ? xs.map((a, j) => (j === i ? n : a)) : xs.filter((_, j) => j !== i);
  });
  const CAMPOS_REPORTE = [
    { k: 'tipoReporte', t: 'Tipo de reporte', tipo: 'lista', op: L.TIPOS_REPORTE, cat: 'reporte', w: 6 }, { k: 'lugar', t: 'Lugar', tipo: 'lista', op: L.LUGARES, cat: 'campamento', w: 6 },
    { k: 'ambiente', t: 'Ambiente o equipo', w: 6, sug: () => S.datos.equipos.map(e => [e.codigo, e.nombre].filter(Boolean).join(' – ')) }, { k: 'solicitante', t: 'Quién lo reportó', w: 6 },
    { k: 'hSolicitud', t: 'Hora de solicitud', tipo: 'hora', w: 4 }, { k: 'hInicio', t: 'Hora de inicio', tipo: 'hora', w: 4 }, { k: 'hTermino', t: 'Hora de término', tipo: 'hora', w: 4 },
    { k: 'tecnicos', t: 'Técnicos', tipo: 'tecnicos', w: 12 }, { k: 'avance', t: 'Avance (%)', tipo: 'num', max: 100, w: 6 }, { k: 'noProg', t: 'Fuera de la programación', tipo: 'marca', w: 6 },
    { k: 'causa', t: 'Causa', tipo: 'lista', op: L.CAUSAS, w: 12 }, { k: 'areaCausa', t: 'Área o usuario relacionado, si corresponde', w: 12, sug: () => [...new Set(S.datos.reportes.flatMap(r => r.actividades).map(a => a.areaCausa).filter(Boolean))] },
    { k: 'sustento', t: 'Cómo se comprobó la causa', tipo: 'area', w: 12 }, { k: 'accion', t: 'Medida para que no se repita', tipo: 'area', w: 12 },
  ];
  function abrirAtencion(x) {
    const d = $('#ficha'), aviso = el('p', { class: 'aviso mal', hidden: true }), decir = t => { aviso.textContent = t; aviso.hidden = false; };
    const clave = x && claveDe(x, x.indice), actual = () => reporte(x.fecha)?.actividades.find((a, j) => claveDe(a, j) === clave), original = x && actual(), version = JSON.stringify(original);
    if (x && !original) { avisar('Este reporte ya no está en ese día.', 'ojo'); return; }
    const obj = x ? { ...copia(original), tipoReporte: L.tipoReporte(original), tecnicos: [...(original.tecnicos || [])] } : { fecha: S.mes === hoy.slice(0, 7) ? hoy : '', desc: '', noProg: true, avance: null, tecnicos: [] };
    let ocupado = false, avisado = false;
    const hacer = async (f, ok) => { if (ocupado) return; ocupado = true; try { await f(); d.close(); avisar(ok); pintar(); } catch (e) { decir(explicar(e)); } finally { ocupado = false; } };
    const datos = () => Object.fromEntries(CAMPOS_REPORTE.map(c => [c.k, typeof obj[c.k] === 'string' ? obj[c.k].trim() : obj[c.k] ?? (c.tipo === 'num' ? null : c.tipo === 'marca' ? false : '')]));
    const arriba = [...(x ? [] : [{ k: 'fecha', t: 'Fecha de atención', tipo: 'fecha', req: true, w: 6 }]), ...(!x || original.manual ? [{ k: 'desc', t: 'Qué se reportó y qué se hizo', tipo: 'area', req: true, w: 12 }] : [])];
    d.replaceChildren(el('form', { onsubmit: e => {
      e.preventDefault();
      const desc = String(obj.desc || '').trim(), horas = [obj.hSolicitud, obj.hInicio, obj.hTermino].filter(Boolean);
      if (!desc) { decir('Escribe qué se reportó.'); return; }
      if (horas.some((h, i) => i && h < horas[i - 1])) { decir('Revisa las horas: primero va la solicitud, luego el inicio y después el término.'); return; }
      if (!x) {
        if (!L.esFecha(obj.fecha) || obj.fecha > hoy) { decir('Elige una fecha válida que no sea futura.'); return; }
        const nueva = actividad({ ...datos(), desc, tipo: 'REPORTE', clase: 'Correctivo', lugar: obj.lugar || L.detectarLugar(desc), tipoReporte: obj.tipoReporte || L.tipoReporte({ desc }), esReporte: 'Sí', manual: true });
        nueva.trabajadores = RM.trabajadoresDe(nueva, 0);
        hacer(async () => { await guardarActividades(obj.fecha, xs => [...xs, nueva]); if (!S.conclu) S.mes = obj.fecha.slice(0, 7); }, 'Reporte guardado.'); return;
      }
      if (!avisado && JSON.stringify(actual()) !== version) { avisado = true; decir('Otra persona cambió este reporte. Cierra para ver su versión, o guarda otra vez para usar la tuya.'); return; }
      hacer(() => cambiarUna(x.fecha, clave, a => {
        const n = { ...a, ...datos(), desc: a.manual ? desc : a.desc, esReporte: 'Sí' };
        n.trabajadores = RM.trabajadoresDe(n, (a.tecnicos || []).length);
        // El estado sigue al avance si nadie eligió otro
        if (a.estado !== undefined && a.estado === RM.campos({ avance: a.avance }, null).estado) n.estado = RM.campos({ avance: n.avance }, null).estado;
        return n;
      }), 'Reporte guardado.');
    } }, el('h2', {}, x ? `Reporte del ${corta(x.fecha)}` : 'Nuevo reporte'), x && !original.manual ? el('p', {}, original.desc) : null,
    x ? null : nota('Se agrega como actividad del día. Si ya está en el PPT o en el Diario, no lo repitas. Si el PPT de ese día aún no está, podrás unirlos al subirlo.'),
    arriba.length ? campos(arriba, obj, 'atencion') : null, campos(CAMPOS_REPORTE, obj, 'atencion'),
    nota('La causa solo cuenta para la conclusión si escribes cómo se comprobó: prueba, medición, inspección, foto o lo que explicó el usuario. Si no se sabe, elige «Por determinar».'), aviso,
    el('div', { class: 'titulo' }, el('div', { class: 'acciones' }, el('button', { class: 'pri', type: 'submit' }, 'Guardar'), boton('Cerrar', () => d.close())),
      x && (original.manual ? confirmar('Borrar', 'Confirmar: borrar reporte', () => hacer(() => cambiarUna(x.fecha, clave, () => null), 'Reporte borrado.'))
        : boton('No es un reporte', () => hacer(() => cambiarUna(x.fecha, clave, a => ({ ...a, esReporte: 'No' })), 'Se quitó de Reportes. La actividad sigue en el Diario.'), 'chico')))));
    d.showModal();
  }
  // Conclusión guardada o propuesta, y si los datos cambiaron después de guardarla
  function conclusionReportes(k) {
    const d = docMes(), propuesta = L.conclusionReportes(k.rep), guardada = d.conclusionReportes;
    return { propuesta, texto: guardada ?? propuesta, vieja: guardada != null && d.conclusionReportesBase !== propuesta };
  }
  function causaVisible(a) {
    if (L.causaConfirmada(a)) return el('span', {}, a.causa, a.areaCausa ? `\n${a.areaCausa}` : '');
    return a.causa && a.causa !== L.POR_DETERMINAR ? el('span', {}, a.causa + '\n', el('span', { class: 'chip ojo' }, 'Falta sustento')) : el('span', { class: 'chip' }, L.POR_DETERMINAR);
  }
  function vistaAtenciones() {
    const { k } = calcular(), r = k.rep, c = conclusionReportes(k), editar = puede();
    const salida = [bloque(el('div', { class: 'titulo' }, el('h2', {}, 'Reportes del mes'), editar && boton('Agregar reporte', () => abrirAtencion(), 'pri')),
      nota('Los reportes del Diario y de los PPTX aparecen aquí solos. Usa «Agregar reporte» solo si todavía no está registrado.'),
      el('div', { class: 'datos' }, dato(String(r.total), r.total === 1 ? 'reporte' : 'reportes'), dato(String(r.noProg), 'fuera de la programación'), dato(`${r.cerrados} de ${r.total}`, 'al 100 %'), dato(`${r.confirmados} de ${r.total}`, 'con causa y sustento')))];
    if (r.dudas.length) salida.push(bloque('¿También son reportes?', nota('Son correctivos no programados que no dicen «reporte». No se cuentan hasta que los confirmes.'),
      tabla(['Fecha', 'Trabajo', 'Lugar', ...(editar ? [''] : [])], r.dudas.map(a => {
        const marcar = v => async e => {
          const bs = [...e.currentTarget.parentNode.querySelectorAll('button')]; bs.forEach(b => { b.disabled = true; });
          try { await cambiarUna(a.fecha, claveDe(a, a.indice), y => ({ ...y, esReporte: v })); pintar(); } catch (x) { bs.forEach(b => { b.disabled = false; }); avisar(explicar(x), 'mal'); }
        };
        return [corta(a.fecha), a.desc, a.lugar || '—', ...(editar ? [el('div', { class: 'acciones' }, boton('Sí, es reporte', marcar('Sí'), 'chico'), boton('No', marcar('No'), 'chico'))] : [])];
      }))));
    if (!r.total) return [...salida, nota('Todavía no hay reportes este mes.')];
    salida.push(el('div', { class: 'dos' }, [grafico('Reportes por tipo', (w, p) => G.barrasH(w, p, r.porTipo, 'Reportes por tipo'), ['Tipo', 'Reportes'], r.porTipo.map(x => [x.n, x.v])),
      grafico('Reportes por causa', (w, p) => G.barrasH(w, p, r.grafCausa, 'Reportes por causa'), ['Causa', 'Reportes'], r.grafCausa.map(x => [x.n, x.v])),
      grafico('Reportes por lugar', (w, p) => G.barrasH(w, p, r.porLugar, 'Reportes por lugar'), ['Lugar', 'Reportes'], r.porLugar.map(x => [x.n, x.v])),
      r.repetidos.length ? bloque(el('h3', {}, 'Se repiten en el mismo lugar'), tabla(['Tipo y lugar', 'Reportes'], r.repetidos.map(x => [x.n, x.v]))) : null]));
    salida.push(bloque('Detalle de los reportes', tabla(['Fecha', 'Reporte', 'Lugar', 'Tipo', 'Causa', 'Avance', ...(editar ? [''] : [])], r.xs.map(a => [corta(a.fecha), el('span', {}, a.desc, nombres(a) ? el('span', { class: 'nota' }, `\n${nombres(a)}`) : null), [a.lugar, a.ambiente].filter(Boolean).join(', ') || '—', L.tipoReporte(a) || 'Sin indicar', causaVisible(a), INF.avance(a.avance), ...(editar ? [boton('Completar', () => abrirAtencion(a), 'chico', { 'aria-label': `Completar el reporte del ${corta(a.fecha)}: ${a.desc}` })] : [])]))));

    const t = { texto: S.conclu?.mes === S.mes ? S.conclu.texto : c.texto }, acciones = el('div', { class: 'acciones' });
    const guardar = async texto => {
      try {
        const { id, conclusionReportes: _, conclusionReportesBase: __, ...m } = docMes();
        // Si es igual a la propuesta, no se guarda para que siga los cambios de los datos
        await guardarDoc('meses', S.mes, texto === c.propuesta ? m : { ...m, conclusionReportes: texto, conclusionReportesBase: c.propuesta });
        S.conclu = null; avisar('Conclusión guardada.'); pintar(true);
      } catch (e) { avisar(explicar(e), 'mal'); }
    };
    const botones = () => acciones.replaceChildren(boton('Guardar conclusión', () => guardar(t.texto), 'pri', { disabled: !S.conclu && !c.vieja }),
      S.conclu ? boton('Descartar cambios', () => { S.conclu = null; pintar(true); }) : '',
      t.texto !== c.propuesta ? boton('Usar el texto propuesto', () => { S.conclu = { mes: S.mes, texto: c.propuesta }; pintar(true); }) : '');
    if (editar) botones();
    const caja = campo({ k: 'texto', t: 'Una idea por línea', tipo: 'area', filas: 8, w: 12 }, t, 'conclu', () => { S.conclu = { mes: S.mes, texto: t.texto }; botones(); });
    if (!editar) caja.querySelector('textarea').disabled = true;
    salida.push(bloque('Conclusión del mes', nota('Se propone según las causas con sustento. Solo señala una causa principal cuando los reportes que faltan ya no pueden cambiarla. Puedes editar el texto; aparecerá en el informe.'),
      c.vieja && !S.conclu ? el('p', { class: 'aviso' }, 'Los reportes cambiaron desde que guardaste esta conclusión. Revísala y vuelve a guardarla, o usa el texto propuesto.') : null, caja, acciones));
    return salida;
  }

  function registros(col, titulo, explicacion, xs, cab, fila, extra) {
    return bloque(el('div', { class: 'titulo' }, el('h2', {}, titulo), puede() && el('div', { class: 'acciones' }, extra, boton(`Agregar ${FICHAS[col].uno}`, () => abrirFicha(col), 'pri'))),
      xs.length ? tabla([...cab, puede() ? '' : null].filter(x => x != null), xs.map(x => [...fila(x), ...(puede() ? [boton('Editar', () => abrirFicha(col, x), 'chico')] : [])])) : nota(explicacion));
  }

  // ---------- vistas ----------
  const calcular = () => {
    // El avance de cada tarea se calcula antes de los KPI; las fichas siguen usando el dato original
    const reg = RM.registro(S.datos, S.mes), k = L.kpis({ ...S.datos, frentes: reg.control }, S.mes, hoy);
    k.reg = reg;
    k.prog.forEach(p => { p.motivo = reporte(p.desde)?.programadas?.[p.indice]?.motivo || ''; if (p.estado === 'No atendida') reg.contarMotivo(p.motivo); });
    const orden = (a, b) => b.v - a.v || a.n.localeCompare(b.n), cuenta = new Map();
    reg.filas.forEach(f => { const n = f.v.Actividad || 'Sin clasificar'; cuenta.set(n, (cuenta.get(n) || 0) + 1); });
    const frase = t => { const m = t[0] + t.slice(1).toLowerCase(); return m.replace(/\btic\b/, 'TIC'); };
    k.porActividad = [...cuenta].map(([n, v]) => ({ n: frase(n), v })).sort(orden);
    k.motivos = [...reg.motivos].map(([n, v]) => ({ n: frase(n), v })).sort(orden);
    const tec = new Map();
    k.acts.forEach(a => (a.tecnicos || []).forEach(t => { const x = tec.get(t) || { v: 0, dias: new Set() }; x.v++; x.dias.add(a.fecha); tec.set(t, x); }));
    k.tecnicos = [...tec].map(([t, x]) => ({ n: nombreTecnico(t), v: x.v, dias: x.dias.size })).sort(orden);
    k.nombres = nombres;
    return { k, info: L.estadoInformacion(k, S.datos.equipos) }; };
  // Solo se grafica un frente si cada día tiene un único avance; varios tableros en un día no forman una línea
  function evoluciones(k) {
    const m = new Map();
    k.reg.filas.forEach(({ a, r, t }) => { const n = t?.nombre || (a.tarea === undefined ? a.frente : ''); if (!n || num(a.avance) == null) return; const x = m.get(n) || new Map(); x.set(r.fecha, (x.get(r.fecha) || new Set()).add(num(a.avance))); m.set(n, x); });
    return [...m].filter(([, d]) => d.size >= 3 && [...d.values()].every(v => v.size === 1)).map(([nombre, d]) => ({ nombre, puntos: [...d].map(([f, v]) => ({ f, v: [...v][0] })).sort((a, b) => a.f.localeCompare(b.f)) })).sort((a, b) => b.puntos.length - a.puntos.length);
  }
  function riel() {
    return el('div', { class: 'riel' }, L.fechasDelMes(S.mes).map(f => {
      const r = reporte(f), on = !!r && !r.parcial, futuro = f > hoy;
      return el('button', { type: 'button', class: 'brk' + (on ? ' on' : ''), disabled: futuro && !r, 'aria-pressed': S.borrador?.fecha === f ? 'true' : 'false', 'aria-label': `${corta(f)}: ${on ? 'con reporte' : futuro ? 'todavía no llega' : 'falta el reporte'}`, onclick: () => abrirDia(f) }, el('i', { 'aria-hidden': 'true' }), f.slice(8));
    }));
  }
  function grafico(titulo, f, cab, filas, control) {
    return bloque(el('div', { class: 'titulo' }, el('h3', {}, titulo), control), G.montar(el('div', { class: 'graf' }), f), el('details', {}, el('summary', {}, 'Ver datos'), tabla(cab, filas)));
  }

  function vistaPanel() {
    const { k, info } = calcular(), m = meta(), evs = evoluciones(k);
    const salida = [bloque(el('div', { class: 'titulo' }, el('h2', {}, 'Días con reporte diario'), el('span', { class: 'nota' }, `${k.dias} de ${k.diasExigibles} días con reporte`)), riel(), nota('Interruptor arriba: día con reporte. Abajo: falta. Haz clic en un día para abrirlo.'))];
    if (!k.acts.length) salida.push(bloque('Todavía no hay actividades este mes', nota('Sube tus PPTX o registra un día. Los KPI y gráficos aparecerán aquí.'), el('div', {}, boton('Ir al diario', () => irA('diario'), 'pri'))));
    else {
      salida.push(bloque('Resultado del mes', el('div', { class: 'kpis' },
        el('div', { class: 'hero' }, el('span', {}, 'Cumplimiento de la programación'), el('b', {}, INF.pct(k.cumplimiento)),
          el('div', { class: 'medidor', role: 'img', 'aria-label': `Cumplimiento ${INF.pct(k.cumplimiento)}; meta ${INF.pct(m)}` }, el('span', { style: `width:${(k.cumplimiento || 0) * 100}%` }), el('em', { style: `left:calc(${Math.min(1, m) * 100}% - 2px)` })),
          el('span', { class: 'nota' }, `${k.atendidas} de ${k.verificables} programadas atendidas. Meta: ${INF.pct(m)}.${k.sinDato ? ` ${k.sinDato} sin reporte para comparar.` : ''}`)),
        el('div', { class: 'datos' }, dato(String(k.acts.length), 'registros de actividades'), dato(INF.pct(k.tasaNoProg), `no programadas (${k.noProg.length})`), dato(`${k.frentesCerrados} de ${k.frentes.length}`, 'tareas culminadas'), dato(String(k.pendientes.length), `pendientes abiertos${k.vencidos.length ? `, ${k.vencidos.length} vencidos` : ''}`))),
      k.noAtendidas ? el('details', {}, el('summary', {}, `Ver programadas no atendidas en su fecha (${k.noAtendidas})`), tabla(['Fecha', 'Actividad', 'Motivo', ''], k.prog.filter(p => p.estado === 'No atendida').map(p => [corta(p.fecha), p.desc, p.motivo || 'Sin registro', boton(`Revisar en el ${corta(p.desde)}`, () => abrirDia(p.desde), 'chico')]))) : null));
      const g = [grafico('Cumplimiento por semana', (w, c) => G.semanas(w, c, k.semanas, m), ['Días', 'Atendidas', 'Verificables', 'Cumplimiento'], k.semanas.map(s => [s.n, s.a, s.t, INF.pct(s.v)])),
        grafico('Actividades por día', (w, c) => G.porDia(w, c, k.porDia), ['Fecha', 'Ejecutadas', 'No programadas'], k.porDia.map(d => [corta(d.f), d.prog, d.noProg]))];
      if (k.frentes.length) g.push(grafico('Avance de las tareas', (w, c) => G.frentes(w, c, k.frentes), ['Tarea', 'Ejecutado', 'Total', 'Unidad'], k.frentes.map(f => [f.nombre, f.ejecutado ?? '—', f.total ?? '—', f.unidad || '—'])));
      if (k.rep.total) g.push(grafico('Reportes por tipo', (w, c) => G.barrasH(w, c, k.rep.porTipo, 'Reportes por tipo'), ['Tipo', 'Reportes'], k.rep.porTipo.map(x => [x.n, x.v]), boton('Ver reportes', () => irA('atenciones'), 'chico')));
      if (k.motivos.length) g.push(grafico('Motivos de demora', (w, c) => G.barrasH(w, c, k.motivos, 'Motivos de demora'), ['Motivo', 'Veces'], k.motivos.map(x => [x.n, x.v])));
      if (evs.length) {
        const e = evs.find(x => x.nombre === S.frente) || evs[0];
        g.push(grafico('Avance diario reportado', (w, c) => G.evolucion(w, c, e.puntos, e.nombre), ['Fecha', 'Avance'], e.puntos.map(p => [corta(p.f), `${p.v} %`]),
          el('label', { class: 'campo', for: 'sel-frente' }, 'Tarea', el('select', { id: 'sel-frente', value: e.nombre, onchange: x => { S.frente = x.target.value; pintar(true); $('#sel-frente')?.focus(); } }, evs.map(x => el('option', { value: x.nombre }, x.nombre))))));
      }
      g.push(grafico('Registros por actividad del Registro Maestro', (w, c) => G.barrasH(w, c, k.porActividad, 'Registros por actividad'), ['Actividad', 'Registros'], k.porActividad.map(x => [x.n, x.v])));
      g.push(grafico('Registros por tipo de trabajo', (w, c) => G.barrasH(w, c, k.porClase, 'Registros por tipo de trabajo'), ['Tipo', 'Registros'], k.porClase.map(x => [x.n, x.v])),
        grafico('Registros por lugar', (w, c) => G.barrasH(w, c, k.porLugar, 'Registros por lugar'), ['Lugar', 'Registros'], k.porLugar.map(x => [x.n, x.v])));
      salida.push(el('div', { class: 'dos' }, g), bloque('Todos los indicadores', tabla(['Indicador', 'Resultado', 'Detalle'], INF.tablaKpi(k, m).map(f => [f[0], f[1] === 'Sin datos' ? chip('Sin datos') : f[1], f[2]]))));
    }
    if (k.reg.filas.length) {
      const ps = RM.puntos(k.reg), fila = x => [x.nombre, x.total ? chip(x.estado) : 'No aplica', x.total ? `${x.n} de ${x.total}` : '—', x.origen], cab = ['Dato', 'Situación', 'Filas con dato', 'De dónde sale'];
      salida.push(bloque('Datos que le entregas al residente', nota('Son tus 13 datos. Con ellos, el residente llena su Registro Maestro. Cada actividad es una fila.'), tabla(cab, ps.filter(x => !x.acordar).map(fila)),
        plegado('Por acordar con el residente (4)', nota('Son opcionales y no cuentan como faltantes tuyos.'), tabla(cab, ps.filter(x => x.acordar).map(fila))),
        nota('Le tocan al residente: ID de ubicación, ID de tarea, horas programadas, horas disponibles, avance acumulado, saldo, porcentaje y la hoja Control_Tareas.')));
    }
    salida.push(bloque('Estado de la información', nota('El estado cambia según lo que registres en el mes.'), tabla(['Información', 'Situación actual', 'Registrado', 'Acción de mejora'], info.filter(x => !x.ajeno).map(x => [x.nombre, chip(x.estado), x.total ? `${x.n} de ${x.total} ${x.que}` : 'Sin registros', x.estado === 'Registrado' ? 'Mantener el registro.' : x.accion])),
      nota('No dependen solo de ti y no cuentan como faltantes: los objetivos del mes y las HH indirectas se acuerdan con el residente; los costos son de administración.')));
    return salida;
  }

  function estadoDia(r) {
    if (r.parcial) return el('span', { class: 'chip ojo' }, 'Falta el reporte diario');
    if (!r.actividades.length) return 'Sin actividades';
    const { falta, alertas } = RM.faltantes(r, S.datos);
    return alertas.length ? el('span', { class: 'chip mal' }, 'Revisar') : falta.length ? el('span', { class: 'chip ojo' }, falta.length === 1 ? 'Falta 1 dato' : `Faltan ${falta.length} datos`) : chip('Registrado');
  }
  function vistaDiario() {
    if (S.borrador) return [bloque('Días del mes', riel()), ...editorDia()];
    const { k } = calcular(), nuevo = { f: S.mes === hoy.slice(0, 7) ? hoy : S.mes + '-01' };
    const soltar = el('div', {
      class: 'soltar', ondragover: e => { e.preventDefault(); soltar.classList.add('encima'); }, ondragleave: () => soltar.classList.remove('encima'),
      ondrop: e => { e.preventDefault(); soltar.classList.remove('encima'); cargar(e.dataTransfer.files); },
    }, el('label', { for: 'subir-pptx' }, el('b', {}, 'Arrastra tus reportes diarios aquí o elígelos')), el('input', { id: 'subir-pptx', type: 'file', multiple: true, accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation', onchange: e => { const f = [...e.target.files]; e.target.value = ''; cargar(f); } }),
    nota(`Puedes subir varios .pptx a la vez. Se usará el año ${S.mes.slice(0, 4)}; si son de otro año, cambia el mes arriba. Antes de guardar verás lo que se leyó.`));
    return [
      puede() && bloque('Subir PPTX', soltar, el('div', { id: 'importar', class: 'lista' })),
      bloque('Días del mes', riel(), puede() && el('div', { class: 'acciones' }, campo({ k: 'f', t: 'Registrar un día a mano', tipo: 'fecha', w: 12 }, nuevo, 'nuevo'), boton('Abrir día', () => abrirDia(nuevo.f)))),
      bloque('Reportes diarios guardados', k.reportes.length ? tabla(['Fecha', 'Origen', 'Ejecutadas', 'No prog.', 'Programadas', 'Fotos', 'Tus datos', ''], k.reportes.map(r => [corta(r.fecha), r.origen, r.actividades.filter(a => !a.noProg).length, r.actividades.filter(a => a.noProg).length, (r.programadas || []).length, (r.fotos || []).length, estadoDia(r), boton('Abrir', () => abrirDia(r.fecha), 'chico')])) : nota('Este mes todavía no tiene reportes.')),
    ].filter(Boolean);
  }

  function vistaSeguimiento() {
    const { k } = calcular(), antes = L.moverMes(S.mes, -1);
    const abiertos = RM.registro(S.datos, antes).control.filter(f => !(f.pct >= 1) && !k.frentes.some(x => (f.idTarea && x.idTarea === f.idTarea) || L.limpiar(x.nombre) === L.limpiar(f.nombre)));
    const traer = abiertos.length ? boton(`Traer ${abiertos.length} de ${nombreMes(antes)}`, async e => {
      e.target.disabled = true;
      try { for (const f of abiertos) {
          // Sigue con el mismo ID; el acumulado del mes anterior pasa a ser el avance inicial
          const { id, ...d } = S.datos.frentes.find(x => x.id === f.id);
          await guardarDoc('frentes', `${S.mes}-${d.idTarea || id}`.slice(0, 120), { ...d, mes: S.mes, ejecutado: f.ejecutado });
        } avisar('Tareas copiadas.'); } catch (x) { avisar(explicar(x), 'mal'); e.target.disabled = false; }
    }) : null;
    const abiertosP = S.datos.pendientes.filter(p => p.estado !== 'Cerrado').length;
    return [
      registros('frentes', 'Control de tareas', 'Crea cada tarea con su cantidad total y unidad. Ejemplo: cablear 5 tableros, unidad «und».', tareasDe(S.mes), ['Tarea', 'Lugar', 'Total', 'Ejecutado', 'Falta', 'Avance', 'Estado'], o => {
        const f = k.frentes.find(x => x.id === o.id);
        return [f.nombre, f.lugar || '—', `${f.total ?? '—'} ${f.unidad || ''}`, f.ejecutado ?? '—', f.saldo ?? '—', el('span', {}, INF.pct(f.pct), f.excede ? [' ', el('span', { class: 'chip mal' }, 'Pasa el total')] : null), f.estado];
      }, traer),
      bloque(el('div', { class: 'titulo' }, el('h2', {}, 'Trabajos pendientes'), boton('Ver pendientes', () => irA('pendientes'))), nota(`Abiertos: ${abiertosP}. Ahora están en su propia pestaña.`)),
      registros('equipos', 'Inventario de equipos eléctricos', 'Agrega tableros y equipos con su código, lugar y estado.', [...S.datos.equipos].sort((a, b) => (a.codigo || '').localeCompare(b.codigo || '')), ['Código', 'Equipo', 'Lugar', 'Ambiente', 'Estado'], e => [e.codigo || '—', e.nombre, e.lugar || '—', e.ambiente || '—', e.estado]),
    ];
  }

  function vistaPlan() {
    const { k } = calcular(), d = { meta: meta() * 100 };
    return [
      bloque('Meta de cumplimiento', el('form', { class: 'acciones', onsubmit: async e => {
        e.preventDefault();
        if (num(d.meta) == null || d.meta <= 0 || d.meta > 100) { avisar('La meta debe ser mayor que 0 y no pasar de 100.', 'ojo'); return; }
        const { id, ...m } = docMes();
        try { await guardarDoc('meses', S.mes, { ...m, meta: num(d.meta) }); avisar('Meta guardada.'); } catch (x) { avisar(explicar(x), 'mal'); }
      } }, campo({ k: 'meta', t: `Programación diaria atendida, ${nombreMes(S.mes)} (%)`, tipo: 'num', max: 100, w: 12 }, d, 'plan'), puede() && el('button', { class: 'pri', type: 'submit' }, 'Guardar meta'))),
      registros('preventivos', 'Mantenimiento preventivo', 'Agrega los preventivos del mes y marca cuáles se ejecutaron.', [...k.preventivos].sort((a, b) => (a.fecha || '9').localeCompare(b.fecha || '9')), ['Trabajo', 'Equipo', 'Lugar', 'Programado', 'Estado'], p => [p.desc, p.equipo || '—', p.lugar || '—', corta(p.fecha) || '—', p.estado]),
      el('details', { class: 'bloque' }, el('summary', {}, 'Opcional: datos que no dependen solo de ti'), el('div', { class: 'lista' }, nota('Llénalos solo si te los piden y ya los acordaste o te dieron los datos. Si quedan vacíos, no salen en el informe ni cuentan como faltantes.'),
        registros('objetivos', 'Objetivos del mes', 'Se acuerdan con el residente.', k.objetivos, ['Objetivo', 'Meta', 'Logrado'], o => [o.desc, `${o.meta ?? '—'} ${o.unidad || ''}`, o.logrado ?? '—']),
        registros('costos', 'Costos', 'Los montos los da administración.', k.costos, ['Concepto', 'Categoría', 'Monto'], c => [c.desc, c.categoria || '—', num(c.monto) == null ? '—' : INF.soles(c.monto)]))),
    ];
  }

  // Si hay fotos elegidas en la pestaña Fotos, se usan esas mientras no se cambie la opción
  const modoFotos = () => S.fotosInforme || (docPanel(S.mes) ? 'panel' : 'una');
  function fotosElegidas(k) {
    if (modoFotos() === 'ninguna') return [];
    if (modoFotos() === 'panel') return panelGuardado(S.mes);
    return k.reportes.flatMap(r => {
      const xs = (r.fotos || []).filter(f => f.asset).map(f => ({ ...f, pie: `${corta(r.fecha)} – ${f.leyenda || (r.actividades || []).find(a => a.id === f.actividad)?.desc || 'Trabajo realizado'}` }));
      return modoFotos() === 'una' ? xs.slice(0, 1) : xs;
    });
  }
  function armarBloques() {
    const { k, info } = calcular();
    return INF.bloques({ k, info, empresa: S.textos, textos: S.textos, meta: meta(), fotos: fotosElegidas(k), conclusionRep: conclusionReportes(k).texto, evoluciones: evoluciones(k).slice(0, 4) });
  }
  function previa(B) {
    return el('div', { class: 'previa' }, B.map(b => {
      if (b.t === 'titulo') return el('div', { class: 'portada' }, el('span', {}, b.empresa), el('h2', {}, b.v), el('span', {}, b.sub));
      if (b.t === 'horizontal') return '';
      if (b.t === 'h1') return el('h2', {}, b.v);
      if (b.t === 'h2') return el('h3', {}, b.v);
      if (b.t === 'p') return el('p', { class: b.nota ? 'nota' : '' }, b.v);
      if (b.t === 'li') return el('ul', {}, el('li', {}, b.v));
      if (b.t === 'tabla') return tabla(b.cab, b.filas);
      if (b.t === 'graf') return el('div', {}, el('h3', {}, b.v), G.montar(el('div', { class: 'graf' }), b.f));
      if (b.t === 'fotos') return el('div', { class: 'fotos' }, b.v.map(f => el('figure', {}, el('img', { src: urlFoto(f), alt: f.pie, loading: 'lazy' }), el('figcaption', { class: 'nota' }, f.pie))));
      return el('div', { class: 'firmas' }, b.v.map(f => el('div', {}, el('b', {}, f[1] || '—'), el('br'), f[0])));
    }));
  }
  const CAMPOS_EMPRESA = [{ k: 'contratista', t: 'Contratista', w: 6 }, { k: 'ruc', t: 'RUC', w: 3 }, { k: 'area', t: 'Área', w: 3 }, { k: 'unidad', t: 'Unidad', w: 6 }, { k: 'dirigido', t: 'Dirigido a', w: 6 }, { k: 'responsable', t: 'Responsable', w: 6 }, { k: 'supervision', t: 'Supervisión', w: 6 }];
  function vistaInforme() {
    const { k, info } = calcular();
    if (!S.textos || !S.textosSucios) {
      const d = docMes(), e = empresa();
      S.textos = { _mes: S.mes, ...Object.fromEntries(CAMPOS_EMPRESA.map(c => [c.k, e[c.k] || ''])), conclusiones: d.conclusiones ?? INF.conclusiones(k, meta()), recomendaciones: d.recomendaciones ?? INF.recomendaciones(k, info) };
    }
    const t = S.textos, caja = el('div'), estado = el('span', { class: 'nota', role: 'status' }), accTextos = el('div', { class: 'acciones' });
    const refrescar = () => caja.replaceChildren(previa(armarBloques()));
    const botones = () => accTextos.replaceChildren(
      puede() ? boton('Guardar textos', async () => {
        try {
          const { id, ...m } = docMes();
          await guardarDoc('config', 'empresa', Object.fromEntries(CAMPOS_EMPRESA.map(c => [c.k, t[c.k] || ''])));
          await guardarDoc('meses', S.mes, { ...m, conclusiones: t.conclusiones, recomendaciones: t.recomendaciones });
          S.textosSucios = false; botones(); refrescar(); avisar('Textos guardados.');
        } catch (e) { avisar(explicar(e), 'mal'); }
      }, 'pri', { disabled: !S.textosSucios }) : '',
      S.textosSucios ? boton('Descartar cambios', () => { S.textosSucios = false; S.textos = null; pintar(true); }) : '',
      boton('Volver a proponer con los datos', () => { t.conclusiones = INF.conclusiones(k, meta()); t.recomendaciones = INF.recomendaciones(k, info); S.textosSucios = true; pintar(true); }));
    const cambio = () => { S.textosSucios = true; botones(); };
    const descargar = (nombre, preparar) => async ev => {
      const b = ev.currentTarget; if (!S.descargas) { avisar('Esta vista no permite descargar archivos.', 'ojo'); return; }
      b.disabled = true; estado.textContent = 'Preparando el archivo…';
      try { const data = await preparar(); estado.textContent = 'Acepta la descarga para guardar el archivo.'; await S.descargas.save({ filename: nombre, data }); estado.textContent = 'Archivo listo.'; }
      catch (e) { estado.textContent = ''; avisar(explicar(e), e?.code === 'declined' ? 'ojo' : 'mal'); } finally { b.disabled = false; }
    };
    const aWord = async () => {
      const r = await INF.aWord(armarBloques(), async f => {
        const x = await fetch(urlFoto(f)); if (!x.ok) throw new Error('foto');
        const original = await x.blob(), im = await createImageBitmap(original), o = { datos: await original.arrayBuffer(), w: im.width, h: im.height }; im.close?.(); return o;
      }, s => { estado.textContent = s; });
      if (r.fallidas) avisar(`No se incluyeron ${r.fallidas} fotos porque no se pudieron abrir.`, 'ojo');
      return r.blob;
    };
    const aCsv = () => {
      // Evita que Excel tome un texto como fórmula
      const c = v => { let s = v == null ? '' : String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
      const cab = ['Fecha', 'Actividad', 'Objetivo', 'Programación', 'Avance (%)', 'Tipo de trabajo', 'Lugar', 'Ambiente o equipo', 'Tarea', 'Solicitante', 'Solicitud', 'Inicio', 'Término', 'Técnicos', 'Es reporte', 'Tipo de reporte', 'Causa', 'Área o usuario relacionado', 'Cómo se comprobó', 'Medida'];
      const rep = a => { const s = L.situacionReporte(a); return [nombres(a), { si: 'Sí', duda: 'Por confirmar', no: 'No' }[s], ...(s === 'si' ? [L.tipoReporte(a), a.causa || L.POR_DETERMINAR, a.areaCausa, a.sustento, a.accion] : ['', '', '', '', ''])]; };
      return '﻿' + [cab, ...k.acts.map(a => [a.fecha, a.desc, a.tipo, a.noProg ? 'No programada' : 'Ejecutada', a.avance, a.clase, a.lugar, a.ambiente, RM.tareaDe(a, k.frentes)?.nombre || '', a.solicitante, a.hSolicitud, a.hInicio, a.hTermino, ...rep(a)])].map(f => f.map(c).join(';')).join('\r\n');
    };
    botones(); refrescar();
    return [
      bloque('Descargar', k.faltan.length ? el('p', { class: 'aviso' }, `Faltan reportes diarios de: ${k.faltan.map(corta).join(', ')}.`) : null,
        k.rep.dudas.length ? el('p', { class: 'aviso' }, `Trabajos por confirmar como reportes: ${k.rep.dudas.length}. Revísalos en la pestaña Reportes.`) : null,
        k.rep.sin ? el('p', { class: 'aviso' }, `Reportes sin causa o sustento: ${k.rep.sin} de ${k.rep.total}.`) : null,
        conclusionReportes(k).vieja ? el('p', { class: 'aviso' }, 'Los reportes cambiaron desde que guardaste su conclusión. Revísala en la pestaña Reportes.') : null,
        el('div', { class: 'acciones' }, el('label', { class: 'campo', for: 'inf-fotos' }, 'Fotos en el informe', el('select', { id: 'inf-fotos', value: modoFotos(), onchange: e => { S.fotosInforme = e.target.value; refrescar(); } }, [['panel', `Las elegidas en Fotos (${panelGuardado(S.mes).length})`], ['una', 'La primera de cada día'], ['todas', 'Todas las de los reportes diarios'], ['ninguna', 'Ninguna']].map(([v, x]) => el('option', { value: v }, x)))), boton('Elegir fotos', () => irA('fotos'))),
        S.descargas ? el('div', { class: 'acciones' }, boton('Descargar informe en Word', descargar(`Informe_Mensual_Mantto_Electrico_${S.mes}.docx`, aWord), 'pri', { disabled: typeof JSZip === 'undefined' }),
          boton('Datos para el residente (Excel)', descargar(`Datos_para_residente_Electrico_${S.mes}.xlsx`, () => RM.aExcel(k.reg)), '', { disabled: typeof JSZip === 'undefined' || !k.reg.filas.length }), boton('Actividades para Excel (CSV)', descargar(`Actividades_${S.mes}.csv`, aCsv))) : nota('Esta vista no permite descargar archivos.'), estado),
      bloque('Textos del informe', campos(CAMPOS_EMPRESA, t, 'inf', cambio), campos([{ k: 'conclusiones', t: 'Conclusiones, una por línea', tipo: 'area', filas: 5, w: 6 }, { k: 'recomendaciones', t: 'Recomendaciones, una por línea', tipo: 'area', filas: 5, w: 6 }], t, 'inf', cambio),
        nota('Las conclusiones y recomendaciones se proponen con los datos del mes. Revísalas antes de guardar.'), accTextos),
      bloque(el('div', { class: 'titulo' }, el('h2', {}, 'Vista previa'), boton('Actualizar', refrescar, 'chico')), caja),
    ];
  }

  // ---------- pendientes y ayuda memoria ----------
  // Cambia un solo registro desde su botón y lo muestra de inmediato
  const cambiarRegistro = (col, id, cambio, mensaje) => async e => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const x = (col === 'notas' ? S.notas : S.crudos[col]).find(y => y.id === id);
      if (!x) throw new Error('Este registro ya no existe.');
      const { id: _, ...datos } = { ...x, ...cambio };
      await guardarDoc(col, id, datos);
      const poner = xs => xs.map(y => (y.id === id ? { ...datos, id } : y));
      if (col === 'notas') S.notas = poner(S.notas); else { S.crudos[col] = poner(S.crudos[col]); aplicarListas(); }
      avisar(mensaje); pintar(true);
    } catch (x) { b.disabled = false; avisar(explicar(x), 'mal'); }
  };
  const conFecha = f => (f ? `${corta(f)}/${f.slice(0, 4)}` : '');
  function vistaPendientes() {
    const todos = L.ordenarPendientes(S.datos.pendientes), notas = L.ordenarNotas(S.notas), abiertos = todos.filter(p => p.estado !== 'Cerrado'), toca = L.porAtender(todos, notas, hoy);
    const vencidos = abiertos.filter(p => L.plazo(p.compromiso, hoy) === 'Vencido'), editar = puede(), editarN = puedeNotas();
    const filtro = (clave, t, op) => { const o = { v: S[clave] }; return campo({ k: 'v', t, tipo: 'lista', vacio: false, w: 12, op }, o, clave, () => { S[clave] = o.v; pintar(true); document.getElementById(clave + '-v')?.focus({ preventScroll: true }); }); };
    const ver = { abiertos, vencidos, cerrados: todos.filter(p => p.estado === 'Cerrado'), todos }, xs = ver[S.verPendientes];
    const verN = { abiertas: notas.filter(n => !n.hecho), hechas: notas.filter(n => n.hecho), todas: notas }, ns = verN[S.verNotas];
    const nombre = t => String(t || '').trim().split('\n')[0].slice(0, 80);

    const unPendiente = p => {
      const cerrado = p.estado === 'Cerrado', pl = cerrado ? '' : L.plazo(p.compromiso, hoy);
      return el('article', { class: 'fila' + (cerrado ? ' hecho' : '') }, el('p', { class: 'texto' }, el('b', {}, p.desc)), p.detalle ? el('p', { class: 'texto nota' }, p.detalle) : null,
        el('div', { class: 'acciones' }, pl && chip(pl), chip(p.estado || 'Abierto'), p.prioridad && el('span', { class: 'chip' }, `Prioridad: ${p.prioridad}`)),
        nota([p.lugar || 'Sin lugar', `Responsable: ${p.responsable || 'por asignar'}`, cerrado ? `Cerrado: ${conFecha(p.cerrado) || 'sin fecha'}` : `Compromiso: ${conFecha(p.compromiso) || 'por definir'}`].join(' · ')),
        editar && el('div', { class: 'acciones' }, cerrado ? boton('Reabrir', cambiarRegistro('pendientes', p.id, { estado: 'Abierto', cerrado: '' }, 'Pendiente abierto otra vez.'), 'chico', { 'aria-label': `Reabrir: ${nombre(p.desc)}` })
          : boton('Marcar como cerrado', cambiarRegistro('pendientes', p.id, { estado: 'Cerrado', cerrado: hoy }, 'Pendiente cerrado con fecha de hoy. Está en «Cerrados».'), 'chico', { 'aria-label': `Marcar como cerrado: ${nombre(p.desc)}` }),
        boton('Editar', () => abrirFicha('pendientes', S.datos.pendientes.find(x => x.id === p.id)), 'chico', { 'aria-label': `Editar: ${nombre(p.desc)}` })));
    };
    const unaNota = n => {
      const pl = n.hecho ? 'Hecho' : L.plazo(n.fecha, hoy);
      return el('article', { class: 'fila' + (n.hecho ? ' hecho' : '') }, el('p', { class: 'texto' }, n.texto), el('div', { class: 'acciones' }, pl && chip(pl), n.fecha ? el('span', { class: 'nota' }, `Recordar: ${conFecha(n.fecha)}`) : null),
        editarN && el('div', { class: 'acciones' }, n.hecho ? boton('Reabrir', cambiarRegistro('notas', n.id, { hecho: false, hechoEl: '' }, 'Nota abierta otra vez.'), 'chico', { 'aria-label': `Reabrir: ${nombre(n.texto)}` })
          : boton('Marcar como hecha', cambiarRegistro('notas', n.id, { hecho: true, hechoEl: hoy }, 'Nota hecha. Está en «Hechas».'), 'chico', { 'aria-label': `Marcar como hecha: ${nombre(n.texto)}` }),
        boton('Editar', () => abrirFicha('notas', S.notas.find(x => x.id === n.id)), 'chico', { 'aria-label': `Editar: ${nombre(n.texto)}` })));
    };
    return [
      bloque('Por atender', el('div', { class: 'datos' }, dato(String(abiertos.length), 'trabajos abiertos'), dato(String(vencidos.length), 'trabajos vencidos'), dato(String(toca.pendientes.length - vencidos.length), 'trabajos para hoy'), dato(S.notasListas ? String(toca.notas.length) : '—', 'notas para hoy o atrasadas')),
        nota('Esta pestaña no cambia con el mes elegido arriba.')),
      bloque(el('div', { class: 'titulo' }, el('h2', {}, 'Trabajos pendientes'), editar && boton('Agregar pendiente', () => abrirFicha('pendientes'), 'pri')), nota('Los que siguen abiertos al cierre del mes salen en el informe.'),
        todos.length ? el('div', { class: 'acciones' }, filtro('verPendientes', 'Mostrar', [['abiertos', `Abiertos (${abiertos.length})`], ['vencidos', `Vencidos (${vencidos.length})`], ['cerrados', `Cerrados (${ver.cerrados.length})`], ['todos', `Todos (${todos.length})`]])) : null,
        xs.length ? xs.map(unPendiente) : nota(todos.length ? 'No hay trabajos en esta lista.' : 'Todavía no hay trabajos pendientes.')),
      bloque(el('div', { class: 'titulo' }, el('h2', {}, 'Ayuda memoria'), editarN && boton('Agregar nota', () => abrirFicha('notas'), 'pri')), nota('Estas notas están en este dispositivo; quien pueda abrir la app aquí podría verlas. No salen en el informe, pero sí en el respaldo completo.'),
        S.notasListas === false ? el('p', { class: 'aviso' }, 'No se pudieron abrir tus notas. Cierra la bitácora y vuelve a abrirla.')
          : S.notasListas === null ? nota('Cargando tus notas…') : [
            notas.length ? el('div', { class: 'acciones' }, filtro('verNotas', 'Mostrar', [['abiertas', `Por hacer (${verN.abiertas.length})`], ['hechas', `Hechas (${verN.hechas.length})`], ['todas', `Todas (${notas.length})`]])) : null,
            ...(ns.length ? ns.map(unaNota) : [nota(notas.length ? 'No hay notas en esta lista.' : 'Todavía no tienes notas. Agrega algo que no quieras olvidar.')])]),
    ];
  }

  // ---------- fotos del informe ----------
  // Se elige entre las fotos de los reportes diarios y las agregadas aparte. Nada cambia en el Diario.
  const docPanel = mes => S.datos.paneles.find(p => p.id === mes);
  const todasFotos = (mes, aparte) => L.fotosDelMes(S.datos.reportes.filter(r => r.fecha.slice(0, 7) === mes), aparte);
  const panelGuardado = mes => { const d = docPanel(mes); return L.panelFotos(d?.fotos || [], todasFotos(mes, d?.aparte)); };
  function cerrarPanel() { (S.panel?.aparte || []).forEach(f => f._url && URL.revokeObjectURL(f._url)); S.panel = null; }
  function abrirPanel() {
    if (S.panel?.mes === S.mes && (S.panel.sucio || S.panel.cargando || S.ocupado)) return S.panel;
    cerrarPanel();
    const d = docPanel(S.mes);
    return S.panel = { mes: S.mes, base: d?.actualizado || null, fotos: copia(d?.fotos || []), aparte: copia(d?.aparte || []), borradas: [], sucio: false };
  }
  // Redibuja sin mover la página
  function repintarFotos(foco) { const y = scrollY; pintar(true); scrollTo(0, y); if (foco) document.getElementById(foco)?.focus({ preventScroll: true }); }
  function pintarBarraFotos(texto) {
    const n = $('#barra-fotos'), P = S.panel; if (!n || !P) return;
    const total = P.fotos.length, cuenta = `${total} ${total === 1 ? 'foto elegida' : 'fotos elegidas'}`;
    $('#paso-panel').textContent = `2. Ordenar las elegidas (${total})`;
    if (S.ocupado || P.cargando) { n.replaceChildren(el('span', {}, typeof texto === 'string' ? texto : P.cargando ? 'Preparando las fotos…' : 'Guardando…')); return; }
    if (P.conflicto) {
      n.replaceChildren(el('span', {}, 'Otra persona cambió este panel mientras lo editabas.'), el('div', { class: 'acciones' },
        boton('Ver su versión', () => { cerrarPanel(); pintar(true); }), boton('Guardar la mía', () => guardarPanel(true), 'pri')));
      return;
    }
    n.replaceChildren(el('span', {}, `${cuenta}. ${!puede() ? 'Solo lectura' : P.sucio ? 'Cambios sin guardar' : 'Sin cambios'}`), el('div', { class: 'acciones' },
      P.sucio ? boton('Descartar', () => { cerrarPanel(); pintar(true); }) : '', puede() ? boton('Guardar fotos', () => guardarPanel(), 'pri', { disabled: !P.sucio }) : ''));
  }
  async function guardarPanel(forzar) {
    const P = S.panel; if (!P || S.ocupado || P.cargando) return;
    const actual = docPanel(P.mes);
    if (!forzar && (actual?.actualizado || null) !== P.base) { P.conflicto = true; pintarBarraFotos(); return; }
    const nuevas = P.aparte.filter(f => f.blob); let fallidas = 0, causa = '', error = '';
    S.ocupado = true; P.conflicto = false; $('#vista').inert = true; pintarBarraFotos();
    try {
      for (const [i, f] of nuevas.entries()) {
        pintarBarraFotos(`Subiendo foto ${i + 1} de ${nuevas.length}…`);
        try {
          if (!S.assets) throw new Error('Solo quien puede editar la bitácora puede subir fotos.');
          const r = await conReintento(() => S.assets.upload(f.blob, { type: 'image/jpeg' }));
          P.fotos.forEach(e => { if (e.asset === f.asset) e.asset = r.id; });
          f.asset = r.id; delete f.blob; // si falla el guardado, no se vuelve a subir
        } catch (e) { fallidas++; causa = explicar(e); }
      }
      pintarBarraFotos('Guardando…');
      const locales = new Set(P.aparte.filter(f => f.blob).map(f => f.asset)), mias = P.aparte.filter(f => !f.blob);
      // Si alguien agregó otras fotos aparte mientras tanto, también se conservan
      const ajenas = (actual?.aparte || []).filter(x => !mias.some(f => f.asset === x.asset) && !P.borradas.includes(x.asset));
      const aparte = [...mias, ...ajenas].map(f => ({ asset: f.asset, huella: f.huella || '', leyenda: f.leyenda || '', fecha: f.fecha || '' }));
      const fotos = L.panelFotos(P.fotos, todasFotos(P.mes, aparte)).filter(f => !locales.has(f.asset)).map(f => ({ asset: f.asset, fecha: f.fecha, texto: f.base, ...(f.ref.pie ? { pie: f.ref.pie } : {}) }));
      const limpio = { fotos, aparte, actualizado: new Date().toISOString() + '-' + uid() };
      await guardarDoc('paneles', P.mes, limpio);
      S.crudos.paneles = [...S.crudos.paneles.filter(p => p.id !== P.mes), { ...limpio, id: P.mes }]; aplicarListas();
      const viejas = [...P.borradas, ...(actual?.fotos || []).map(f => f.asset)];
      if (fallidas) { P.base = limpio.actualizado; P.borradas = []; P.aparte.push(...copia(ajenas)); } else cerrarPanel();
      await borrarFotos(viejas); // solo borra las que ya no están en ningún reporte ni panel
    } catch (e) { error = explicar(e); }
    S.ocupado = false; $('#vista').inert = false; repintarFotos();
    if (error) avisar(error, 'mal'); else if (fallidas) avisar(`Se guardó el panel, pero faltan ${fallidas} fotos. ${causa}`, 'mal'); else avisar('Fotos del informe guardadas.');
  }
  async function agregarAparte(archivos) {
    const P = S.panel; if (!archivos.length || !P || P.cargando || S.ocupado) return;
    let malas = 0, repetidas = 0, n = 0;
    P.cargando = true; pintarBarraFotos();
    for (const a of archivos) {
      try {
        const blob = await PPT.prepararFoto(a); if (!blob) { malas++; continue; }
        const huella = await PPT.huella(blob);
        if (huella && [...todasFotos(P.mes, P.aparte).values()].some(f => f.huella === huella)) { repetidas++; continue; }
        const f = { asset: 'nueva-' + uid(), blob, huella, _url: URL.createObjectURL(blob), leyenda: '', fecha: '' };
        P.aparte.push(f); P.fotos.push({ asset: f.asset }); n++;
      } catch { malas++; }
    }
    P.cargando = false;
    if (n) { P.sucio = true; S.pasoFotos = 'panel'; }
    repintarFotos();
    if (n) { avisar(`${n} ${n === 1 ? 'foto agregada' : 'fotos agregadas'} al final. Ponles descripción y fecha, y guarda.`); document.getElementById('foto-' + P.aparte[P.aparte.length - n].asset)?.scrollIntoView({ block: 'center' }); }
    if (repetidas) avisar(`${repetidas} ya ${repetidas === 1 ? 'estaba' : 'estaban'} en este mes y no se ${repetidas === 1 ? 'repitió' : 'repitieron'}.`, 'ojo');
    if (malas) avisar(`No se pudieron usar ${malas} imágenes. Usa JPG o PNG de al menos 200 × 100 píxeles.`, 'ojo');
  }
  function vistaFotos() {
    const P = abrirPanel(), editar = puede(), todas = todasFotos(P.mes, P.aparte), cambiar = () => { P.sucio = true; pintarBarraFotos(); };
    const paso = (id, t) => boton(t, () => { S.pasoFotos = id; pintar(true); }, S.pasoFotos === id ? 'pri' : '', { id: 'paso-' + id, 'aria-pressed': S.pasoFotos === id ? 'true' : 'false' });
    const salida = [bloque('Fotos del informe', nota('Elige las fotos de tus reportes diarios o agrega otras aparte. Después revisa el orden y las descripciones. Esto no cambia el Diario.'), el('div', { class: 'acciones' }, paso('elegir', '1. Elegir fotos'), paso('panel', '2. Ordenar las elegidas')))];
    const barra = el('div', { class: 'barra', id: 'barra-fotos' });

    if (S.pasoFotos === 'elegir') {
      const tarjeta = (f, extra) => {
        const b = boton('', () => alternar(), 'chico', { disabled: !editar }), fig = el('figure', {}, el('img', { src: urlFoto(f), alt: L.pieFoto(f) || 'Foto agregada aparte', loading: 'lazy', 'data-elegir': editar, onclick: () => editar && alternar() }), el('figcaption', { class: 'nota' }, L.pieFoto(f) || 'Sin descripción'), el('div', { class: 'acciones' }, b, extra));
        const mostrar = () => { const si = P.fotos.some(x => x.asset === f.asset); fig.classList.toggle('si', si); b.textContent = si ? '✓ Elegida' : 'Elegir'; b.classList.toggle('pri', si); b.setAttribute('aria-pressed', si); b.setAttribute('aria-label', `${si ? 'Elegida' : 'Elegir'}: ${L.pieFoto(f) || 'foto sin descripción'}`); };
        const alternar = () => { if (P.fotos.some(x => x.asset === f.asset)) P.fotos = P.fotos.filter(x => x.asset !== f.asset); else P.fotos.push({ asset: f.asset }); cambiar(); mostrar(); };
        mostrar(); return fig;
      };
      const lista = [...todas.values()], aparte = lista.filter(f => f.origen === 'aparte'), diarias = lista.filter(f => f.origen === 'diario'), dias = [...new Set(diarias.map(f => f.fecha))];
      if (!dias.includes(S.diaFotos)) S.diaFotos = '';
      const visibles = diarias.filter(f => !S.diaFotos || f.fecha === S.diaFotos), filtro = { d: S.diaFotos };
      const elegir = xs => { xs.forEach(f => { if (!P.fotos.some(x => x.asset === f.asset)) P.fotos.push({ asset: f.asset }); }); P.sucio = true; repintarFotos(); };
      salida.push(bloque('Agregar fotos aparte', S.assets && editar ? el('label', { class: 'campo', for: 'fotos-aparte' }, 'No necesitan estar en un reporte diario. Puedes elegir varias.', el('input', { id: 'fotos-aparte', type: 'file', accept: 'image/*', multiple: true, onchange: e => { const xs = [...e.target.files]; e.target.value = ''; agregarAparte(xs); } })) : nota('Para subir fotos necesitas permiso de edición.'),
        aparte.length ? el('div', { class: 'fotos' }, aparte.map(f => tarjeta(f, editar && confirmar('Borrar', 'Confirmar borrado', () => {
          const x = P.aparte.find(y => y.asset === f.asset); if (x?._url) URL.revokeObjectURL(x._url);
          if (!x?.blob) P.borradas.push(f.asset);
          P.aparte = P.aparte.filter(y => y.asset !== f.asset); P.fotos = P.fotos.filter(y => y.asset !== f.asset); P.sucio = true; repintarFotos();
        })))) : null));
      salida.push(bloque('Fotos de los reportes diarios', diarias.length ? [
        el('div', { class: 'acciones' }, campo({ k: 'd', t: 'Día', tipo: 'lista', vacio: false, w: 12, op: [['', `Todos los días (${diarias.length} fotos)`], ...dias.map(d => [d, `${corta(d)} (${diarias.filter(f => f.fecha === d).length})`])] }, filtro, 'fotos', () => { S.diaFotos = filtro.d; repintarFotos('fotos-d'); }),
          editar && [boton('Elegir la primera de cada día', () => elegir(dias.filter(d => !S.diaFotos || d === S.diaFotos).map(d => diarias.find(f => f.fecha === d)))), boton('Elegir todas', () => elegir(visibles)), boton('Quitar todas', () => { P.fotos = P.fotos.filter(x => !visibles.some(f => f.asset === x.asset)); P.sucio = true; repintarFotos(); })]),
        nota(S.diaFotos ? 'Los botones solo cambian las fotos de este día.' : 'Los botones cambian las fotos de todos los días.'),
        ...dias.filter(d => !S.diaFotos || d === S.diaFotos).flatMap(d => [el('h3', {}, corta(d)), el('div', { class: 'fotos' }, diarias.filter(f => f.fecha === d).map(f => tarjeta(f)))]),
      ] : nota('Los reportes de este mes todavía no tienen fotos. Sube los PPTX en Diario; si el día ya existe, elige «Solo agregar las fotos».')));
      return [...salida, barra];
    }

    const xs = L.panelFotos(P.fotos, todas), ORIGEN = { diario: 'Del reporte diario', aparte: 'Agregada aparte', quitada: 'Ya no está en el reporte diario' };
    const mover = (f, a, foco) => { const i = P.fotos.indexOf(f.ref); a = Math.max(0, Math.min(P.fotos.length - 1, a)); if (a === i) { repintarFotos(foco); return; } P.fotos.splice(i, 1); P.fotos.splice(a, 0, f.ref); P.sucio = true; repintarFotos(foco); document.getElementById('foto-' + f.asset)?.scrollIntoView({ block: 'nearest' }); };
    const sinFecha = xs.filter(f => !f.fecha).length, sinTexto = xs.filter(f => !f.texto).length, otroMes = xs.filter(f => f.fecha && f.fecha.slice(0, 7) !== P.mes).length;
    salida.push(bloque(el('div', { class: 'titulo' }, el('h2', {}, 'Orden en el informe'), editar && xs.length > 1 && boton('Ordenar por fecha', () => {
      // Las que no tienen fecha van al final, en el mismo orden
      P.fotos = xs.map(f => f).sort((a, b) => (a.fecha || '9').localeCompare(b.fecha || '9') || a.n - b.n).map(f => f.ref); P.sucio = true; repintarFotos();
    })),
      sinFecha || sinTexto ? el('p', { class: 'aviso' }, [sinFecha && `Sin fecha: ${sinFecha}.`, sinTexto && `Sin descripción: ${sinTexto}.`].filter(Boolean).join(' ')) : null,
      otroMes ? el('p', { class: 'aviso' }, `Con fecha de otro mes: ${otroMes}. Revísalas.`) : null,
      xs.length ? [nota('Si borras la descripción de una foto de un reporte, se usa la del Diario.'), el('div', { class: 'fotos' }, xs.map(f => {
        const p = 'panel-' + f.asset, o = { texto: f.texto, fecha: f.fecha, n: f.n }, propia = f.origen === 'aparte' && P.aparte.find(y => y.asset === f.asset);
        const posicion = campo({ k: 'n', t: 'Posición', tipo: 'num', max: xs.length, w: 12 }, o, p);
        posicion.querySelector('input').addEventListener('change', () => mover(f, num(o.n) == null ? f.n - 1 : Math.round(o.n) - 1, p + '-n'));
        const fig = el('figure', { id: 'foto-' + f.asset }, el('img', { src: urlFoto(f), alt: f.pie || `Foto ${f.n}`, loading: 'lazy' }), el('div', { class: 'acciones' }, el('b', {}, `Foto ${f.n}`), el('span', { class: 'chip' + (f.origen === 'quitada' ? ' ojo' : '') }, ORIGEN[f.origen])),
          campo({ k: 'texto', t: 'Descripción', tipo: 'area', w: 12 }, o, p, () => { if (propia) propia.leyenda = o.texto; else f.ref.pie = o.texto.trim() === f.base.trim() ? '' : o.texto; cambiar(); }),
          propia ? campo({ k: 'fecha', t: 'Fecha', tipo: 'fecha', w: 12 }, o, p, () => { propia.fecha = L.esFecha(o.fecha) ? o.fecha : ''; cambiar(); }) : el('span', { class: 'nota' }, f.fecha ? `Fecha: ${corta(f.fecha)}` : 'Sin fecha'),
          posicion, editar && el('div', { class: 'acciones' }, boton('‹', () => mover(f, f.n - 2, p + '-antes'), 'chico', { id: p + '-antes', 'aria-label': `Mover antes la foto ${f.n}`, disabled: f.n === 1 }), boton('›', () => mover(f, f.n, p + '-despues'), 'chico', { id: p + '-despues', 'aria-label': `Mover después la foto ${f.n}`, disabled: f.n === xs.length }),
            boton('Quitar del panel', () => { P.fotos = P.fotos.filter(x => x !== f.ref); P.sucio = true; repintarFotos(); }, 'chico')));
        if (!editar) fig.querySelectorAll('input, textarea').forEach(n => { n.disabled = true; });
        return fig;
      }))] : nota('Todavía no elegiste fotos. Vuelve al paso 1.')));
    return [...salida, barra];
  }

  // ---------- navegación ----------
  const PINTAR = { panel: vistaPanel, diario: vistaDiario, atenciones: vistaAtenciones, seguimiento: vistaSeguimiento, pendientes: vistaPendientes, plan: vistaPlan, listas: vistaListas, fotos: vistaFotos, informe: vistaInforme };
  function pintar(forzar) {
    $('#mes-nombre').textContent = nombreMes(S.mes)[0].toUpperCase() + nombreMes(S.mes).slice(1);
    const toca = L.porAtender(S.datos.pendientes, S.notas, hoy), cuantos = toca.pendientes.length + toca.notas.length;
    $('#nav').replaceChildren(...VISTAS.map(([id, t]) => { const n = id === 'pendientes' && cuantos; return boton(n ? `${t} (${n})` : t, () => irA(id), '', { 'aria-current': S.vista === id ? 'page' : null, 'aria-label': n ? `${t}: ${n} para hoy o atrasados` : null }); }));
    // No se redibuja mientras alguien escribe, carga archivos o edita los textos del informe
    const escribiendo = $('#vista').contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (!forzar && (escribiendo || (S.vista === 'diario' && (S.borrador || S.importar.length || S.ocupado)) || (S.vista === 'fotos' && (S.panel?.sucio || S.panel?.cargando || S.ocupado)) || (S.vista === 'informe' && S.textosSucios))) return;
    const aviso = { abriendo: 'Cargando los datos…', lento: 'Los datos tardan en llegar. Puede que falte información; se actualizará sola cuando haya conexión.', local: 'No se pudo abrir el guardado de este navegador. Usa Edge o Chrome, sin ventana InPrivate o de incógnito.', cortado: 'Se cortó la conexión con los datos. Vuelve a abrir la bitácora para continuar.' }[S.estado];
    const listo = S.estado === 'listo' || S.estado === 'cortado' || COLECCIONES.every(c => S.llegaron.has(c));
    $('#vista').replaceChildren(...[aviso && el('p', { class: 'aviso' }, aviso), S.soloLectura && el('p', { class: 'aviso' }, 'Puedes ver la bitácora, pero no modificarla.'), ...(listo ? PINTAR[S.vista]() : [bloque('Bitácora Eléctrica', nota('Aquí verás los KPI, los reportes diarios y el informe del mes.'))])].filter(Boolean));
    pintarBarra(); pintarBarraFotos(); pintarImportar(); pintarFaltantes(true);
  }
  function irA(v, yaLibre) {
    if (v !== S.vista && !yaLibre && !libre()) { history.replaceState(null, '', '#' + S.vista); return; }
    if (v !== S.vista && !yaLibre) { cerrarDia(); cerrarPanel(); }
    S.vista = v; if (location.hash !== '#' + v) location.hash = v;
    pintar(true);
  }
  function cambiarMes(n) { if (!libre()) return; cerrarDia(); cerrarPanel(); S.textos = null; S.fotosInforme = ''; S.mes = L.moverMes(S.mes, n); pintar(true); }

  function globos() {
    const g = $('#globo');
    const mostrar = (n, x, y) => { g.textContent = n.dataset.tip; g.hidden = false; const r = g.getBoundingClientRect(); g.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2)) + 'px'; g.style.top = (y - r.height - 12 < 4 ? y + 18 : y - r.height - 12) + 'px'; };
    document.addEventListener('pointermove', e => { const n = e.target.closest?.('[data-tip]'); if (n) mostrar(n, e.clientX, e.clientY); else if (!document.activeElement?.dataset?.tip) g.hidden = true; });
    document.addEventListener('focusin', e => { if (e.target.dataset?.tip) { const r = e.target.getBoundingClientRect(); mostrar(e.target, r.left + r.width / 2, r.top + 20); } else g.hidden = true; });
    document.addEventListener('scroll', () => { g.hidden = true; }, true);
  }

  async function conectar() {
    const usar = async n => { try { return (await window.claude?.use?.(n)) || null; } catch { return null; } };
    const [db, assets, descargas, user] = await Promise.all(['db', 'assets', 'downloads', 'user'].map(usar));
    Object.assign(S, { db, assets, descargas });
    if (!db) { S.estado = 'local'; pintar(true); return; }
    try { S.soloLectura = (await user?.can?.('data.write')) === false; } catch { /* si no se sabe, se deja escribir y el guardado avisa */ }
    try { S.yo = (await user?.id?.()) || null; } catch { S.yo = null; }
    if (!S.yo) S.notasListas = false;
    else try {
      const relojNotas = setTimeout(() => { if (S.notasListas === null) { S.notasListas = false; pintar(); } }, 10000);
      db.collection(ruta('notas')).onSnapshot(s => {
        if (s.metadata.fromCache && s.docs.length === 0 && S.notasListas !== true) return; // aún no llega la respuesta
        clearTimeout(relojNotas);
        S.notas = s.docs.map(d => ({ ...d.data(), id: d.id })).filter(n => n.tipo === 'nota'); S.notasListas = true; pintar();
      }, () => { clearTimeout(relojNotas); S.notasListas = false; pintar(); });
    } catch { S.notasListas = false; }
    const confirmadas = new Set();
    const reloj = setTimeout(() => { if (S.estado === 'abriendo') { S.estado = 'lento'; pintar(); } }, 10000);
    COLECCIONES.forEach(c => db.collection(c).onSnapshot(s => {
      S.crudos[c] = s.docs.map(d => ({ ...d.data(), id: d.id, ...(c === 'reportes' ? { fecha: d.id } : {}) }));
      if (c === 'reportes') S.crudos[c] = S.crudos[c].filter(r => L.esFecha(r.fecha)).map(r => ({ ...r, actividades: r.actividades || [] }));
      aplicarListas();
      S.llegaron.add(c);
      if (!s.metadata.fromCache) confirmadas.add(c);
      const primera = S.estado !== 'listo' && S.estado !== 'cortado' && confirmadas.size === COLECCIONES.length;
      if (primera) { clearTimeout(reloj); S.estado = 'listo'; }
      if (primera || S.llegaron.size === COLECCIONES.length) pintar();
    }, () => { clearTimeout(reloj); S.estado = 'cortado'; pintar(); pintarBarra(); }));
    pintar();
  }

  function empezar(previo = {}) {
    if (/^\d{4}-\d{2}$/.test(previo.mes || '')) S.mes = previo.mes;
    const deHash = () => VISTAS.some(([v]) => v === location.hash.slice(1)) ? location.hash.slice(1) : 'panel';
    S.vista = deHash();
    if (previo.borrador && L.esFecha(previo.borrador.fecha)) { S.borrador = previo.borrador; S.sucio = true; S.vista = 'diario'; }
    if (previo.conclu?.mes === S.mes) S.conclu = previo.conclu;
    if (previo.panel?.mes === S.mes) S.panel = { ...previo.panel, sucio: true };
    if (previo.textos) { S.textos = previo.textos; S.textosSucios = true; }
    addEventListener('hashchange', () => { if (deHash() !== S.vista) irA(deHash()); });
    $('#mes-antes').addEventListener('click', () => cambiarMes(-1));
    $('#mes-despues').addEventListener('click', () => cambiarMes(1));
    globos(); pintar(true); conectar();
  }
  // Si se publica una versión nueva mientras alguien edita, se conserva lo escrito (las fotos sin guardar hay que volver a elegirlas)
  window.claude?.hot?.snapshot?.(() => ({
    mes: S.mes, conclu: S.conclu, panel: S.panel?.sucio ? copia({ mes: S.panel.mes, base: S.panel.base, borradas: S.panel.borradas, fotos: S.panel.fotos.filter(f => !S.panel.aparte.some(a => a.blob && a.asset === f.asset)), aparte: S.panel.aparte.filter(f => !f.blob).map(({ _url, ...f }) => f) }) : null, textos: S.textosSucios ? copia(S.textos) : null,
    borrador: S.borrador && S.sucio ? copia({ ...S.borrador, fotos: S.borrador.fotos.filter(f => f.asset).map(({ _url, blob, ...f }) => f) }) : null,
  }));
  if (window.claude?.hot?.ready) window.claude.hot.ready(d => empezar(d || {})); else empezar(window.claude?.hot?.data || {});
})();
