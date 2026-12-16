// ServiExpress Liam · Panel web de consulta (solo lectura)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, query, where, getDocs, onSnapshot, doc, getDoc, Timestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./config.js";

const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
const db = getFirestore(fb);
const DOMINIO = "@serviexpressliam.app";
const WHATSAPP = "50235886835";

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------------- Formatos ----------------
const q = n => "Q " + (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cant = n => { n = Number(n) || 0; return Number.isInteger(n) ? n.toLocaleString("en-US") : n.toLocaleString("en-US", { maximumFractionDigits: 2 }); };
const pct = n => (Number(n) || 0).toLocaleString("en-US", { maximumFractionDigits: 1 }) + " %";
const dos = n => String(n).padStart(2, "0");
const fCorta = d => d ? `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()}` : "";
const fHora = d => d ? `${fCorta(d)} ${dos(d.getHours())}:${dos(d.getMinutes())}` : "";
const margenDe = (costo, precio) => costo > 0 ? (precio - costo) / costo * 100 : 0;
const ROLES = { soporte: "Soporte técnico", master: "Dueño (máster)", admin: "Administrador", empleado: "Empleado" };
const COLORES = ["var(--real)", "var(--oro)", "var(--rojo)", "var(--teal)", "var(--vio)", "var(--verde)"];
const HEX = { real: "#1E4FA3", oro: "#D9A441", rojo: "#C2410C", teal: "#0E7490", vio: "#7C3AED", verde: "#15803D", cielo: "#4C82DB" };
const colorDe = t => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORES[h % COLORES.length]; };
const iniciales = p => (p.categoria || p.nombre || "?").trim().slice(0, 2).toUpperCase();
const PAGO = { "Efectivo": ["💵", "var(--verde)"], "Tarjeta": ["💳", "var(--real)"], "Transferencia": ["🔁", "var(--vio)"], "Crédito": ["🤝", "var(--oro)"] };

// ---------------- Periodos (iguales a la app) ----------------
const hoy0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const masDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const PERIODOS = [["hoy", "Hoy"], ["ayer", "Ayer"], ["7", "7 días"], ["quincena", "Esta quincena"], ["mes", "Este mes"], ["mespasado", "Mes pasado"], ["anio", "Este año"]];
function periodo(clave) {
  const h = hoy0(), m = masDias(h, 1);
  switch (clave) {
    case "hoy": return { desde: h, hasta: m, nombre: "Hoy" };
    case "ayer": return { desde: masDias(h, -1), hasta: h, nombre: "Ayer" };
    case "7": return { desde: masDias(h, -6), hasta: m, nombre: "Últimos 7 días" };
    case "quincena": {
      const a = new Date(h.getFullYear(), h.getMonth(), h.getDate() <= 15 ? 1 : 16);
      const b = h.getDate() <= 15 ? new Date(h.getFullYear(), h.getMonth(), 16) : new Date(h.getFullYear(), h.getMonth() + 1, 1);
      return { desde: a, hasta: b, nombre: h.getDate() <= 15 ? "Primera quincena" : "Segunda quincena" };
    }
    case "mespasado": return { desde: new Date(h.getFullYear(), h.getMonth() - 1, 1), hasta: new Date(h.getFullYear(), h.getMonth(), 1), nombre: "Mes pasado" };
    case "anio": return { desde: new Date(h.getFullYear(), 0, 1), hasta: new Date(h.getFullYear() + 1, 0, 1), nombre: "Este año" };
    default: return { desde: new Date(h.getFullYear(), h.getMonth(), 1), hasta: new Date(h.getFullYear(), h.getMonth() + 1, 1), nombre: "Este mes" };
  }
}

// ---------------- Estado ----------------
let yo = null;
let productos = [];
let quitarProductos = null;
let quitarVista = [];
let graficas = [];
let actual = "inicio";
let periodoActual = periodo("mes"), claveActual = "mes";

const MODULOS = [
  { id: "inicio", sec: "PRINCIPAL", t: "Inicio", e: "🏠", c: "real", sub: "Resumen del negocio en tiempo real" },
  { id: "ventas", sec: "PRINCIPAL", t: "Historial de ventas", e: "🧾", c: "vio", sub: "Ventas registradas por periodo" },
  { id: "precios", sec: "PRINCIPAL", t: "Consultar precios", e: "🏷️", c: "rojo", sub: "Precios y existencias al momento" },
  { id: "inventario", sec: "ADMINISTRACIÓN", t: "Inventario", e: "📦", c: "teal", admin: true, sub: "Existencias, mínimos y valor al costo" },
  { id: "entradas", sec: "ADMINISTRACIÓN", t: "Entradas", e: "⬇️", c: "verde", admin: true, sub: "Mercadería que entró, con costo y proveedor" },
  { id: "salidas", sec: "ADMINISTRACIÓN", t: "Salidas", e: "⬆️", c: "rojo", admin: true, sub: "Productos que salieron por ventas" },
  { id: "ganancia", sec: "ADMINISTRACIÓN", t: "Ganancia por producto", e: "💰", c: "oro", admin: true, sub: "Cuánto deja cada producto" },
  { id: "vendedores", sec: "ADMINISTRACIÓN", t: "Ventas por vendedor", e: "👤", c: "oro", admin: true, sub: "Quién vendió y cuánto" },
  { id: "proveedores", sec: "ADMINISTRACIÓN", t: "Proveedores", e: "🏪", c: "teal", admin: true, sub: "Contactos y qué surten" },
  { id: "usuarios", sec: "ADMINISTRACIÓN", t: "Usuarios", e: "👥", c: "vio", admin: true, sub: "Quién usa la app y con qué rol" },
];
const esAdmin = () => yo && ["master", "admin", "soporte"].includes(yo.rol);

