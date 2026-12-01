// Gráficos en SVG. Cada función recibe el ancho y los colores, así sirve para la pantalla y para Word.
(function () {
  const PANTALLA = { s1: 'var(--s1)', s2: 'var(--s2)', pista: 'var(--pista)', tinta: 'var(--tinta)', suave: 'var(--suave)', malla: 'var(--malla)', fondo: 'var(--panel)', letra: 'inherit' };
  const PAPEL = { s1: '#2a78d6', s2: '#eb6834', pista: '#dbe7f5', tinta: '#16202c', suave: '#4f5d6d', malla: '#dfe4ea', fondo: '#ffffff', letra: 'Calibri, Arial, sans-serif' };
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (w, h, c, titulo, cuerpo) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(titulo)}" font-family="${esc(c.letra)}" font-size="12">${cuerpo}</svg>`;
  const txt = (x, y, t, color, extra = '') => `<text x="${x}" y="${y}" fill="${color}" ${extra}>${esc(t)}</text>`;
  // Barra con esquinas redondeadas solo en el extremo del dato
  const columna = (x, y, w, h, r, color) => { if (h <= 0) return ''; r = Math.min(r, h, w / 2); return `<path d="M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z" fill="${color}"/>`; };
  const barra = (x, y, w, h, r, color) => { if (w <= 0) return ''; r = Math.min(r, w, h / 2); return `<path d="M${x} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x}Z" fill="${color}"/>`; };
  const zona = (x, y, w, h, tip) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent" tabindex="0" data-tip="${esc(tip)}" aria-label="${esc(tip)}"/>`;
  const pct = v => `${Math.round(v * 100)} %`;

  function porDia(w, c, datos) {
    const h = 230, iz = 30, ar = 30, ab = 24, alto = h - ar - ab, max = Math.max(2, ...datos.map(d => d.prog + d.noProg));
    const paso = max <= 4 ? 1 : max <= 10 ? 2 : 5, tope = Math.ceil(max / paso) * paso, y = v => ar + alto - (v / tope) * alto;
    const banda = (w - iz) / datos.length, an = Math.min(24, Math.max(3, banda - 4)), cada = Math.ceil(20 / banda);
    let s = `<rect x="${iz}" y="4" width="10" height="10" rx="2" fill="${c.s1}"/>${txt(iz + 15, 13, 'Ejecutadas', c.suave)}<rect x="${iz + 92}" y="4" width="10" height="10" rx="2" fill="${c.s2}"/>${txt(iz + 107, 13, 'No programadas', c.suave)}`;
    for (let v = 0; v <= tope; v += paso) s += `<line x1="${iz}" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="${c.malla}"/>${txt(iz - 6, y(v) + 4, v, c.suave, 'text-anchor="end"')}`;
    datos.forEach((d, i) => {
      const x = iz + i * banda + (banda - an) / 2, h1 = y(0) - y(d.prog), h2 = y(0) - y(d.noProg), corte = d.prog && d.noProg ? 2 : 0;
      s += d.noProg ? (d.prog ? `<rect x="${x}" y="${y(d.prog)}" width="${an}" height="${h1}" fill="${c.s1}"/>` : '') + columna(x, y(d.prog) - h2, an, h2 - corte, 4, c.s2) : columna(x, y(d.prog), an, h1, 4, c.s1);
      if (i % cada === 0) s += txt(iz + i * banda + banda / 2, h - 7, d.f.slice(8), c.suave, 'text-anchor="middle"');
      s += zona(iz + i * banda, ar, banda, alto, `${L.corta(d.f)}: ${d.prog} ejecutadas, ${d.noProg} no programadas`);
    });
    return svg(w, h, c, 'Actividades por día', s);
  }

  function barrasH(w, c, datos, titulo) {
    // Si algún nombre no cabe a la izquierda, todos van encima de su barra
    const lado = Math.min(170, w * 0.42), arriba = datos.some(d => d.n.length * 6.8 + 10 > lado), cabe = Math.floor(w / 6.8);
    const fila = arriba ? 48 : 32, iz = arriba ? 0 : lado, h = Math.max(1, datos.length) * fila + 4, max = Math.max(1, ...datos.map(d => d.v)), an = w - iz - 40;
    return svg(w, h, c, titulo, datos.map((d, i) => {
      const y = i * fila + (arriba ? 22 : 6), b = (d.v / max) * an, n = d.n.length > cabe && arriba ? d.n.slice(0, cabe - 1) + '…' : d.n;
      return (arriba ? txt(0, y - 7, n, c.tinta) : txt(iz - 8, y + 15, n, c.tinta, 'text-anchor="end"')) + barra(iz, y, b, 20, 4, c.s1) + txt(iz + b + 7, y + 15, d.v, c.tinta, 'font-weight="600"') + zona(0, i * fila, w, fila, `${d.n}: ${d.v}`);
    }).join(''));
  }

  function semanas(w, c, datos, meta) {
    const h = 236, iz = 38, ar = 26, ab = 42, alto = h - ar - ab, y = v => ar + alto - v * alto, banda = (w - iz) / datos.length;
    let s = '';
    for (const v of [0, 0.5, 1]) s += `<line x1="${iz}" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="${c.malla}"/>${txt(iz - 6, y(v) + 4, Math.round(v * 100) + '%', c.suave, 'text-anchor="end"')}`;
    datos.forEach((d, i) => {
      const x = iz + i * banda + banda / 2;
      if (d.v != null) s += columna(x - 12, y(d.v), 24, y(0) - y(d.v), 4, c.s1);
      s += txt(x, h - 6, d.v == null ? 'Sin datos' : pct(d.v), d.v == null ? c.suave : c.tinta, 'text-anchor="middle" font-weight="600"');
      s += txt(x, h - 24, d.n, c.suave, 'text-anchor="middle"') + zona(iz + i * banda, ar, banda, alto, d.t ? `Días ${d.n}: ${d.a} de ${d.t} atendidas (${pct(d.v)})` : `Días ${d.n}: sin actividades para comparar`);
    });
    if (meta) s += `<line x1="${iz}" x2="${w}" y1="${y(meta)}" y2="${y(meta)}" stroke="${c.tinta}" stroke-width="1.5" pointer-events="none"/>${txt(w, 13, `Línea: meta ${pct(meta)}`, c.tinta, 'text-anchor="end"')}`;
    return svg(w, h, c, 'Cumplimiento de la programación por semana', s);
  }

  function frentes(w, c, datos) {
    const fila = 46, h = Math.max(1, datos.length) * fila;
    return svg(w, h, c, 'Avance físico por frente', datos.map((d, i) => {
      const y = i * fila, t = Number(d.total) || 0, e = Number(d.ejecutado) || 0, v = t ? Math.min(1, e / t) : 0, derecha = t ? `${e} de ${t} · ${pct(v)}` : 'Sin cantidad';
      const cabe = Math.max(10, Math.floor((w - derecha.length * 7 - 12) / 6.4)), n = d.nombre.length > cabe ? d.nombre.slice(0, cabe - 1) + '…' : d.nombre;
      return txt(0, y + 16, n, c.tinta) + txt(w, y + 16, derecha, c.tinta, 'text-anchor="end" font-weight="600"') +
        `<rect x="0" y="${y + 24}" width="${w}" height="8" rx="4" fill="${c.pista}"/>${v ? `<rect x="0" y="${y + 24}" width="${Math.max(8, w * v)}" height="8" rx="4" fill="${c.s1}"/>` : ''}` +
        zona(0, y, w, fila, `${d.nombre}: ${t ? `${e} de ${t} ${d.unidad || ''}` : 'sin cantidad total'}`);
    }).join(''));
  }

  function evolucion(w, c, puntos, titulo) {
    const h = 220, iz = 38, de = 30, ar = 22, ab = 24, alto = h - ar - ab, n = L.diasDelMes(puntos[0].f.slice(0, 7));
    const x = f => iz + ((Number(f.slice(8)) - 1) / (n - 1)) * (w - iz - de), y = v => ar + alto - (v / 100) * alto;
    let s = '';
    for (const v of [0, 50, 100]) s += `<line x1="${iz}" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="${c.malla}"/>${txt(iz - 6, y(v) + 4, v + '%', c.suave, 'text-anchor="end"')}`;
    for (const d of w < 420 ? [1, 10, 20, n] : [1, 5, 10, 15, 20, 25, n]) { const f = `2000-01-${String(d).padStart(2, '0')}`; s += txt(x(f), h - 7, String(d).padStart(2, '0'), c.suave, 'text-anchor="middle"'); }
    s += `<polyline points="${puntos.map(p => `${x(p.f)},${y(p.v)}`).join(' ')}" fill="none" stroke="${c.s1}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    puntos.forEach(p => { s += `<circle cx="${x(p.f)}" cy="${y(p.v)}" r="4.5" fill="${c.s1}" stroke="${c.fondo}" stroke-width="2"/>` + zona(x(p.f) - 9, ar, 18, alto, `${L.corta(p.f)}: ${p.v} %`); });
    const u = puntos[puntos.length - 1];
    s += txt(Math.min(w - 2, x(u.f) + 16), Math.max(12, y(u.v) - 9), `${u.v} %`, c.tinta, 'text-anchor="end" font-weight="600"');
    return svg(w, h, c, titulo, s);
  }

  // Dibuja en un contenedor y vuelve a dibujar si cambia el ancho
  const vistos = new Map();
  const obs = 'ResizeObserver' in window ? new ResizeObserver(es => es.forEach(e => {
    const f = vistos.get(e.target), w = Math.floor(e.contentRect.width);
    if (!e.target.isConnected) { obs.unobserve(e.target); vistos.delete(e.target); return; }
    if (f && w > 0 && e.target.dataset.w !== String(w)) { e.target.dataset.w = w; e.target.innerHTML = f(Math.max(260, w), PANTALLA); }
  })) : null;
  function montar(nodo, f) {
    for (const n of vistos.keys()) if (n !== nodo && n.dataset.w && !n.isConnected) { obs?.unobserve(n); vistos.delete(n); }
    vistos.set(nodo, f);
    if (obs) obs.observe(nodo); else requestAnimationFrame(() => { nodo.innerHTML = f(Math.max(260, nodo.clientWidth), PANTALLA); });
    return nodo;
  }

  // Convierte un gráfico en imagen PNG para el Word
  async function aPng(f, w = 680) {
    const t = f(w, PAPEL), h = Number(/ height="([\d.]+)"/.exec(t)[1]), im = new Image();
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(t);
    await im.decode();
    const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    const b = await new Promise(ok => c.toBlob(ok, 'image/png'));
    return { datos: await b.arrayBuffer(), w, h };
  }
  window.G = { porDia, barrasH, semanas, frentes, evolucion, montar, aPng, pct };
})();