// ---------------- Tema ----------------
function ponerTema(t) {
  document.documentElement.dataset.tema = t;
  localStorage.setItem("tema", t);
  $("#btnTema").innerHTML = t === "oscuro"
    ? `<span class="ico" style="--c:var(--oro)">☀️</span><span>Tema claro</span>`
    : `<span class="ico" style="--c:var(--real)">🌙</span><span>Tema oscuro</span>`;
}
try { ponerTema(localStorage.getItem("tema") || (matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro")); } catch { ponerTema("claro"); }
$("#btnTema").onclick = () => { ponerTema(document.documentElement.dataset.tema === "oscuro" ? "claro" : "oscuro"); mostrar(actual); };

// ---------------- Avisos y ventanas ----------------
function aviso(t) { const a = $("#aviso"); a.textContent = t; a.classList.add("ver"); clearTimeout(a._t); a._t = setTimeout(() => a.classList.remove("ver"), 2800); }
function ventana(html) { $("#modalCaja").innerHTML = html + `<button class="cerrar" id="cerrarModal">Cerrar</button>`; $("#modal").classList.remove("oculto"); $("#cerrarModal").onclick = cerrarVentana; }
function cerrarVentana() { $("#modal").classList.add("oculto"); }
$("#modal").onclick = e => { if (e.target.id === "modal") cerrarVentana(); };
document.addEventListener("keydown", e => { if (e.key === "Escape") cerrarVentana(); });

$("#btnSoporte").onclick = () => ventana(`
  <div class="soporte-cab"><div class="avatar">S</div><h3>Soporte técnico</h3><small style="color:#C9D8F2">Mantenimiento y actualizaciones de la app</small></div>
  <a class="wa" href="https://wa.me/${WHATSAPP}?text=${encodeURIComponent("Hola, necesito ayuda con ServiExpress Liam")}" target="_blank" rel="noopener">
    <i>💬</i><div><b>WhatsApp</b><br>+502 3588 6835</div><span>Escribir ›</span></a>`);

// ---------------- Sesión ----------------
$("#formLogin").onsubmit = async e => {
  e.preventDefault();
  const u = $("#usuario").value.trim().toLowerCase().replace(/\s/g, "");
  const c = $("#clave").value;
  $("#errorLogin").textContent = ""; $("#btnEntrar").disabled = true; $("#btnEntrar").textContent = "Entrando…";
  try { await signInWithEmailAndPassword(auth, u + DOMINIO, c); }
  catch { $("#errorLogin").textContent = "Usuario o contraseña incorrectos"; }
  $("#btnEntrar").disabled = false; $("#btnEntrar").textContent = "Entrar";
};
$("#btnSalir").onclick = () => signOut(auth);

onAuthStateChanged(auth, async u => {
  limpiar();
  quitarProductos?.(); quitarProductos = null;
  if (!u) {
    yo = null;
    $("#app").classList.add("oculto"); $("#login").classList.remove("oculto"); quitarCarga(); return;
  }
  try {
    const d = await getDoc(doc(db, "users", u.uid));
    if (!d.exists() || d.data().activo === false) { await signOut(auth); $("#errorLogin").textContent = "Este usuario no tiene acceso"; return; }
    yo = { uid: u.uid, ...d.data() };
  } catch { await signOut(auth); $("#errorLogin").textContent = "No se pudo cargar el usuario"; return; }
  $("#login").classList.add("oculto"); $("#app").classList.remove("oculto");
  $("#yoNombre").textContent = yo.nombre || yo.usuario; $("#yoRol").textContent = ROLES[yo.rol] || "Empleado";
  $("#avatar").textContent = (yo.nombre || "?").trim().charAt(0).toUpperCase();
  armarMenu();
  quitarProductos = onSnapshot(collection(db, "productos"), s => {
    productos = s.docs.map(x => ({ id: x.id, ...x.data() })).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
    if (["precios", "inventario"].includes(actual)) mostrar(actual, true);
  });
  quitarCarga();
  mostrar("inicio");
});
function quitarCarga() { setTimeout(() => $("#carga").classList.add("fuera"), 500); }

// ---------------- Menú ----------------
function armarMenu() {
  let html = "", sec = "";
  MODULOS.filter(m => !m.admin || esAdmin()).forEach(m => {
    if (m.sec !== sec) { sec = m.sec; html += `<div class="sec-menu">${sec}</div>`; }
    html += `<button class="item-menu" data-id="${m.id}"><span class="ico" style="--c:var(--${m.c})">${m.e}</span><span>${m.t}</span></button>`;
  });
  $("#nav").innerHTML = html;
  $("#nav").querySelectorAll(".item-menu").forEach(b => b.onclick = () => { mostrar(b.dataset.id); cerrarMenu(); });
}
$("#btnMenu").onclick = () => { $("#menu").classList.add("abierto"); $("#velo").classList.add("ver"); };
$("#velo").onclick = cerrarMenu;
function cerrarMenu() { $("#menu").classList.remove("abierto"); $("#velo").classList.remove("ver"); }

function limpiar() { quitarVista.forEach(f => f()); quitarVista = []; graficas.forEach(g => g.destroy()); graficas = []; }

function mostrar(id, refresco = false) {
  const m = MODULOS.find(x => x.id === id) || MODULOS[0];
  if (m.admin && !esAdmin()) return mostrar("inicio");
  if (!refresco || id !== actual) limpiar();
  actual = m.id;
  document.querySelectorAll(".item-menu[data-id]").forEach(b => b.classList.toggle("on", b.dataset.id === m.id));
  $("#titulo").textContent = m.t; $("#subtitulo").textContent = m.sub;
  $("#tituloIco").textContent = m.e; $("#tituloIco").style.setProperty("--c", `var(--${m.c})`);
  const v = $("#vista");
  if (!refresco) { v.style.animation = "none"; v.offsetHeight; v.style.animation = ""; window.scrollTo({ top: 0, behavior: "smooth" }); }
  VISTAS[m.id](v, refresco);
}

// ---------------- Piezas ----------------
const kpi = (i, e, c, t, valor, extra = "") => `<div class="tarjeta mueve entra kpi" style="--i:${i}"><span class="ico grande" style="--c:var(--${c})">${e}</span>
  <div><small>${t}</small><div class="num" data-contar="${valor.n}" data-fmt="${valor.f}">${valor.f === "q" ? q(0) : "0"}</div>${extra}</div></div>`;
function contar(raiz) {
  raiz.querySelectorAll("[data-contar]").forEach(el => {
    const fin = Number(el.dataset.contar), fmt = el.dataset.fmt, t0 = performance.now(), dur = 1100;
    const paso = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3), v = fin * e;
      el.textContent = fmt === "q" ? q(v) : fmt === "p" ? pct(v) : cant(Math.round(v)); if (k < 1) requestAnimationFrame(paso); };
    requestAnimationFrame(paso);
  });
  setTimeout(() => raiz.querySelectorAll(".barra-prog span[data-w]").forEach(s => s.style.width = s.dataset.w + "%"), 80);
}
const esqueleto = n => `<div class="filas">${Array.from({ length: n }, () => `<div class="esqueleto"></div>`).join("")}</div>`;
const vacio = (e, t) => `<div class="vacio"><div>${e}</div>${t}</div>`;

function chipsPeriodo(alCambiar) {
  const html = `<div class="chips" id="chipsP">${PERIODOS.map(([k, t]) => `<button class="chip ${k === claveActual ? "on" : ""}" data-k="${k}">${t}</button>`).join("")}
    <span class="rango">📅 <input type="date" id="pDesde"> a <input type="date" id="pHasta"></span></div>`;
  setTimeout(() => {
    document.querySelectorAll("#chipsP .chip").forEach(b => b.onclick = () => {
      claveActual = b.dataset.k; periodoActual = periodo(claveActual);
      document.querySelectorAll("#chipsP .chip").forEach(x => x.classList.toggle("on", x === b)); alCambiar();
    });
    const rango = () => {
      const a = $("#pDesde").value, b = $("#pHasta").value; if (!a || !b) return;
      const d = new Date(a + "T00:00"), h = masDias(new Date(b + "T00:00"), 1); if (h <= d) return;
      claveActual = "rango"; periodoActual = { desde: d, hasta: h, nombre: `Del ${fCorta(d)} al ${fCorta(new Date(b + "T00:00"))}` };
      document.querySelectorAll("#chipsP .chip").forEach(x => x.classList.remove("on")); alCambiar();
    };
    $("#pDesde").onchange = rango; $("#pHasta").onchange = rango;
  });
  return html;
}
const qVentas = (desde, hasta) => query(collection(db, "ventas"), where("fecha", ">=", Timestamp.fromDate(desde)), where("fecha", "<", Timestamp.fromDate(hasta)));
const ventaDe = d => { const x = d.data(); return { id: d.id, ...x, fecha: x.fecha?.toDate?.() || null, items: x.items || [], total: Number(x.total) || 0, costoTotal: Number(x.costoTotal) || 0 }; };
async function cargarVentas(p) { const s = await getDocs(qVentas(p.desde, p.hasta)); return s.docs.map(ventaDe).filter(v => !v.anulada).sort((a, b) => b.fecha - a.fecha); }

function exportar(nombre, columnas, filas, total) {
  const aoa = [[`LIAM · ${nombre}`], [periodoActual && nombre !== "Inventario" && nombre !== "Proveedores" && nombre !== "Usuarios" ? periodoActual.nombre : fHora(new Date())], [], columnas, ...filas];
  if (total) aoa.push(total);
  const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = columnas.map(c => ({ wch: Math.max(12, c.length + 4) }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, nombre.slice(0, 31));
  XLSX.writeFile(wb, `${nombre.replace(/\s+/g, "_")}_LIAM_${fCorta(new Date()).replace(/\//g, "-")}.xlsx`);
  aviso("Excel descargado");
}
const botonesExportar = () => `<div class="acciones"><button class="btn2" id="xls">📗 Excel</button><button class="btn2" onclick="window.print()">📄 PDF / Imprimir</button></div>`;

function tabla(cols, filas, total) {
  return `<div class="tabla-caja entra" style="--i:2"><table><thead><tr>${cols.map(c => `<th class="${c.n ? "n" : ""}">${c.t}</th>`).join("")}</tr></thead>
  <tbody>${filas.map(f => `<tr>${f.map((v, i) => `<td class="${cols[i].n ? "n" : ""}">${v}</td>`).join("")}</tr>`).join("")}</tbody>
  ${total ? `<tfoot><tr>${total.map((v, i) => `<td class="${cols[i].n ? "n" : ""}">${v}</td>`).join("")}</tr></tfoot>` : ""}</table></div>`;
}
function colores() {
  const s = getComputedStyle(document.documentElement);
  return { texto: s.getPropertyValue("--suave").trim(), linea: s.getPropertyValue("--linea").trim(), sup: s.getPropertyValue("--sup").trim() };
}

// ---------------- Vistas ----------------
const VISTAS = {
  inicio(v) {
    v.innerHTML = `<div class="hero entra"><div style="position:relative;z-index:1"><small>Hola, ${esc((yo.nombre || "").split(" ")[0])} · ventas de hoy</small><div class="num" id="hHoy">${q(0)}</div><small id="hHoyN">Cargando…</small></div>
      <div class="lado"><div><small>Este mes</small><b id="hMes">${q(0)}</b></div><div><small>Ventas del mes</small><b id="hMesN">0</b></div></div></div>
      <div class="grid g4" id="kpis">${esqueleto(1)}${esqueleto(1)}${esqueleto(1)}${esqueleto(1)}</div>
      <div class="grid g21" style="margin-top:16px">
        <div class="tarjeta entra" style="--i:5"><div class="tit"><h3>📊 Ventas de los últimos 7 días</h3><small>con tendencia</small></div><div class="lienzo"><canvas id="gSemana"></canvas></div></div>
        <div class="tarjeta entra" style="--i:6"><div class="tit"><h3>💳 Forma de pago</h3><small>este mes</small></div><div style="height:170px;position:relative"><canvas id="gPago"></canvas></div><div class="leyenda" id="lPago"></div></div>
      </div>
      <div class="grid g2" style="margin-top:16px">
        <div class="tarjeta entra" style="--i:7"><div class="tit"><h3>🏆 Más vendidos del mes</h3></div><div class="top" id="topV"></div></div>
        <div class="tarjeta entra" style="--i:8"><div class="tit"><h3>⚠️ Existencias bajas</h3><small id="nBajos"></small></div><div class="filas" id="bajos"></div></div>
      </div>`;
    const h = hoy0(), iniMes = new Date(h.getFullYear(), h.getMonth(), 1), ini7 = masDias(h, -6);
    const desde = iniMes < ini7 ? iniMes : ini7;
    const quitar = onSnapshot(qVentas(desde, masDias(h, 1)), s => {
      const todas = s.docs.map(ventaDe).filter(x => !x.anulada);
      const deHoy = todas.filter(x => x.fecha >= h), delMes = todas.filter(x => x.fecha >= iniMes);
      const tHoy = deHoy.reduce((a, x) => a + x.total, 0), tMes = delMes.reduce((a, x) => a + x.total, 0);
      const gMes = delMes.reduce((a, x) => a + x.total - x.costoTotal, 0);
      $("#hHoy").dataset.contar = tHoy; $("#hHoy").dataset.fmt = "q"; $("#hHoyN").textContent = `${deHoy.length} venta${deHoy.length === 1 ? "" : "s"} hoy`;
      $("#hMes").textContent = q(tMes); $("#hMesN").textContent = delMes.length;
      const bajos = productos.filter(p => (Number(p.existencia) || 0) <= (Number(p.minimo) || 0));
      const prom = deHoy.length ? tHoy / deHoy.length : 0;
      $("#kpis").innerHTML =
        kpi(1, "🧾", "real", "Ventas de hoy", { n: deHoy.length, f: "n" }) +
        kpi(2, "🛒", "vio", "Promedio por venta hoy", { n: prom, f: "q" }) +
        (esAdmin() ? kpi(3, "💰", "verde", "Ganancia del mes", { n: gMes, f: "q" }, `<em class="sube">${pct(tMes ? gMes / (tMes - gMes || 1) * 100 : 0)} sobre el costo</em>`)
          : kpi(3, "🏷️", "rojo", "Productos", { n: productos.length, f: "n" })) +
        kpi(4, "⚠️", "rojo", "Bajo el mínimo", { n: bajos.length, f: "n" }, `<em class="baja">${bajos.filter(p => (Number(p.existencia) || 0) <= 0).length} agotados</em>`);
      contar(v);
      // semana
      const dias = Array.from({ length: 7 }, (_, i) => masDias(h, i - 6));
      const totDia = dias.map(d => todas.filter(x => x.fecha >= d && x.fecha < masDias(d, 1)).reduce((a, x) => a + x.total, 0));
      const nombres = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
      graficas.forEach(g => g.destroy()); graficas = [];
      const C = colores(), ctx = $("#gSemana").getContext("2d");
      const grad = ctx.createLinearGradient(0, 0, 0, 260); grad.addColorStop(0, HEX.cielo); grad.addColorStop(1, HEX.real);
      graficas.push(new Chart(ctx, {
        data: { labels: dias.map(d => `${nombres[d.getDay()]} ${d.getDate()}`), datasets: [
          { type: "bar", data: totDia, backgroundColor: grad, borderRadius: 10, maxBarThickness: 46, order: 2 },
          { type: "line", data: totDia.map((_, i, a) => a.slice(Math.max(0, i - 2), i + 1).reduce((x, y) => x + y, 0) / Math.min(i + 1, 3)), borderColor: HEX.oro, borderWidth: 3, pointRadius: 4, pointBackgroundColor: HEX.oro, tension: .4, order: 1 }] },
        options: { maintainAspectRatio: false, animation: { duration: 1200, easing: "easeOutQuart" }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => q(c.parsed.y) } } },
          scales: { x: { grid: { display: false }, ticks: { color: C.texto } }, y: { grid: { color: C.linea }, ticks: { color: C.texto, callback: x => "Q " + cant(x) } } } }
      }));
      // forma de pago
      const porPago = {}; delMes.forEach(x => porPago[x.formaPago || "Sin indicar"] = (porPago[x.formaPago || "Sin indicar"] || 0) + x.total);
      const pares = Object.entries(porPago).sort((a, b) => b[1] - a[1]);
      const cols = [HEX.verde, HEX.real, HEX.vio, HEX.oro, HEX.rojo, HEX.teal];
      graficas.push(new Chart($("#gPago"), { type: "doughnut", data: { labels: pares.map(p => p[0]), datasets: [{ data: pares.map(p => p[1]), backgroundColor: cols, borderWidth: 3, borderColor: C.sup, hoverOffset: 10 }] },
        options: { maintainAspectRatio: false, cutout: "68%", animation: { animateRotate: true, duration: 1300 }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${c.label}: ${q(c.parsed)}` } } } } }));
      $("#lPago").innerHTML = pares.length ? pares.map((p, i) => `<div><i style="background:${cols[i % cols.length]}"></i>${PAGO[p[0]]?.[0] || "•"} ${esc(p[0])}<b>${q(p[1])}</b></div>`).join("") : vacio("💳", "Sin ventas este mes");
      // más vendidos
      const porProd = {}; delMes.forEach(x => x.items.forEach(it => { porProd[it.nombre] = (porProd[it.nombre] || 0) + (Number(it.cantidad) || 0) * (Number(it.precio) || 0); }));
      const top = Object.entries(porProd).sort((a, b) => b[1] - a[1]).slice(0, 5), max = top[0]?.[1] || 1;
      $("#topV").innerHTML = top.length ? top.map(([n, t]) => `<div><div class="t1"><span>${esc(n)}</span><span>${q(t)}</span></div><div class="barra-prog"><span data-w="${t / max * 100}"></span></div></div>`).join("") : vacio("🏆", "Aún no hay ventas este mes");
      // bajos
      $("#nBajos").textContent = `${bajos.length} producto${bajos.length === 1 ? "" : "s"}`;
      $("#bajos").innerHTML = bajos.length ? bajos.slice(0, 6).map(p => filaProducto(p)).join("") : vacio("✅", "Todo el inventario está sobre el mínimo");
      contar(v);
    }, () => aviso("No se pudieron cargar las ventas"));
    quitarVista.push(quitar);
  },

  ventas(v) {
    v.innerHTML = chipsPeriodo(() => cargar()) + `<div id="cuerpo">${esqueleto(5)}</div>`;
    const cargar = async () => {
      $("#cuerpo").innerHTML = esqueleto(5);
      const s = await getDocs(qVentas(periodoActual.desde, periodoActual.hasta)).catch(() => null);
      if (!s) return ($("#cuerpo").innerHTML = vacio("⚠️", "No se pudieron cargar las ventas"));
      const todas = s.docs.map(ventaDe).sort((a, b) => b.fecha - a.fecha), validas = todas.filter(x => !x.anulada);
      const total = validas.reduce((a, x) => a + x.total, 0);
      $("#cuerpo").innerHTML = `<div class="hero entra"><div style="position:relative;z-index:1"><small>${esc(periodoActual.nombre)}</small><div class="num" data-contar="${total}" data-fmt="q">${q(0)}</div><small>Total vendido</small></div>
        <div class="lado"><div><small>Ventas</small><b>${validas.length}</b></div><div><small>Promedio</small><b>${q(validas.length ? total / validas.length : 0)}</b></div>${esAdmin() ? `<div><small>Ganancia</small><b>${q(validas.reduce((a, x) => a + x.total - x.costoTotal, 0))}</b></div>` : ""}</div></div>
        <div class="tit"><h3>${todas.length} venta${todas.length === 1 ? "" : "s"}</h3>${botonesExportar()}</div>
        <div class="filas">${todas.length ? todas.map((x, i) => { const [e, c] = x.anulada ? ["⛔", "var(--rojo)"] : (PAGO[x.formaPago] || ["🧾", "var(--real)"]);
          return `<div class="fila toca entra" style="--i:${Math.min(i, 14)}" data-id="${x.id}"><span class="ico grande" style="--c:${c}">${e}</span>
          <div class="tx"><b>Venta · ${x.items.length} producto${x.items.length === 1 ? "" : "s"}</b><small>${fHora(x.fecha)} · ${esc(x.usuarioNombre)}</small></div>
          <div class="der"><b style="${x.anulada ? "color:var(--suave);text-decoration:line-through" : ""}">${q(x.total)}</b><span class="pill" style="--c:${c}">${x.anulada ? "Anulada" : esc(x.formaPago || "—")}</span></div></div>`; }).join("") : vacio("🧾", "No hay ventas en este periodo")}</div>`;
      contar(v);
      v.querySelectorAll(".fila[data-id]").forEach(f => f.onclick = () => detalleVenta(todas.find(x => x.id === f.dataset.id)));
      $("#xls").onclick = () => exportar("Ventas", ["Fecha", "Vendedor", "Forma de pago", "Productos", "Total", "Estado"],
        todas.map(x => [fHora(x.fecha), x.usuarioNombre, x.formaPago, x.items.map(i => `${cant(i.cantidad)} x ${i.nombre}`).join(", "), x.total, x.anulada ? "Anulada" : "Válida"]), ["TOTAL", "", "", "", total, ""]);
    };
    cargar();
  },

  precios(v, refresco) {
    const filtro = refresco ? ($("#txtBuscar")?.value || "") : "";
    const cat = refresco ? (v.dataset.cat || "") : "";
    const cats = [...new Set(productos.map(p => p.categoria).filter(Boolean))].sort();
    v.dataset.cat = cat;
    v.innerHTML = `<label class="buscar"><span>🔍</span><input id="txtBuscar" placeholder="Buscar producto, código o marca…" value="${esc(filtro)}"></label>
      <div class="chips">${["", ...cats].map(c => `<button class="chip ${c === cat ? "on" : ""}" data-c="${esc(c)}">${esc(c || "Todos")}</button>`).join("")}</div><div id="lista"></div>`;
    const pintar = () => {
      const t = $("#txtBuscar").value.trim().toLowerCase(), c = v.dataset.cat;
      const lista = productos.filter(p => (!c || p.categoria === c) && (!t || [p.nombre, p.codigo, p.marca, p.categoria].some(x => (x || "").toLowerCase().includes(t))));
      $("#lista").innerHTML = lista.length ? `<div class="filas">${lista.slice(0, 200).map((p, i) => filaProducto(p, i)).join("")}</div>` : vacio("🔍", productos.length ? "No hay productos con esa búsqueda" : "Todavía no hay productos");
      $("#lista").querySelectorAll(".fila[data-id]").forEach(f => f.onclick = () => detalleProducto(productos.find(p => p.id === f.dataset.id)));
    };
    $("#txtBuscar").oninput = pintar;
    v.querySelectorAll(".chip").forEach(b => b.onclick = () => { v.dataset.cat = b.dataset.c; v.querySelectorAll(".chip").forEach(x => x.classList.toggle("on", x === b)); pintar(); });
    pintar();
    if (refresco) { const i = $("#txtBuscar"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  },

  inventario(v) {
    const lista = [...productos].sort((a, b) => (a.categoria || "").localeCompare(b.categoria || "") || (a.nombre || "").localeCompare(b.nombre || ""));
    const N = p => Math.max(0, Number(p.existencia) || 0);
    const unidades = lista.reduce((a, p) => a + N(p), 0), vCosto = lista.reduce((a, p) => a + N(p) * (Number(p.costo) || 0), 0), vPrecio = lista.reduce((a, p) => a + N(p) * (Number(p.precio) || 0), 0);
    const bajos = lista.filter(p => (Number(p.existencia) || 0) <= (Number(p.minimo) || 0));
    v.innerHTML = `<div class="grid g4">${kpi(0, "📦", "teal", "Productos", { n: lista.length, f: "n" })}${kpi(1, "🔢", "real", "Unidades en existencia", { n: unidades, f: "n" })}
      ${kpi(2, "💵", "real", "Valor al costo", { n: vCosto, f: "q" })}${kpi(3, "🏷️", "verde", "Valor a precio de venta", { n: vPrecio, f: "q" })}</div>
      <div class="tit" style="margin-top:22px"><h3>${bajos.length ? `⚠️ ${bajos.length} bajo el mínimo` : "✅ Todo sobre el mínimo"}</h3>${botonesExportar()}</div>
      ${lista.length ? tabla([{ t: "Código" }, { t: "Producto" }, { t: "Categoría" }, { t: "Existencia", n: 1 }, { t: "Mínimo", n: 1 }, { t: "Costo", n: 1 }, { t: "Precio", n: 1 }, { t: "Valor al costo", n: 1 }],
        lista.map(p => { const b = (Number(p.existencia) || 0) <= (Number(p.minimo) || 0);
          return [esc(p.codigo), `<b>${esc(p.nombre)}</b>`, esc(p.categoria), `<span class="pill" style="--c:${(Number(p.existencia) || 0) <= 0 ? "var(--rojo)" : b ? "var(--oro)" : "var(--verde)"}">${cant(p.existencia)}</span>`, cant(p.minimo), q(p.costo), q(p.precio), q(N(p) * (Number(p.costo) || 0))]; }),
        ["TOTAL", "", "", cant(unidades), "", "", "", q(vCosto)]) : vacio("📦", "Todavía no hay productos")}`;
    contar(v);
    $("#xls").onclick = () => exportar("Inventario", ["Código", "Producto", "Categoría", "Existencia", "Mínimo", "Costo", "Precio", "Valor al costo"],
      lista.map(p => [p.codigo, p.nombre, p.categoria, Number(p.existencia) || 0, Number(p.minimo) || 0, Number(p.costo) || 0, Number(p.precio) || 0, N(p) * (Number(p.costo) || 0)]), ["TOTAL", "", "", unidades, "", "", "", vCosto]);
  },

  entradas(v) {
    v.innerHTML = chipsPeriodo(() => cargar()) + `<div id="cuerpo">${esqueleto(4)}</div>`;
    const cargar = async () => {
      $("#cuerpo").innerHTML = esqueleto(4);
      const s = await getDocs(query(collection(db, "movimientos"), where("fecha", ">=", Timestamp.fromDate(periodoActual.desde)), where("fecha", "<", Timestamp.fromDate(periodoActual.hasta)))).catch(() => null);
      if (!s) return ($("#cuerpo").innerHTML = vacio("⚠️", "No se pudieron cargar las entradas"));
      const lista = s.docs.map(d => ({ ...d.data(), fecha: d.data().fecha?.toDate?.() })).filter(m => m.tipo === "entrada").sort((a, b) => b.fecha - a.fecha);
      const uni = lista.reduce((a, m) => a + (Number(m.cantidad) || 0), 0), tot = lista.reduce((a, m) => a + (Number(m.cantidad) || 0) * (Number(m.costo) || 0), 0);
      const provs = new Set(lista.map(m => m.proveedor).filter(Boolean)).size;
      $("#cuerpo").innerHTML = `<div class="grid g4">${kpi(0, "⬇️", "verde", "Entradas registradas", { n: lista.length, f: "n" })}${kpi(1, "🔢", "real", "Unidades que entraron", { n: uni, f: "n" })}
        ${kpi(2, "💵", "real", "Total invertido", { n: tot, f: "q" })}${kpi(3, "🏪", "teal", "Proveedores", { n: provs, f: "n" })}</div>
        <div class="tit" style="margin-top:22px"><h3>${esc(periodoActual.nombre)}</h3>${botonesExportar()}</div>
        ${lista.length ? tabla([{ t: "Fecha" }, { t: "Producto" }, { t: "Cantidad", n: 1 }, { t: "Costo u.", n: 1 }, { t: "Total", n: 1 }, { t: "Proveedor" }, { t: "Registró" }],
          lista.map(m => [fHora(m.fecha), `<b>${esc(m.nombre)}</b>${m.nuevo ? ' <span class="pill" style="--c:var(--oro)">nuevo</span>' : ""}`, cant(m.cantidad), q(m.costo), q((Number(m.cantidad) || 0) * (Number(m.costo) || 0)), esc(m.proveedor), esc(m.usuario)]),
          ["TOTAL", "", cant(uni), "", q(tot), "", ""]) : vacio("⬇️", "No hubo entradas en este periodo")}`;
      contar(v);
      $("#xls").onclick = () => exportar("Entradas", ["Fecha", "Producto", "Cantidad", "Costo u.", "Total", "Proveedor", "Registró"],
        lista.map(m => [fHora(m.fecha), m.nombre, Number(m.cantidad) || 0, Number(m.costo) || 0, (Number(m.cantidad) || 0) * (Number(m.costo) || 0), m.proveedor, m.usuario]), ["TOTAL", "", uni, "", tot, "", ""]);
    };
    cargar();
  },

  salidas(v) { reporteVentas(v, "salidas"); },
  ganancia(v) { reporteVentas(v, "ganancia"); },
  vendedores(v) { reporteVentas(v, "vendedores"); },

  async proveedores(v) {
    v.innerHTML = esqueleto(4);
    const s = await getDocs(collection(db, "proveedores")).catch(() => null);
    const lista = s ? s.docs.map(d => d.data()).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "")) : [];
    v.innerHTML = lista.length ? `<div class="grid g3">${lista.map((p, i) => `<div class="tarjeta mueve entra" style="--i:${i}">
      <div style="display:flex;gap:12px;align-items:center"><span class="ini" style="background:${colorDe(p.nombre)}">${esc((p.nombre || "?").slice(0, 2).toUpperCase())}</span><div><b>${esc(p.nombre)}</b><br><small style="color:var(--suave)">${esc(p.contacto || "Sin contacto")}</small></div></div>
      ${p.surte ? `<p style="margin-top:12px;font-size:13.5px">📦 ${esc(p.surte)}</p>` : ""}
      ${p.telefono ? `<a class="btn2" style="margin-top:12px;text-decoration:none" href="tel:${esc(p.telefono)}">📞 ${esc(p.telefono)}</a>` : ""}</div>`).join("")}</div>` : vacio("🏪", "Todavía no hay proveedores");
  },

  async usuarios(v) {
    v.innerHTML = esqueleto(3);
    const s = await getDocs(collection(db, "users")).catch(() => null);
    const lista = s ? s.docs.map(d => d.data()) : [];
    const orden = { soporte: 0, master: 1, admin: 2, empleado: 3 };
    lista.sort((a, b) => (orden[a.rol] ?? 9) - (orden[b.rol] ?? 9) || (a.nombre || "").localeCompare(b.nombre || ""));
    v.innerHTML = `<p style="color:var(--suave);font-size:13px;margin-bottom:12px">Los usuarios se agregan y cambian desde la app. Aquí solo se consultan.</p><div class="filas">${lista.map((u, i) => `<div class="fila entra" style="--i:${i}">
      <span class="ini" style="background:${u.rol === "soporte" ? "var(--oro)" : colorDe(u.nombre)}">${esc((u.nombre || "?").charAt(0).toUpperCase())}</span>
      <div class="tx"><b>${esc(u.nombre)}</b><small>Usuario: ${esc(u.usuario)}</small></div>
      <div class="der"><b style="font-size:13.5px">${ROLES[u.rol] || "Empleado"}</b><span class="pill" style="--c:${u.activo === false ? "var(--rojo)" : "var(--verde)"}">${u.activo === false ? "Inactivo" : "Activo"}</span></div></div>`).join("")}</div>`;
  },
};

function filaProducto(p, i = 0) {
  const e = Number(p.existencia) || 0, b = e <= (Number(p.minimo) || 0);
  const [t, c] = e <= 0 ? ["Agotado", "var(--rojo)"] : b ? [`Quedan ${cant(e)}`, "var(--oro)"] : [`Hay ${cant(e)}`, "var(--verde)"];
  return `<div class="fila toca entra" style="--i:${Math.min(i, 14)}" data-id="${p.id}"><span class="ini" style="background:${colorDe(p.categoria || p.nombre)}">${esc(iniciales(p))}</span>
    <div class="tx"><b>${esc(p.nombre)}</b><small>${esc([p.codigo, p.marca].filter(Boolean).join(" · "))}</small></div>
    <div class="der"><b>${q(p.precio)}</b><span class="pill" style="--c:${c}">${t}</span></div></div>`;
}

function detalleProducto(p) {
  if (!p) return;
  const costo = Number(p.costo) || 0, precio = Number(p.precio) || 0, e = Number(p.existencia) || 0;
  ventana(`<div class="modal-cab"><span class="ini" style="background:${colorDe(p.categoria || p.nombre)}">${esc(iniciales(p))}</span><div><h3>${esc(p.nombre)}</h3><small>${esc([p.codigo, p.marca, p.categoria].filter(Boolean).join(" · "))}</small></div></div>
    <div class="dato total"><span>Precio de venta</span><b>${q(precio)}</b></div>
    <div class="dato"><span>Existencia</span><b style="color:${e <= 0 ? "var(--rojo)" : e <= (Number(p.minimo) || 0) ? "var(--oro)" : "var(--verde)"}">${cant(e)} ${esc((p.unidad || "").toLowerCase())}</b></div>
    <div class="dato"><span>Mínimo</span><b>${cant(p.minimo)}</b></div>
    ${esAdmin() ? `<div class="dato"><span>Costo</span><b>${q(costo)}</b></div><div class="dato"><span>Ganancia por unidad</span><b style="color:var(--verde)">${q(precio - costo)} · ${pct(margenDe(costo, precio))}</b></div>` : ""}
    ${p.proveedor ? `<div class="dato"><span>Proveedor</span><b>${esc(p.proveedor)}</b></div>` : ""}`);
}

function detalleVenta(x) {
  if (!x) return;
  const [e, c] = x.anulada ? ["⛔", "var(--rojo)"] : (PAGO[x.formaPago] || ["🧾", "var(--real)"]);
  ventana(`<div class="modal-cab"><span class="ico grande" style="--c:${c}">${e}</span><div><h3>Detalle de venta</h3><small>${fHora(x.fecha)} · ${esc(x.usuarioNombre)}</small></div></div>
    ${x.anulada ? `<div class="pill" style="--c:var(--rojo);display:block;text-align:center;padding:10px;border-radius:12px;margin-bottom:8px">Esta venta fue anulada</div>` : ""}
    ${x.items.map(i => `<div class="dato"><span>${cant(i.cantidad)} × ${esc(i.nombre)}</span><b>${q((Number(i.cantidad) || 0) * (Number(i.precio) || 0))}</b></div>`).join("")}
    <div class="dato total"><span>Total</span><b>${q(x.total)}</b></div>
    <div class="dato"><span>Forma de pago</span><b>${esc(x.formaPago || "Sin indicar")}</b></div>
    ${esAdmin() ? `<div class="dato"><span>Ganancia</span><b style="color:var(--verde)">${q(x.total - x.costoTotal)}</b></div>` : ""}`);
}

function reporteVentas(v, tipo) {
  v.innerHTML = chipsPeriodo(() => cargar()) + `<div id="cuerpo">${esqueleto(4)}</div>`;
  const cargar = async () => {
    $("#cuerpo").innerHTML = esqueleto(4);
    let ventas;
    try { ventas = await cargarVentas(periodoActual); } catch { return ($("#cuerpo").innerHTML = vacio("⚠️", "No se pudieron cargar las ventas")); }
    const items = ventas.flatMap(x => x.items.map(i => ({ ...i, cantidad: Number(i.cantidad) || 0, precio: Number(i.precio) || 0, costo: Number(i.costo) || 0, fecha: x.fecha, vendedor: x.usuarioNombre })));
    let html = "", xls;
    if (tipo === "salidas") {
      const uni = items.reduce((a, i) => a + i.cantidad, 0), tot = items.reduce((a, i) => a + i.cantidad * i.precio, 0);
      html = `<div class="grid g4">${kpi(0, "⬆️", "rojo", "Unidades que salieron", { n: uni, f: "n" })}${kpi(1, "🏷️", "oro", "Productos distintos", { n: new Set(items.map(i => i.nombre)).size, f: "n" })}
        ${kpi(2, "💵", "real", "Total vendido", { n: tot, f: "q" })}${kpi(3, "🧾", "vio", "Ventas", { n: ventas.length, f: "n" })}</div>
        <div class="tit" style="margin-top:22px"><h3>${esc(periodoActual.nombre)}</h3>${botonesExportar()}</div>
        ${items.length ? tabla([{ t: "Fecha" }, { t: "Producto" }, { t: "Cantidad", n: 1 }, { t: "Precio", n: 1 }, { t: "Subtotal", n: 1 }, { t: "Vendió" }],
          items.map(i => [fHora(i.fecha), `<b>${esc(i.nombre)}</b>`, cant(i.cantidad), q(i.precio), q(i.cantidad * i.precio), esc(i.vendedor)]), ["TOTAL", "", cant(uni), "", q(tot), ""]) : vacio("⬆️", "No hubo salidas en este periodo")}`;
      xls = () => exportar("Salidas", ["Fecha", "Producto", "Cantidad", "Precio", "Subtotal", "Vendió"], items.map(i => [fHora(i.fecha), i.nombre, i.cantidad, i.precio, i.cantidad * i.precio, i.vendedor]), ["TOTAL", "", uni, "", tot, ""]);
    } else if (tipo === "ganancia") {
      const g = {}; items.forEach(i => { const x = g[i.nombre] ||= { n: i.nombre, c: 0, v: 0, k: 0 }; x.c += i.cantidad; x.v += i.cantidad * i.precio; x.k += i.cantidad * i.costo; });
      const filas = Object.values(g).sort((a, b) => (b.v - b.k) - (a.v - a.k));
      const V = filas.reduce((a, f) => a + f.v, 0), K = filas.reduce((a, f) => a + f.k, 0), max = Math.max(1, ...filas.map(f => f.v - f.k));
      html = `<div class="grid g4">${kpi(0, "💵", "real", "Total vendido", { n: V, f: "q" })}${kpi(1, "🧮", "oro", "Costo de lo vendido", { n: K, f: "q" })}
        ${kpi(2, "💰", "verde", "Ganancia", { n: V - K, f: "q" })}${kpi(3, "📈", "verde", "Ganancia sobre el costo", { n: margenDe(K, V), f: "p" })}</div>
        <div class="tit" style="margin-top:22px"><h3>${esc(periodoActual.nombre)}</h3>${botonesExportar()}</div>
        ${filas.length ? tabla([{ t: "Producto" }, { t: "Cantidad", n: 1 }, { t: "Vendido", n: 1 }, { t: "Costo", n: 1 }, { t: "Ganancia", n: 1 }, { t: "% s/costo", n: 1 }, { t: "" }],
          filas.map(f => [`<b>${esc(f.n)}</b>`, cant(f.c), q(f.v), q(f.k), `<b style="color:var(--verde)">${q(f.v - f.k)}</b>`, pct(margenDe(f.k, f.v)), `<div class="barra-prog" style="width:120px;margin:0"><span data-w="${Math.max(0, (f.v - f.k) / max * 100)}"></span></div>`]),
          ["TOTAL", "", q(V), q(K), q(V - K), pct(margenDe(K, V)), ""]) : vacio("💰", "No hubo ventas en este periodo")}`;
      xls = () => exportar("Ganancia por producto", ["Producto", "Cantidad", "Vendido", "Costo", "Ganancia", "% s/costo"], filas.map(f => [f.n, f.c, f.v, f.k, f.v - f.k, Math.round(margenDe(f.k, f.v) * 10) / 10]), ["TOTAL", "", V, K, V - K, Math.round(margenDe(K, V) * 10) / 10]);
    } else {
      const g = {}; ventas.forEach(x => { const k = x.usuarioNombre || "Sin nombre"; const y = g[k] ||= { n: k, c: 0, t: 0, ga: 0 }; y.c++; y.t += x.total; y.ga += x.total - x.costoTotal; });
      const filas = Object.values(g).sort((a, b) => b.t - a.t), T = filas.reduce((a, f) => a + f.t, 0);
      html = `<div class="grid g4">${kpi(0, "👥", "vio", "Vendedores", { n: filas.length, f: "n" })}${kpi(1, "🧾", "real", "Ventas", { n: ventas.length, f: "n" })}
        ${kpi(2, "💵", "verde", "Total vendido", { n: T, f: "q" })}<div class="tarjeta mueve entra kpi" style="--i:3"><span class="ico grande" style="--c:var(--oro)">🏆</span><div><small>Quien más vendió</small><div class="num" style="font-size:20px">${esc(filas[0]?.n || "—")}</div></div></div></div>
        <div class="tit" style="margin-top:22px"><h3>${esc(periodoActual.nombre)}</h3>${botonesExportar()}</div>
        <div class="grid g2">${filas.map((f, i) => `<div class="tarjeta mueve entra" style="--i:${i + 4}"><div style="display:flex;gap:12px;align-items:center"><span class="ini" style="background:${colorDe(f.n)}">${esc(f.n.charAt(0).toUpperCase())}</span>
          <div style="flex:1"><b>${esc(f.n)}</b><br><small style="color:var(--suave)">${f.c} venta${f.c === 1 ? "" : "s"} · promedio ${q(f.t / f.c)}</small></div><div style="text-align:right"><b class="num" style="color:var(--real)">${q(f.t)}</b>${esAdmin() ? `<br><small style="color:var(--verde);font-weight:700">ganancia ${q(f.ga)}</small>` : ""}</div></div>
          <div class="barra-prog" style="margin-top:12px"><span data-w="${T ? f.t / T * 100 : 0}"></span></div><small style="color:var(--suave)">${pct(T ? f.t / T * 100 : 0)} del total</small></div>`).join("") || vacio("👤", "No hubo ventas en este periodo")}</div>`;
      xls = () => exportar("Ventas por vendedor", ["Vendedor", "Ventas", "Total", "Ganancia", "Promedio"], filas.map(f => [f.n, f.c, f.t, f.ga, f.t / f.c]), ["TOTAL", ventas.length, T, filas.reduce((a, f) => a + f.ga, 0), ventas.length ? T / ventas.length : 0]);
    }
    $("#cuerpo").innerHTML = html;
    contar(v);
    $("#xls").onclick = xls;
  };
  cargar();
}
