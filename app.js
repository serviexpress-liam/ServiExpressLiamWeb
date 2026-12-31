// Centro de Servicios Liam · Panel web de consulta (solo lectura)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, query, where, getDocs, onSnapshot, doc, getDoc, Timestamp, writeBatch } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./config.js";

const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
// Memoria local: lo ya visto aparece al instante y luego se actualiza solo
let db;
try { db = initializeFirestore(fb, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
catch { db = getFirestore(fb); }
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
// Margen sobre la venta: (precio − costo) ÷ precio
const margenDe = (costo, precio) => precio > 0 && costo > 0 ? (precio - costo) / costo * 100 : 0;
const kmTx = k => { const d = String(k || "").replace(/\D/g, ""); return d ? Number(d).toLocaleString("en-US") : String(k || ""); };
const esDueno = () => yo && ["master", "soporte"].includes(yo.rol);
const ROLES = { soporte: "Soporte técnico", master: "Dueño (máster)", admin: "Administrador", empleado: "Empleado" };
const COLORES = ["var(--real)", "var(--oro)", "var(--rojo)", "var(--teal)", "var(--vio)", "var(--verde)"];
const HEX = { real: "#1E3A5F", oro: "#D9A441", rojo: "#D7191F", teal: "#0E7490", vio: "#7C3AED", verde: "#15803D", cielo: "#9CA3AF" };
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
  { id: "reportes", sec: "ADMINISTRACIÓN", t: "Centro de reportes", e: "🗂️", c: "real", admin: true, sub: "Elija el reporte, el periodo y el formato" },
  { id: "inventario", sec: "ADMINISTRACIÓN", t: "Inventario", e: "📦", c: "teal", admin: true, sub: "Existencias, mínimos y valor al costo" },
  { id: "entradas", sec: "ADMINISTRACIÓN", t: "Entradas", e: "⬇️", c: "verde", admin: true, sub: "Mercadería que entró, con costo y proveedor" },
  { id: "salidas", sec: "ADMINISTRACIÓN", t: "Salidas", e: "⬆️", c: "rojo", admin: true, sub: "Productos que salieron por ventas" },
  { id: "ganancia", sec: "ADMINISTRACIÓN", t: "Ganancia por producto", e: "💰", c: "oro", admin: true, sub: "Cuánto deja cada producto" },
  { id: "vendedores", sec: "ADMINISTRACIÓN", t: "Ventas por vendedor", e: "👤", c: "oro", admin: true, sub: "Quién vendió y cuánto" },
  { id: "facturas", sec: "ADMINISTRACIÓN", t: "Facturas de compra", e: "📑", c: "verde", admin: true, sub: "Compras ingresadas con factura" },
  { id: "porconseguir", sec: "PRINCIPAL", t: "Por conseguir", e: "🔎", c: "teal", sub: "Productos que piden y no hay" },
  { id: "proveedores", sec: "ADMINISTRACIÓN", t: "Proveedores", e: "🏪", c: "teal", admin: true, sub: "Contactos y qué surten" },
  { id: "usuarios", sec: "ADMINISTRACIÓN", t: "Usuarios", e: "👥", c: "vio", admin: true, sub: "Quién usa la app y con qué rol" },
  // Taller
  { id: "t_ordenes", area: "taller", sec: "TALLER", t: "Órdenes del taller", e: "📋", c: "real", sub: "Toque una orden para ver el detalle" },
  { id: "t_servicios", area: "taller", sec: "TALLER", t: "Catálogo de servicios", e: "🛠️", c: "teal", sub: "Precios por defecto de cada servicio" },
  { id: "t_reportes", area: "taller", sec: "TALLER", t: "Reportes del taller", e: "📊", c: "real", admin: true, sub: "Elija el reporte, el periodo y el formato" },
  // Carwash
  { id: "c_inventario", area: "carwash", sec: "CARWASH", t: "Inventario del carwash", e: "📦", c: "teal", sub: "Insumos aparte de la aceitera" },
  { id: "c_movimientos", area: "carwash", sec: "CARWASH", t: "Movimientos", e: "🧾", c: "real", sub: "Entradas y uso de insumos" },
  { id: "c_bajos", area: "carwash", sec: "CARWASH", t: "Bajo el mínimo", e: "⚠️", c: "rojo", sub: "Insumos que hay que comprar" },
  { id: "c_reportes", area: "carwash", sec: "CARWASH", t: "Reportes del carwash", e: "📊", c: "real", admin: true, sub: "Elija el reporte, el periodo y el formato" },
  { id: "vista_informe", area: "oculto", t: "Reporte", e: "📊", c: "real", sub: "" },
];
const AREAS = [["aceitera", "🏪", "Aceitera"], ["taller", "🔧", "Taller"], ["carwash", "💧", "Carwash"]];
let areaActual = (() => { try { return localStorage.getItem("liam_area") || "aceitera"; } catch { return "aceitera"; } })();
const areaDe = m => m.area || "aceitera";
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
  <a class="wa" href="https://wa.me/${WHATSAPP}?text=${encodeURIComponent("Hola, necesito ayuda con el panel de Centro de Servicios Liam")}" target="_blank" rel="noopener">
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
// Tocar el nombre de arriba a la derecha: opciones de la cuenta
document.querySelector(".yo").onclick = () => {
  ventana(`<div class="modal-cab"><span class="ico grande" style="--c:var(--oro)">👤</span><div><h3>${esc(yo?.nombre || "")}</h3><small>${esc(ROLES[yo?.rol] || "")}</small></div></div>
    <button class="item-menu" id="yoTema"><span class="ico">🌓</span><span>Cambiar tema claro / oscuro</span></button>
    <button class="item-menu" id="yoSoporte"><span class="ico" style="--c:var(--verde)">💬</span><span>Soporte técnico</span></button>
    <button class="item-menu" id="yoSalir"><span class="ico" style="--c:var(--rojo)">🚪</span><span style="color:var(--rojo)">Cerrar sesión</span></button>`);
  $("#yoTema").onclick = () => { cerrarVentana(); $("#btnTema").click(); };
  $("#yoSoporte").onclick = () => { cerrarVentana(); $("#btnSoporte").click(); };
  $("#yoSalir").onclick = () => { cerrarVentana(); signOut(auth); };
};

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
  // Precarga en segundo plano: abre la conexión y llena la memoria local
  ["por_conseguir", "proveedores", "users", "servicios", "carwash"].forEach(c => getDocs(collection(db, c)).catch(() => {}));
  quitarCarga();
  mostrar(areaActual === "aceitera" ? "inicio" : MODULOS.find(m => areaDe(m) === areaActual).id);
});
function quitarCarga() { setTimeout(() => $("#carga").classList.add("fuera"), 500); }

// ---------------- Menú ----------------
function armarMenu() {
  let html = `<div class="sec-menu">ÁREA</div><div class="areas-seg">${AREAS.map(([k, e, t]) => `<button data-area="${k}" class="${k === areaActual ? "on" : ""}"><span>${e}</span>${t}</button>`).join("")}</div>`, sec = "";
  MODULOS.filter(m => (!m.admin || esAdmin()) && areaDe(m) === areaActual).forEach(m => {
    if (m.sec !== sec) { sec = m.sec; html += `<div class="sec-menu">${sec}</div>`; }
    html += `<button class="item-menu" data-id="${m.id}"><span class="ico" style="--c:var(--${m.c})">${m.e}</span><span>${m.t}</span></button>`;
  });
  $("#nav").innerHTML = html;
  $("#nav").querySelectorAll(".item-menu").forEach(b => b.onclick = () => { mostrar(b.dataset.id); cerrarMenu(); });
  $("#nav").querySelectorAll("[data-area]").forEach(b => b.onclick = () => {
    areaActual = b.dataset.area; try { localStorage.setItem("liam_area", areaActual); } catch {}
    armarMenu(); mostrar(MODULOS.find(m => areaDe(m) === areaActual && (!m.admin || esAdmin())).id);
  });
}
$("#btnMenu").onclick = () => { $("#menu").classList.add("abierto"); $("#velo").classList.add("ver"); };
$("#velo").onclick = cerrarMenu;
function cerrarMenu() { $("#menu").classList.remove("abierto"); $("#velo").classList.remove("ver"); }

function limpiar() { quitarVista.forEach(f => f()); quitarVista = []; graficas.forEach(g => g.destroy()); graficas = []; }

function mostrar(id, refresco = false) {
  const m = MODULOS.find(x => x.id === id) || MODULOS[0];
  if (m.admin && !esAdmin()) return mostrar("inicio");
  if (areaDe(m) !== "oculto" && areaDe(m) !== areaActual) { areaActual = areaDe(m); try { localStorage.setItem("liam_area", areaActual); } catch {} armarMenu(); }
  if (!refresco || id !== actual) limpiar();
  actual = m.id;
  document.querySelectorAll(".item-menu[data-id]").forEach(b => b.classList.toggle("on", b.dataset.id === m.id));
  $("#titulo").textContent = m.t; $("#subtitulo").textContent = m.sub;
  document.querySelector(".vivo").style.visibility = ["inicio", "precios", "inventario", "t_ordenes", "c_inventario", "c_bajos"].includes(m.id) ? "visible" : "hidden";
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
// Lee una colección completa: primero de la memoria local (al instante) y luego del servidor
function escuchar(nombre, pintar, error) {
  quitarVista.push(onSnapshot(collection(db, nombre), pintar, () => error?.()));
}
const vacio = (e, t) => `<div class="vacio"><div>${e}</div>${t}</div>`;

function chipsPeriodo(alCambiar) {
  const html = `<div class="chips" id="chipsP">${PERIODOS.map(([k, t]) => `<button class="chip ${k === claveActual ? "on" : ""}" data-k="${k}">${t}</button>`).join("")}
    <span class="rango">📅 <input type="date" id="pDesde"> a <input type="date" id="pHasta"></span></div>`;
  // Muestra en los cuadros de fecha el periodo elegido
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const ponerFechas = () => { const a = $("#pDesde"), b = $("#pHasta"); if (!a || !b || !periodoActual) return;
    a.value = iso(periodoActual.desde); b.value = iso(masDias(periodoActual.hasta, -1)); };
  setTimeout(() => {
    ponerFechas();
    document.querySelectorAll("#chipsP .chip").forEach(b => b.onclick = () => {
      claveActual = b.dataset.k; periodoActual = periodo(claveActual); ponerFechas();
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

const botonesExportar = tipo => `<div class="acciones"><button class="btn2" data-desc="xlsx" data-tipo="${tipo}">📗 Excel</button><button class="btn2" data-desc="pdf" data-tipo="${tipo}">📄 PDF</button></div>`;
document.addEventListener("click", e => { const b = e.target.closest("[data-desc]"); if (b) descargar(b.dataset.tipo, b.dataset.desc, periodoActual); });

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
        (esAdmin() ? kpi(3, "💰", "verde", "Ganancia del mes", { n: gMes, f: "q" }, `<em class="sube">${pct(tMes - gMes > 0 ? gMes / (tMes - gMes) * 100 : 0)} de ganancia</em>`)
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
        <div class="tit"><h3>${todas.length} venta${todas.length === 1 ? "" : "s"}</h3>${botonesExportar("ventas")}</div>
        ${todas.length ? listaVentasPorDia(todas) : vacio("🧾", "No hay ventas en este periodo")}`;
      contar(v);
      v.querySelectorAll(".venta-card").forEach(card => {
        const x = todas.find(y => y.id === card.dataset.id);
        card.querySelector(".venta-fila").onclick = () => card.classList.toggle("abierta");
        card.querySelector("[data-ver]").onclick = () => detalleVenta(x);
        card.querySelector("[data-pdf]").onclick = () => pdfVenta(x, Number(card.dataset.n));
      });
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
      ${esAdmin() ? `<div class="importar entra"><span class="ico grande" style="--c:#2E9E6B">⬇️</span><div><b>Agregar productos desde Excel o CSV</b><small>Llene la plantilla y súbala: la app crea los nuevos y actualiza los que ya existen</small></div>
        <button class="btn2" id="btnPlantilla">📄 Plantilla</button><button class="btn" id="btnImportar">⬆️ Importar productos</button><input type="file" id="archivoImp" accept=".xlsx,.xls,.csv" hidden></div>` : ""}
      <div class="tit" style="margin-top:22px"><h3>${bajos.length ? `⚠️ ${bajos.length} bajo el mínimo` : "✅ Todo sobre el mínimo"}</h3>${botonesExportar("inventario")}</div>
      ${lista.length ? tabla([{ t: "Código" }, { t: "Producto" }, { t: "Categoría" }, { t: "Existencia", n: 1 }, { t: "Mínimo", n: 1 }, { t: "Costo", n: 1 }, { t: "Precio", n: 1 }, { t: "Valor al costo", n: 1 }],
        lista.map(p => { const b = (Number(p.existencia) || 0) <= (Number(p.minimo) || 0);
          return [esc(p.codigo), `<b>${esc(p.nombre)}</b>`, esc(p.categoria), `<span class="pill" style="--c:${(Number(p.existencia) || 0) <= 0 ? "var(--rojo)" : b ? "var(--oro)" : "var(--verde)"}">${cant(p.existencia)}</span>`, cant(p.minimo), q(p.costo), q(p.precio), q(N(p) * (Number(p.costo) || 0))]; }),
        ["TOTAL", "", "", cant(unidades), "", "", "", q(vCosto)]) : vacio("📦", "Todavía no hay productos")}`;
    contar(v);
    if (esAdmin()) {
      $("#btnPlantilla").onclick = descargarPlantilla;
      $("#btnImportar").onclick = () => $("#archivoImp").click();
      $("#archivoImp").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) leerImportacion(f); };
    }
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
        <div class="tit" style="margin-top:22px"><h3>${esc(periodoActual.nombre)}</h3>${botonesExportar("entradas")}</div>
        ${lista.length ? tabla([{ t: "Fecha" }, { t: "Producto" }, { t: "Cantidad", n: 1 }, { t: "Costo u.", n: 1 }, { t: "Total", n: 1 }, { t: "Proveedor" }, { t: "Registró" }],
          lista.map(m => [fHora(m.fecha), `<b>${esc(m.nombre)}</b>${m.nuevo ? ' <span class="pill" style="--c:var(--oro)">nuevo</span>' : ""}`, cant(m.cantidad), q(m.costo), q((Number(m.cantidad) || 0) * (Number(m.costo) || 0)), esc(m.proveedor), esc(m.usuario)]),
          ["TOTAL", "", cant(uni), "", q(tot), "", ""]) : vacio("⬇️", "No hubo entradas en este periodo")}`;
      contar(v);
    };
    cargar();
  },

  salidas(v) { reporteVentas(v, "salidas"); },
  ganancia(v) { reporteVentas(v, "ganancia"); },
  vendedores(v) { reporteVentas(v, "vendedores"); },

  facturas(v) {
    v.innerHTML = chipsPeriodo(() => cargar()) + `<div id="cuerpo">${esqueleto(4)}</div>`;
    const cargar = async () => {
      $("#cuerpo").innerHTML = esqueleto(4);
      const s = await getDocs(query(collection(db, "facturas"), where("fecha", ">=", Timestamp.fromDate(periodoActual.desde)), where("fecha", "<", Timestamp.fromDate(periodoActual.hasta)))).catch(() => null);
      if (!s) return ($("#cuerpo").innerHTML = vacio("⚠️", "No se pudieron cargar las facturas"));
      const lista = s.docs.map(d => ({ id: d.id, ...d.data(), fecha: d.data().fecha?.toDate?.() })).sort((a, b) => b.fecha - a.fecha);
      const val = lista.filter(f => !f.anulada), tot = val.reduce((a, f) => a + (Number(f.total) || 0), 0);
      const uni = val.reduce((a, f) => a + (f.items || []).reduce((b, i) => b + (Number(i.cantidad) || 0), 0), 0);
      $("#cuerpo").innerHTML = `<div class="grid g3">${kpi(0, "📑", "verde", "Facturas", { n: val.length, f: "n" })}${kpi(1, "🔢", "real", "Unidades compradas", { n: uni, f: "n" })}${kpi(2, "💵", "real", "Total comprado", { n: tot, f: "q" })}</div>
        <div class="tit" style="margin-top:22px"><h3>${esc(periodoActual.nombre)}</h3></div>
        ${lista.length ? `<div class="filas">${lista.map((f, i) => `<div class="venta-card entra" style="--i:${Math.min(i, 14)}">
          <div class="venta-fila"><span class="ico grande" style="--c:${f.anulada ? "var(--rojo)" : "var(--verde)"}">${f.anulada ? "⛔" : "📑"}</span>
            <div class="tx"><b>Factura ${esc(f.numero)}</b><small>${fHora(f.fecha).split(" ")[0]} · ${(f.items || []).length} producto(s)${esDueno() ? " · " + esc(f.usuario || "") : ""}</small></div>
            <div class="der"><b style="${f.anulada ? "color:var(--suave);text-decoration:line-through" : ""}">${q(Number(f.total) || 0)}</b><small style="color:${f.anulada ? "var(--rojo)" : "var(--suave)"}">${f.anulada ? "Anulada" : ""}</small></div><span class="flecha">▼</span></div>
          <div class="venta-det">${(f.items || []).map(it => `<div class="venta-it"><span><span class="cant">${cant(Number(it.cantidad) || 0)}</span>${esc(it.nombre)} <small style="color:var(--suave)">· ${q(Number(it.costo) || 0)} c/u</small></span><b>${q((Number(it.cantidad) || 0) * (Number(it.costo) || 0))}</b></div>`).join("")}</div></div>`).join("")}</div>`
          : vacio("📑", "No hay facturas en este periodo")}`;
      v.querySelectorAll(".venta-card").forEach(c => c.querySelector(".venta-fila").onclick = () => c.classList.toggle("abierta"));
      contar(v);
    };
    cargar();
  },

  async porconseguir(v) {
    v.innerHTML = esqueleto(4);
    escuchar("por_conseguir", s => this._porconseguir(v, s), () => (v.innerHTML = vacio("⚠️", "No se pudo cargar la lista")));
  },
  _porconseguir(v, s) {
    const todos = s.docs.map(d => ({ ...d.data(), fecha: d.data().fecha?.toDate?.(), cEl: d.data().conseguidoEl?.toDate?.() }));
    const pend = todos.filter(x => !x.conseguido).sort((a, b) => b.fecha - a.fecha), listos = todos.filter(x => x.conseguido).sort((a, b) => b.cEl - a.cEl);
    const card = (x, i) => `<div class="tarjeta entra" style="--i:${Math.min(i, 14)};display:flex;gap:12px;align-items:center"><span class="ico grande" style="--c:var(${x.conseguido ? "--verde" : "--teal"})">${x.conseguido ? "✅" : "🔎"}</span>
      <div style="flex:1;min-width:0"><b>${esc(x.nombre)}</b><br><small style="color:var(--suave)">${[Number(x.cantidad) > 0 ? cant(Number(x.cantidad)) + " unidad(es)" : "", x.fecha ? fHora(x.fecha).split(" ")[0] : "", esc(x.nota || "")].filter(Boolean).join(" · ")}</small></div></div>`;
    v.innerHTML = `<div class="tit"><h3>Por buscar (${pend.length})</h3></div>${pend.length ? `<div class="grid g2">${pend.map(card).join("")}</div>` : vacio("🔎", "No hay productos por buscar")}
      <div class="tit" style="margin-top:22px"><h3>Ya conseguidos (${listos.length})</h3></div>${listos.length ? `<div class="grid g2">${listos.slice(0, 30).map(card).join("")}</div>` : vacio("✅", "Todavía no hay conseguidos")}
      <p style="color:var(--suave);font-size:12.5px;margin-top:14px">Los productos se agregan y se marcan desde la app.</p>`;
  },

  async proveedores(v) {
    v.innerHTML = esqueleto(4);
    escuchar("proveedores", s => this._proveedores(v, s), () => this._proveedores(v, null));
  },
  _proveedores(v, s) {
    const lista = s ? s.docs.map(d => d.data()).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "")) : [];
    v.innerHTML = lista.length ? `<div class="grid g3">${lista.map((p, i) => `<div class="tarjeta mueve entra" style="--i:${i}">
      <div style="display:flex;gap:12px;align-items:center"><span class="ini" style="background:${colorDe(p.nombre)}">${esc((p.nombre || "?").slice(0, 2).toUpperCase())}</span><div><b>${esc(p.nombre)}</b><br><small style="color:var(--suave)">${esc(p.contacto || "Sin contacto")}</small></div></div>
      ${p.surte ? `<p style="margin-top:12px;font-size:13.5px">📦 ${esc(p.surte)}</p>` : ""}
      ${p.telefono ? `<a class="btn2" style="margin-top:12px;text-decoration:none" href="tel:${esc(p.telefono)}">📞 ${esc(p.telefono)}</a>` : ""}</div>`).join("")}</div>` : vacio("🏪", "Todavía no hay proveedores");
  },

  async usuarios(v) {
    v.innerHTML = esqueleto(3);
    escuchar("users", s => this._usuarios(v, s), () => this._usuarios(v, null));
  },
  _usuarios(v, s) {
    const lista = s ? s.docs.map(d => d.data()).filter(u => !u.eliminado) : [];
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

function listaVentasPorDia(todas) {
  const clave = d => d ? `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` : "";
  const grupos = [];
  todas.forEach(x => { const k = clave(x.fecha); let g = grupos.find(g => g.k === k); if (!g) grupos.push(g = { k, f: x.fecha, l: [] }); g.l.push(x); });
  const hoy = new Date(), ayer = new Date(Date.now() - 864e5);
  const titulo = d => { if (!d) return "SIN FECHA";
    const f = d.toLocaleDateString("es-GT", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "").toUpperCase();
    return clave(d) === clave(hoy) ? `HOY · ${f}` : clave(d) === clave(ayer) ? `AYER · ${f}` : f; };
  let i = 0;
  return grupos.map(g => {
    const orden = [...g.l].sort((a, b) => a.fecha - b.fecha);
    const tot = g.l.filter(x => !x.anulada).reduce((a, x) => a + x.total, 0);
    return `<div class="dia-ventas"><span>${titulo(g.f)}</span><span>${q(tot)}</span></div><div class="filas">${g.l.map(x => {
      const n = orden.indexOf(x) + 1, [e, c] = x.anulada ? ["⛔", "var(--rojo)"] : (PAGO[x.formaPago] || ["🧾", "var(--real)"]);
      const prods = x.items.reduce((a, it) => a + (Number(it.cantidad) || 0), 0);
      return `<div class="venta-card entra" style="--i:${Math.min(i++, 14)}" data-id="${x.id}" data-n="${n}">
        <div class="venta-fila"><span class="ico grande" style="--c:${c}">${e}</span>
          <div class="tx"><b>Venta #${n}</b><small>${fHora(x.fecha).split(" ").pop()} · ${cant(prods)} producto${prods === 1 ? "" : "s"} · ${esc(x.usuarioNombre)}</small></div>
          <div class="der"><b style="${x.anulada ? "color:var(--suave);text-decoration:line-through" : ""}">${q(x.total)}</b><small style="color:${x.anulada ? "var(--rojo)" : "var(--suave)"}">${x.anulada ? "Anulada" : esc(x.formaPago || "—")}</small></div>
          <span class="flecha">▼</span></div>
        <div class="venta-det">${x.items.map(it => `<div class="venta-it"><span><span class="cant">${cant(it.cantidad)}</span>${esc(it.nombre)}</span><b>${q((Number(it.cantidad) || 0) * (Number(it.precio) || 0))}</b></div>`).join("")}
          <div class="venta-pie"><span>Vendió: ${esc(x.usuarioNombre)}</span>${esAdmin() ? `<span>Ganancia: ${q(x.total - x.costoTotal)}</span>` : ""}</div>
          <div class="venta-btns"><button class="btn-lin" data-ver>Ver detalle</button><button class="btn-lin" data-pdf>Comprobante PDF</button></div></div></div>`;
    }).join("")}</div>`;
  }).join("");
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
    let html = "";
    if (tipo === "salidas") {
      const uni = items.reduce((a, i) => a + i.cantidad, 0), tot = items.reduce((a, i) => a + i.cantidad * i.precio, 0);
      html = `<div class="grid g4">${kpi(0, "⬆️", "rojo", "Unidades que salieron", { n: uni, f: "n" })}${kpi(1, "🏷️", "oro", "Productos distintos", { n: new Set(items.map(i => i.nombre)).size, f: "n" })}
        ${kpi(2, "💵", "real", "Total vendido", { n: tot, f: "q" })}${kpi(3, "🧾", "vio", "Ventas", { n: ventas.length, f: "n" })}</div>
        <div class="tit" style="margin-top:22px"><h3>${esc(periodoActual.nombre)}</h3>${botonesExportar("salidas")}</div>
        ${items.length ? tabla([{ t: "Fecha" }, { t: "Producto" }, { t: "Cantidad", n: 1 }, { t: "Precio", n: 1 }, { t: "Subtotal", n: 1 }, { t: "Vendió" }],
          items.map(i => [fHora(i.fecha), `<b>${esc(i.nombre)}</b>`, cant(i.cantidad), q(i.precio), q(i.cantidad * i.precio), esc(i.vendedor)]), ["TOTAL", "", cant(uni), "", q(tot), ""]) : vacio("⬆️", "No hubo salidas en este periodo")}`;
    } else if (tipo === "ganancia") {
      const g = {}; items.forEach(i => { const x = g[i.nombre] ||= { n: i.nombre, c: 0, v: 0, k: 0 }; x.c += i.cantidad; x.v += i.cantidad * i.precio; x.k += i.cantidad * i.costo; });
      const filas = Object.values(g).sort((a, b) => (b.v - b.k) - (a.v - a.k));
      const V = filas.reduce((a, f) => a + f.v, 0), K = filas.reduce((a, f) => a + f.k, 0), max = Math.max(1, ...filas.map(f => f.v - f.k));
      html = `<div class="grid g4">${kpi(0, "💵", "real", "Total vendido", { n: V, f: "q" })}${kpi(1, "🧮", "oro", "Costo de lo vendido", { n: K, f: "q" })}
        ${kpi(2, "💰", "verde", "Ganancia", { n: V - K, f: "q" })}${kpi(3, "📈", "verde", "% de ganancia", { n: margenDe(K, V), f: "p" })}</div>
        <div class="tit" style="margin-top:22px"><h3>${esc(periodoActual.nombre)}</h3>${botonesExportar("ganancia")}</div>
        ${filas.length ? tabla([{ t: "Producto" }, { t: "Cantidad", n: 1 }, { t: "Vendido", n: 1 }, { t: "Costo", n: 1 }, { t: "Ganancia", n: 1 }, { t: "% ganancia", n: 1 }, { t: "" }],
          filas.map(f => [`<b>${esc(f.n)}</b>`, cant(f.c), q(f.v), q(f.k), `<b style="color:var(--verde)">${q(f.v - f.k)}</b>`, pct(margenDe(f.k, f.v)), `<div class="barra-prog" style="width:120px;margin:0"><span data-w="${Math.max(0, (f.v - f.k) / max * 100)}"></span></div>`]),
          ["TOTAL", "", q(V), q(K), q(V - K), pct(margenDe(K, V)), ""]) : vacio("💰", "No hubo ventas en este periodo")}`;
    } else {
      const g = {}; ventas.forEach(x => { const k = x.usuarioNombre || "Sin nombre"; const y = g[k] ||= { n: k, c: 0, t: 0, ga: 0 }; y.c++; y.t += x.total; y.ga += x.total - x.costoTotal; });
      const filas = Object.values(g).sort((a, b) => b.t - a.t), T = filas.reduce((a, f) => a + f.t, 0);
      html = `<div class="grid g4">${kpi(0, "👥", "vio", "Vendedores", { n: filas.length, f: "n" })}${kpi(1, "🧾", "real", "Ventas", { n: ventas.length, f: "n" })}
        ${kpi(2, "💵", "verde", "Total vendido", { n: T, f: "q" })}<div class="tarjeta mueve entra kpi" style="--i:3"><span class="ico grande" style="--c:var(--oro)">🏆</span><div><small>Quien más vendió</small><div class="num" style="font-size:20px">${esc(filas[0]?.n || "—")}</div></div></div></div>
        <div class="tit" style="margin-top:22px"><h3>${esc(periodoActual.nombre)}</h3>${botonesExportar("vendedores")}</div>
        <div class="grid g2">${filas.map((f, i) => `<div class="tarjeta mueve entra" style="--i:${i + 4}"><div style="display:flex;gap:12px;align-items:center"><span class="ini" style="background:${colorDe(f.n)}">${esc(f.n.charAt(0).toUpperCase())}</span>
          <div style="flex:1"><b>${esc(f.n)}</b><br><small style="color:var(--suave)">${f.c} venta${f.c === 1 ? "" : "s"} · promedio ${q(f.t / f.c)}</small></div><div style="text-align:right"><b class="num" style="color:var(--real)">${q(f.t)}</b>${esAdmin() ? `<br><small style="color:var(--verde);font-weight:700">ganancia ${q(f.ga)}</small>` : ""}</div></div>
          <div class="barra-prog" style="margin-top:12px"><span data-w="${T ? f.t / T * 100 : 0}"></span></div><small style="color:var(--suave)">${pct(T ? f.t / T * 100 : 0)} del total</small></div>`).join("") || vacio("👤", "No hubo ventas en este periodo")}</div>`;
    }
    $("#cuerpo").innerHTML = html;
    contar(v);
  };
  cargar();
}

// ================= Reportes: datos, PDF con encabezado y Excel =================
const TIPOS = {
  ventas: { t: "Reporte de ventas", e: "📈", c: "real", d: "Totales, ganancia y forma de pago", ver: "ventas" },
  inventario: { t: "Inventario actual", e: "📦", c: "oro", d: "Existencias, valor al costo y bajo mínimo", ver: "inventario", sinPeriodo: true },
  entradas: { t: "Reporte de entradas", e: "⬇️", c: "verde", d: "Mercadería que entró, costo y proveedor", ver: "entradas" },
  salidas: { t: "Reporte de salidas", e: "⬆️", c: "rojo", d: "Productos que salieron por ventas", ver: "salidas" },
  ganancia: { t: "Ganancia por producto", e: "💰", c: "real", d: "Cuánto deja cada producto", ver: "ganancia" },
  vendedores: { t: "Ventas por vendedor", e: "👤", c: "oro", d: "Quién vendió y cuánto", ver: "vendedores" },
};

async function informe(tipo, p) {
  const T = TIPOS[tipo], R = (e, v) => ({ e, v });
  if (T.area) return informeArea(tipo, p);
  if (tipo === "inventario") {
    const N = x => Math.max(0, Number(x.existencia) || 0);
    const l = [...productos].sort((a, b) => (a.categoria || "").localeCompare(b.categoria || "") || (a.nombre || "").localeCompare(b.nombre || ""));
    const u = l.reduce((a, x) => a + N(x), 0), vc = l.reduce((a, x) => a + N(x) * (Number(x.costo) || 0), 0), vp = l.reduce((a, x) => a + N(x) * (Number(x.precio) || 0), 0);
    return { tipo, titulo: T.t, periodo: null, resumen: [R("Productos", cant(l.length)), R("Unidades", cant(u)), R("Valor al costo", q(vc)), R("Valor a precio de venta", q(vp)), R("Bajo el mínimo", cant(l.filter(x => (Number(x.existencia) || 0) <= (Number(x.minimo) || 0)).length))],
      cols: [["Código"], ["Producto"], ["Categoría"], ["Existencia", "n"], ["Mínimo", "n"], ["Costo", "q"], ["Precio", "q"], ["Valor al costo", "q"]],
      filas: l.map(x => [x.codigo || "", x.nombre || "", x.categoria || "", Number(x.existencia) || 0, Number(x.minimo) || 0, Number(x.costo) || 0, Number(x.precio) || 0, N(x) * (Number(x.costo) || 0)]),
      total: ["TOTAL", "", "", u, "", "", "", vc] };
  }
  if (tipo === "entradas") {
    const s = await getDocs(query(collection(db, "movimientos"), where("fecha", ">=", Timestamp.fromDate(p.desde)), where("fecha", "<", Timestamp.fromDate(p.hasta))));
    const l = s.docs.map(d => ({ ...d.data(), fecha: d.data().fecha?.toDate?.() })).filter(m => m.tipo === "entrada").sort((a, b) => a.fecha - b.fecha);
    const u = l.reduce((a, m) => a + (Number(m.cantidad) || 0), 0), t = l.reduce((a, m) => a + (Number(m.cantidad) || 0) * (Number(m.costo) || 0), 0);
    return { tipo, titulo: T.t, periodo: p, resumen: [R("Entradas", cant(l.length)), R("Unidades", cant(u)), R("Total invertido", q(t)), R("Proveedores", cant(new Set(l.map(m => m.proveedor).filter(Boolean)).size))],
      cols: [["Fecha"], ["Producto"], ["Cantidad", "n"], ["Costo u.", "q"], ["Total", "q"], ["Proveedor"], ["Registró"]],
      filas: l.map(m => [fHora(m.fecha), m.nombre || "", Number(m.cantidad) || 0, Number(m.costo) || 0, (Number(m.cantidad) || 0) * (Number(m.costo) || 0), m.proveedor || "", m.usuario || ""]),
      total: ["TOTAL", "", u, "", t, "", ""] };
  }
  const todas = (await getDocs(qVentas(p.desde, p.hasta))).docs.map(ventaDe).sort((a, b) => a.fecha - b.fecha);
  const ventas = todas.filter(x => !x.anulada);
  const total = ventas.reduce((a, x) => a + x.total, 0), gan = ventas.reduce((a, x) => a + x.total - x.costoTotal, 0);
  const items = ventas.flatMap(x => x.items.map(i => ({ n: i.nombre || "", c: Number(i.cantidad) || 0, pr: Number(i.precio) || 0, k: Number(i.costo) || 0, f: x.fecha, v: x.usuarioNombre || "" })));
  if (tipo === "ventas") {
    return { tipo, titulo: T.t, periodo: p, resumen: [R("Total vendido", q(total)), R("Ventas", cant(ventas.length)), R("Promedio por venta", q(ventas.length ? total / ventas.length : 0)), ...(esAdmin() ? [R("Ganancia", q(gan))] : []), R("Anuladas", cant(todas.length - ventas.length))],
      cols: [["Fecha"], ["Vendedor"], ["Forma de pago"], ["Productos"], ["Total", "q"], ["Estado"]],
      filas: todas.map(x => [fHora(x.fecha), x.usuarioNombre || "", x.formaPago || "", x.items.map(i => `${cant(i.cantidad)} x ${i.nombre}`).join(", "), x.total, x.anulada ? "Anulada" : "Válida"]),
      total: ["TOTAL", "", "", "", total, ""] };
  }
  if (tipo === "salidas") {
    const u = items.reduce((a, i) => a + i.c, 0);
    return { tipo, titulo: T.t, periodo: p, resumen: [R("Unidades que salieron", cant(u)), R("Productos distintos", cant(new Set(items.map(i => i.n)).size)), R("Total vendido", q(total)), R("Ventas", cant(ventas.length))],
      cols: [["Fecha"], ["Producto"], ["Cantidad", "n"], ["Precio", "q"], ["Subtotal", "q"], ["Vendió"]],
      filas: items.map(i => [fHora(i.f), i.n, i.c, i.pr, i.c * i.pr, i.v]), total: ["TOTAL", "", u, "", items.reduce((a, i) => a + i.c * i.pr, 0), ""] };
  }
  if (tipo === "ganancia") {
    const g = {}; items.forEach(i => { const x = g[i.n] ||= { n: i.n, c: 0, v: 0, k: 0 }; x.c += i.c; x.v += i.c * i.pr; x.k += i.c * i.k; });
    const f = Object.values(g).sort((a, b) => (b.v - b.k) - (a.v - a.k)), V = f.reduce((a, x) => a + x.v, 0), K = f.reduce((a, x) => a + x.k, 0);
    return { tipo, titulo: T.t, periodo: p, resumen: [R("Total vendido", q(V)), R("Costo de lo vendido", q(K)), R("Ganancia", q(V - K)), R("% de ganancia", pct(margenDe(K, V)))],
      cols: [["Producto"], ["Cantidad", "n"], ["Vendido", "q"], ["Costo", "q"], ["Ganancia", "q"], ["% ganancia", "p"]],
      filas: f.map(x => [x.n, x.c, x.v, x.k, x.v - x.k, margenDe(x.k, x.v)]), total: ["TOTAL", f.reduce((a, x) => a + x.c, 0), V, K, V - K, margenDe(K, V)] };
  }
  const g = {}; ventas.forEach(x => { const k = x.usuarioNombre || "Sin nombre"; const y = g[k] ||= { n: k, c: 0, t: 0, ga: 0 }; y.c++; y.t += x.total; y.ga += x.total - x.costoTotal; });
  const f = Object.values(g).sort((a, b) => b.t - a.t);
  return { tipo, titulo: T.t, periodo: p, resumen: [R("Vendedores", cant(f.length)), R("Ventas", cant(ventas.length)), R("Total vendido", q(total)), R("Quien más vendió", f[0]?.n || "—")],
    cols: [["Vendedor"], ["Ventas", "n"], ["Total", "q"], ["Ganancia", "q"], ["Promedio", "q"]],
    filas: f.map(x => [x.n, x.c, x.t, x.ga, x.t / x.c]), total: ["TOTAL", ventas.length, total, gan, ventas.length ? total / ventas.length : 0] };
}

const celda = (v, f) => typeof v !== "number" ? String(v ?? "") : f === "q" ? q(v) : f === "p" ? pct(v) : cant(v);
const textoFiltros = inf => [
  inf.periodo ? `Periodo: ${inf.periodo.nombre} (${fCorta(inf.periodo.desde)} al ${fCorta(new Date(inf.periodo.hasta - 1))})` : `Existencias al ${fHora(new Date())}`,
  `Generado: ${fHora(new Date())}`, `Por: ${yo?.nombre || ""}`];
const nombreArchivo = (inf, ext) => `${inf.titulo.replace(/\s+/g, "_")}_LIAM_${inf.periodo ? fCorta(inf.periodo.desde).replace(/\//g, "-") + "_al_" + fCorta(new Date(inf.periodo.hasta - 1)).replace(/\//g, "-") : fCorta(new Date()).replace(/\//g, "-")}.${ext}`;

async function descargar(tipo, fmt, p) {
  if (!TIPOS[tipo]) return;
  aviso(fmt === "pdf" ? "Generando PDF…" : "Generando Excel…");
  try {
    const inf = await informe(tipo, TIPOS[tipo].sinPeriodo ? null : p);
    if (fmt === "pdf") await hacerPdf(inf); else hacerExcel(inf);
    aviso(fmt === "pdf" ? "PDF descargado" : "Excel descargado");
  } catch (e) { console.error(e); aviso("No se pudo generar el reporte"); }
}

function hacerExcel(inf) {
  const n = inf.cols.length;
  const aoa = [["CENTRO DE SERVICIOS LIAM"], [`${inf.titulo} · ${inf.periodo ? inf.periodo.nombre : "Existencias actuales"}`], [textoFiltros(inf).join("   ·   ") + "   ·   Aceitera · Taller · Carwash"],
    inf.resumen.slice(0, n).map(r => r.e), inf.resumen.slice(0, n).map(r => r.v), [], inf.cols.map(c => c[0]), ...inf.filas];
  if (inf.total) aoa.push(inf.total);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const zf = { q: '"Q "#,##0.00', p: '0.0" %"', n: '#,##0.##' };
  const borde = { bottom: { style: "thin", color: { rgb: "E5E7EB" } } };
  const st = (ref, s) => { if (!ws[ref]) ws[ref] = { t: "s", v: "" }; ws[ref].s = s; };
  for (let c = 0; c < n; c++) {
    st(XLSX.utils.encode_cell({ r: 0, c }), { font: { bold: true, sz: 16, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "0B1F3A" } }, alignment: { vertical: "center" } });
    st(XLSX.utils.encode_cell({ r: 1, c }), { font: { sz: 11, color: { rgb: "AFC3E3" } }, fill: { fgColor: { rgb: "0B1F3A" } }, alignment: { vertical: "center" }, border: { bottom: { style: "medium", color: { rgb: "2F7DF6" } } } });
    st(XLSX.utils.encode_cell({ r: 2, c }), { font: { sz: 9, color: { rgb: "6B7280" } } });
    st(XLSX.utils.encode_cell({ r: 3, c }), { font: { sz: 9, color: { rgb: "6B7280" } }, fill: { fgColor: { rgb: "F3F4F6" } } });
    st(XLSX.utils.encode_cell({ r: 4, c }), { font: { bold: true, sz: 12, color: { rgb: "141518" } }, fill: { fgColor: { rgb: "F3F4F6" } } });
    st(XLSX.utils.encode_cell({ r: 6, c }), { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "1E3A5F" } }, alignment: { horizontal: inf.cols[c][1] ? "right" : "left" } });
  }
  for (let r = 7; r < aoa.length; r++) {
    const total = inf.total && r === aoa.length - 1;
    inf.cols.forEach((c, i) => {
      const ref = XLSX.utils.encode_cell({ r, c: i });
      if (!ws[ref]) ws[ref] = { t: "s", v: "" };
      if (ws[ref].t === "n" && zf[c[1]]) ws[ref].z = zf[c[1]];
      ws[ref].s = total ? { font: { bold: true }, fill: { fgColor: { rgb: "E5E7EB" } }, numFmt: zf[c[1]] }
        : { border: borde, fill: (r - 7) % 2 ? { fgColor: { rgb: "F6F7F8" } } : undefined, numFmt: zf[c[1]] };
    });
  }
  ws["!rows"] = [{ hpt: 30 }, { hpt: 20 }];
  ws["!cols"] = inf.cols.map((c, i) => ({ wch: Math.min(45, Math.max(14, c[0].length + 3, ...inf.filas.slice(0, 200).map(f => String(celda(f[i], c[1])).length + 2))) }));
  ws["!merges"] = [0, 1, 2].map(r => ({ s: { r, c: 0 }, e: { r, c: Math.max(0, n - 1) } }));
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 6, c: 0 }, e: { r: 6 + inf.filas.length, c: n - 1 } }) };
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, inf.titulo.slice(0, 31));
  XLSX.writeFile(wb, nombreArchivo(inf, "xlsx"));
}

async function logoData() {
  if (!logoData.c) { const b = await (await fetch("img/logo_liam.png?v=2850")).blob(); logoData.c = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); }
  return logoData.c;
}

async function hacerPdf(inf) {
  const { jsPDF } = window.jspdf;
  const d = new jsPDF({ orientation: inf.cols.length > 6 ? "landscape" : "portrait", unit: "pt", format: "letter" });
  const W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight(), M = 36;
  const logo = await logoData();
  const MARINO = [20, 21, 24], REAL = [20, 21, 24], VINO = [11, 31, 58], ROSA = [175, 195, 227], ACERO = [30, 58, 95], ROJO = [47, 125, 246];
  const filtros = textoFiltros(inf);
  const prop = await new Promise(ok => { const im = new Image(); im.onload = () => ok(im.width / im.height); im.onerror = () => ok(1.57); im.src = logo; });

  // Encabezado: franja azul marino con línea azul, el logo, empresa, título del reporte y periodo
  const cabecera = grande => {
    const h = grande ? 92 : 50;
    d.setFillColor(...VINO); d.rect(0, 0, W, h, "F"); d.setFillColor(...ROJO); d.rect(0, h, W, 3, "F");
    const lh = grande ? 62 : 38, lw = lh * prop, ly = (h - lh) / 2;
    d.addImage(logo, "PNG", M - 4, ly, lw, lh);
    const x = M + lw + 6, y = (h - (grande ? 44 : 30)) / 2;
    d.setTextColor(255, 255, 255); d.setFont("helvetica", "bold"); d.setFontSize(grande ? 12 : 9);
    d.text("CENTRO DE SERVICIOS LIAM", x, y + (grande ? 20 : 12));
    d.setFont("helvetica", "normal"); d.setFontSize(grande ? 8 : 6.5); d.setTextColor(...ROSA);
    d.text("Aceitera · Taller · Carwash", x, y + (grande ? 35 : 23));
    d.setFont("helvetica", "bold"); d.setTextColor(255, 255, 255); d.setFontSize(grande ? 13 : 9.5);
    d.text(inf.titulo.toUpperCase(), W - M, y + (grande ? 20 : 12), { align: "right" });
    d.setFont("helvetica", "normal"); d.setFontSize(grande ? 9.5 : 7.5); d.setTextColor(...ROSA);
    d.text(inf.periodo ? inf.periodo.nombre : "Existencias actuales", W - M, y + (grande ? 35 : 23), { align: "right" });
    return h + 3;
  };
  let y = cabecera(true) + 16;

  // Filtros como pastillas
  d.setFontSize(8.5); let x = M;
  filtros.forEach((f, i) => {
    d.setFont("helvetica", i === 0 ? "bold" : "normal");
    const w = d.getTextWidth(f) + 20;
    if (x + w > W - M) { x = M; y += 24; }
    d.setFillColor(i === 0 ? 229 : 243, i === 0 ? 231 : 244, i === 0 ? 235 : 246); d.roundedRect(x, y, w, 19, 9.5, 9.5, "F");
    d.setTextColor(...(i === 0 ? REAL : MARINO)); d.text(f, x + 10, y + 12.6);
    x += w + 8;
  });
  y += 32;

  // Tarjetas de resumen
  const k = inf.resumen.slice(0, 5), gap = 8, kw = (W - 2 * M - gap * (k.length - 1)) / k.length;
  k.forEach((r, i) => {
    const kx = M + i * (kw + gap);
    d.setDrawColor(225, 227, 232); d.setFillColor(255, 255, 255); d.roundedRect(kx, y, kw, 48, 7, 7, "FD");
    d.setFont("helvetica", "normal"); d.setFontSize(7.5); d.setTextColor(107, 114, 128); d.text(r.e, kx + 10, y + 17, { maxWidth: kw - 16 });
    const color = /Ganancia/.test(r.e) ? [21, 128, 61] : /mínimo|Anuladas/.test(r.e) && r.v !== "0" ? [215, 25, 31] : MARINO;
    d.setFont("helvetica", "bold"); d.setFontSize(12.5); d.setTextColor(...color);
    let v = r.v; while (d.getTextWidth(v) > kw - 16 && v.length > 3) v = v.slice(0, -2) + "…";
    d.text(v, kx + 10, y + 36);
  });
  y += 64;

  // Tabla
  const num = inf.cols.map(c => !!c[1]);
  const columnStyles = {}; num.forEach((n, i) => { if (n) columnStyles[i] = { halign: "right" }; });
  d.autoTable({
    startY: y,
    head: [inf.cols.map(c => c[0])],
    body: inf.filas.length ? inf.filas.map(f => f.map((v, i) => celda(v, inf.cols[i][1]))) : [[{ content: "No hay datos en este periodo", colSpan: inf.cols.length, styles: { halign: "center", textColor: [122, 135, 155] } }]],
    foot: inf.total && inf.filas.length ? [inf.total.map((v, i) => celda(v, inf.cols[i][1]))] : undefined,
    showFoot: "lastPage", showHead: "everyPage",
    theme: "plain",
    styles: { font: "helvetica", fontSize: 8.5, cellPadding: { top: 6, bottom: 6, left: 7, right: 7 }, textColor: MARINO, lineColor: [229, 231, 235], lineWidth: { bottom: 0.6 } },
    headStyles: { fillColor: ACERO, textColor: 255, fontStyle: "bold" },
    footStyles: { fillColor: [229, 231, 235], textColor: MARINO, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [246, 247, 248] },
    columnStyles,
    didParseCell: c => { if (c.section !== "body" && num[c.column.index]) c.cell.styles.halign = "right"; },
    margin: { top: 70, left: M, right: M, bottom: 44 },
    didDrawPage: c => { if (c.pageNumber > 1) cabecera(false); },
  });

  // Pie de página en todas las hojas
  const n = d.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    d.setPage(i);
    d.setDrawColor(225, 227, 232); d.setLineWidth(0.6); d.line(M, H - 30, W - M, H - 30);
    d.setFont("helvetica", "normal"); d.setFontSize(7.5); d.setTextColor(156, 163, 175);
    d.text(`Centro de Servicios Liam · ${filtros[1]}`, M, H - 18);
    d.text(`Página ${i} de ${n}`, W - M, H - 18, { align: "right" });
  }
  d.save(nombreArchivo(inf, "pdf"));
}

// ---------------- Centro de reportes ----------------
VISTAS.reportes = v => {
  v.innerHTML = `<p style="color:var(--suave);font-size:13.5px;margin-bottom:14px">Elija el reporte que necesita</p>
    <div class="grid g3">${Object.entries(TIPOS).filter(([, t]) => !t.area).map(([k, t], i) => `<button class="tarjeta mueve entra" style="--i:${i};text-align:left" data-rep="${k}">
      <span class="ico grande" style="--c:var(--${t.c})">${t.e}</span><h3 style="font-size:16px;margin-top:12px">${t.t.replace("Reporte de ", "").replace(/^./, c => c.toUpperCase())}</h3>
      <small style="color:var(--suave);font-size:12.5px">${t.d}</small></button>`).join("")}</div>`;
  v.querySelectorAll("[data-rep]").forEach(b => b.onclick = () => elegirReporte(b.dataset.rep));
};

function elegirReporte(tipo) {
  const T = TIPOS[tipo];
  let formato = "app";
  ventana(`<div class="modal-cab"><span class="ico grande" style="--c:var(--${T.c})">${T.e}</span><div><h3>${T.t}</h3><small>${T.d}</small></div></div>
    ${T.sinPeriodo ? `<div class="pill" style="display:block;padding:10px 12px;border-radius:12px;font-size:12.5px">Muestra las existencias de este momento: ${fHora(new Date())}</div>`
      : `<div class="seccion" style="margin-top:6px">PERIODO</div>${chipsPeriodo(() => {})}`}
    <div class="seccion" style="margin-top:10px">¿CÓMO LO QUIERE?</div>
    <div class="grid" style="grid-template-columns:repeat(3,1fr);gap:10px" id="formatos">
      ${[["app", "🖥️", "Ver aquí", "En el panel", "real"], ["pdf", "📄", "PDF", "Con encabezado", "rojo"], ["xlsx", "📗", "Excel", "Filtrar y sumar", "verde"]].map(([f, e, t, s, c]) =>
        `<button class="tarjeta formato" data-f="${f}" style="padding:12px 8px;text-align:center;${f === "app" ? "border:2px solid var(--real);background:color-mix(in srgb,var(--real) 8%,var(--sup))" : ""}">
        <span class="ico" style="--c:var(--${c});margin:0 auto">${e}</span><b style="display:block;margin-top:8px;font-size:13.5px">${t}</b><small style="color:var(--suave);font-size:11px">${s}</small></button>`).join("")}
    </div>
    <button class="boton" id="generar" style="margin-top:16px">Generar reporte</button>`);
  document.querySelectorAll("#formatos .formato").forEach(b => b.onclick = () => {
    formato = b.dataset.f;
    document.querySelectorAll("#formatos .formato").forEach(x => { const on = x === b; x.style.border = on ? "2px solid var(--real)" : ""; x.style.background = on ? "color-mix(in srgb,var(--real) 8%,var(--sup))" : ""; });
  });
  $("#generar").onclick = () => {
    cerrarVentana();
    if (formato === "app") mostrar(T.ver);
    else descargar(tipo, formato, periodoActual);
  };
}

// ================= Áreas: Taller y Carwash (solo consulta) =================
Object.assign(TIPOS, {
  t_ordenes: { area: "taller", t: "Órdenes del taller", e: "🔧", c: "real", d: "Cada orden con vehículo, cliente y total", ver: "vista_informe" },
  t_servicios: { area: "taller", t: "Servicios realizados", e: "🛠️", c: "teal", d: "Cada servicio con su orden y resumen", ver: "vista_informe" },
  t_repuestos: { area: "taller", t: "Repuestos usados", e: "🛢️", c: "oro", d: "Repuestos de la aceitera usados en el taller", ver: "vista_informe" },
  c_inventario: { area: "carwash", t: "Inventario del carwash", e: "🧴", c: "teal", d: "Existencias y bajo el mínimo", ver: "c_inventario", sinPeriodo: true },
  c_movimientos: { area: "carwash", t: "Entradas y salidas", e: "🧾", c: "verde", d: "Insumos que entraron y se usaron", ver: "vista_informe" },
});
let tipoVista = null;

const ordenDe = d => {
  const x = d.data();
  const vehiculo = [x.marca, x.modelo, x.anio].filter(Boolean).join(" ") || x.vehiculo || "";
  return { id: d.id, ...x, vehiculoTexto: vehiculo, fecha: x.fecha?.toDate?.() || null, total: Number(x.total) || 0,
    totalServicios: Number(x.totalServicios) || 0, totalRepuestos: Number(x.totalRepuestos) || 0,
    servicios: x.servicios || [], repuestos: x.repuestos || [], num: String(x.numero || 0).padStart(4, "0"), estado: x.estado || "abierta" };
};
const ESTADOS = { abierta: ["Abierta", "real"], entregada: ["Entregada", "verde"], anulada: ["Anulada", "rojo"] };
const pillEstado = e => { const [t, c] = ESTADOS[e] || ESTADOS.abierta; return `<span class="pill" style="--c:var(--${c})">${t}</span>`; };
const qOrdenes = (desde, hasta) => query(collection(db, "ordenes"), where("fecha", ">=", Timestamp.fromDate(desde)), where("fecha", "<", Timestamp.fromDate(hasta)));
const insumoDe = d => { const x = d.data(); const e = Number(x.existencia) || 0, m = Number(x.minimo) || 0; return { id: d.id, ...x, existencia: e, minimo: m, bajo: e <= m, agotado: e <= 0 }; };
const emojiInsumo = n => { n = (n || "").toLowerCase();
  return /espuma|jab/.test(n) ? "🫧" : /cera|brill|pulid/.test(n) ? "✨" : /llanta|neum/.test(n) ? "🛞" : /toalla|microfibra|trapo|esponja/.test(n) ? "🧽"
    : /aroma|ambient/.test(n) ? "🌲" : /desengras|limpia/.test(n) ? "🧼" : /guante/.test(n) ? "🧤" : "🧴"; };
const etqExist = i => i.agotado ? `<span class="pill" style="--c:var(--rojo)">Agotado</span>` : i.bajo ? `<span class="pill" style="--c:var(--rojo)">Quedan ${cant(i.existencia)}</span>` : `<span class="pill" style="--c:var(--verde)">Hay ${cant(i.existencia)}</span>`;

// ---------- Taller: órdenes ----------
VISTAS.t_ordenes = v => {
  let filtro = v.dataset.f || "abiertas";
  const F = [["abiertas", "Abiertas"], ["hoy", "Hoy"], ["7", "7 días"], ["mes", "Este mes"], ["mespasado", "Mes pasado"]];
  v.innerHTML = `<div class="chips" id="fOrd">${F.map(([k, t]) => `<button class="chip ${k === filtro ? "on" : ""}" data-k="${k}">${t}</button>`).join("")}</div>
    <label class="buscar"><span>🔍</span><input id="bOrd" placeholder="Buscar placa, cliente o número…"></label><div id="resOrd">${esqueleto(5)}</div>`;
  let lista = [];
  const pintar = () => {
    const t = $("#bOrd").value.trim().toLowerCase();
    const l = lista.filter(o => !t || [o.placa, o.cliente, o.num, o.vehiculoTexto].some(x => (x || "").toLowerCase().includes(t)));
    const val = l.filter(o => o.estado !== "anulada");
    const T = val.reduce((a, o) => a + o.total, 0), S = val.reduce((a, o) => a + o.totalServicios, 0), Rp = val.reduce((a, o) => a + o.totalRepuestos, 0);
    $("#resOrd").innerHTML = `<div class="grid g4">${kpi(0, "📋", "real", "Órdenes", { n: l.length, f: "n" })}${kpi(1, "🔧", "teal", "Servicios", { n: S, f: "q" })}
      ${kpi(2, "🛢️", "oro", "Repuestos", { n: Rp, f: "q" })}${kpi(3, "💵", "verde", "Total", { n: T, f: "q" })}</div>` +
      (l.length ? tabla([{ t: "No." }, { t: "Fecha" }, { t: "Placa" }, { t: "Vehículo" }, { t: "Cliente" }, { t: "Total", n: 1 }, { t: "Estado" }],
        l.map(o => [`<b data-o="${o.id}">#${o.num}</b>`, fHora(o.fecha), `<b>${esc(o.placa)}</b>`, esc(o.vehiculoTexto), esc(o.cliente || ""), q(o.total), pillEstado(o.estado)]))
        : vacio("🔧", filtro === "abiertas" ? "No hay órdenes abiertas" : "No hay órdenes en este periodo"));
    $("#resOrd").querySelectorAll("tbody tr").forEach((tr, i) => { tr.style.cursor = "pointer"; tr.onclick = () => detalleOrden(l[i]); });
    contar($("#resOrd"));
  };
  const cargar = () => {
    limpiar();
    const q0 = filtro === "abiertas" ? query(collection(db, "ordenes"), where("estado", "==", "abierta")) : (() => { const p = periodo(filtro); return qOrdenes(p.desde, p.hasta); })();
    quitarVista.push(onSnapshot(q0, s => { lista = s.docs.map(ordenDe).sort((a, b) => b.fecha - a.fecha); pintar(); },
      () => { $("#resOrd").innerHTML = vacio("⚠️", "No se pudieron cargar las órdenes"); }));
  };
  v.querySelectorAll("#fOrd .chip").forEach(b => b.onclick = () => { filtro = v.dataset.f = b.dataset.k; v.querySelectorAll("#fOrd .chip").forEach(x => x.classList.toggle("on", x === b)); cargar(); });
  $("#bOrd").oninput = pintar;
  cargar();
};

function detalleOrden(o) {
  const fila = (a, b, c = "") => `<div class="dato"><span>${a}</span><b style="${c}">${b}</b></div>`;
  ventana(`<div class="modal-cab"><span class="ico grande" style="--c:var(--real)">🔧</span><div><h3>Orden #${o.num} · ${esc(o.placa)}</h3><small>${ESTADOS[o.estado]?.[0] || "Abierta"} · ${fHora(o.fecha)}</small></div></div>
    <div class="dato"><span>Vehículo</span><b>${esc(o.vehiculoTexto || "—")}</b></div>
    ${o.cliente ? fila("Cliente", esc(o.cliente) + (o.telefono ? ` · Tel. ${esc(o.telefono)}` : "")) : ""}
    ${o.km ? fila("Kilometraje", esc(kmTx(o.km)) + " km" + (o.proximoKm ? ` · próximo ${esc(kmTx(o.proximoKm))} km` : "")) : ""}
    ${esDueno() && o.modificadoPor ? fila("Modificada después de entregar", `${esc(o.modificadoPor)} · ${fHora(o.modificadoEl?.toDate?.() || o.modificadoEl)}`) : ""}
    <div class="seccion" style="margin-top:10px">SERVICIOS</div>
    ${o.servicios.map(x => fila(esc(x.nombre), x.gratis ? "Gratis" : q(Number(x.precio) || 0), x.gratis ? "color:var(--verde)" : "")).join("") || `<small style="color:var(--suave)">Sin servicios</small>`}
    ${o.repuestos.length ? `<div class="seccion" style="margin-top:10px">REPUESTOS</div>${o.repuestos.map(r => fila(`${cant(Number(r.cantidad) || 0)} × ${esc(r.nombre)}`, q((Number(r.cantidad) || 0) * (Number(r.precio) || 0)))).join("")}` : ""}
    <div class="dato total"><span>Total</span><b>${q(o.total)}</b></div>
    ${o.observaciones ? `<div class="pill" style="display:block;padding:10px 12px;border-radius:12px;font-size:12.5px;margin-top:8px"><b>Observaciones:</b> ${esc(o.observaciones)}</div>` : ""}
    <button class="boton" id="pdfOrden" style="margin-top:14px">📄 PDF para el cliente</button>`);
  $("#pdfOrden").onclick = () => pdfOrden(o).catch(e => { console.error(e); aviso("No se pudo generar el PDF"); });
}

async function pdfOrden(o) {
  aviso("Generando PDF…");
  const { jsPDF } = window.jspdf;
  const d = new jsPDF({ unit: "pt", format: "letter" }), W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight(), M = 34;
  const logo = await logoData();
  const prop = await new Promise(ok => { const im = new Image(); im.onload = () => ok(im.width / im.height); im.onerror = () => ok(1.57); im.src = logo; });
  const NAV = [11, 31, 58], AZUL = [30, 58, 95], LINEA = [47, 125, 246], CLARO = [243, 244, 246], TXT = [20, 21, 24], SUAVE = [107, 114, 128];
  d.setFillColor(...NAV); d.rect(0, 0, W, 112, "F"); d.setFillColor(...LINEA); d.rect(0, 112, W, 3, "F");
  const lh = 84, lw = lh * prop; d.addImage(logo, "PNG", M - 6, 14, lw, lh);
  const x = M + lw + 6;
  d.setTextColor(255, 255, 255); d.setFont("helvetica", "bold"); d.setFontSize(15); d.text("CENTRO DE", x, 46); d.text("SERVICIOS LIAM", x, 64);
  d.setFont("helvetica", "normal"); d.setFontSize(8); d.setTextColor(175, 195, 227); d.text("Servicios preventivos express", x, 80); d.text("Aceitera · Taller · Carwash", x, 91);
  d.setFont("helvetica", "bold"); d.setFontSize(15); d.setTextColor(255, 255, 255); d.text("ORDEN DE SERVICIO", W - M, 54, { align: "right" });
  d.setFontSize(10.5); d.setTextColor(175, 195, 227); d.text(`No. ${o.num} · ${o.fecha ? fCorta(o.fecha) : ""}`, W - M, 72, { align: "right" });
  let y = 136; const bw = (W - 2 * M - 10) / 2;
  [["CLIENTE", o.cliente || "—", o.telefono ? `Tel. ${o.telefono}` : ""], ["VEHÍCULO", [o.vehiculoTexto, o.placa].filter(Boolean).join(" · "),
    [o.km ? `Kilometraje: ${kmTx(o.km)} km` : "", o.proximoKm ? `Próximo servicio: ${kmTx(o.proximoKm)} km` : ""].filter(Boolean).join(" · ")]].forEach(([t, a, b], i) => {
    const bx = M + i * (bw + 10);
    d.setFillColor(...CLARO); d.roundedRect(bx, y, bw, 62, 10, 10, "F");
    d.setFont("helvetica", "bold"); d.setFontSize(7.5); d.setTextColor(...SUAVE); d.text(t, bx + 12, y + 16);
    d.setFontSize(11); d.setTextColor(...TXT); d.text(d.splitTextToSize(a, bw - 24)[0], bx + 12, y + 32);
    d.setFont("helvetica", "normal"); d.setFontSize(9); d.text(d.splitTextToSize(b, bw - 24)[0] || "", bx + 12, y + 47);
  });
  y += 84;
  const estilo = { theme: "plain", styles: { fontSize: 9.5, textColor: TXT, cellPadding: 6, lineColor: [238, 240, 243], lineWidth: { bottom: 0.6 } },
    headStyles: { fillColor: AZUL, textColor: 255, fontStyle: "bold" }, margin: { left: M, right: M } };
  if (o.servicios.length) {
    d.setFont("helvetica", "bold"); d.setFontSize(8.5); d.setTextColor(...SUAVE); d.text("SERVICIOS REALIZADOS", M, y); y += 6;
    d.autoTable({ ...estilo, startY: y, head: [["Servicio", "Precio"]], columnStyles: { 1: { halign: "right" } },
      body: o.servicios.map(s => [s.gratis && s.nota ? `${s.nombre} (${s.nota})` : s.nombre, s.gratis ? "Gratis" : q(Number(s.precio) || 0)]),
      didParseCell: c => { if (c.section === "head" && c.column.index === 1) c.cell.styles.halign = "right"; if (c.section === "body" && c.cell.raw === "Gratis") c.cell.styles.textColor = [21, 128, 61]; } });
    y = d.lastAutoTable.finalY + 18;
  }
  if (o.repuestos.length) {
    d.setFont("helvetica", "bold"); d.setFontSize(8.5); d.setTextColor(...SUAVE); d.text("REPUESTOS Y LUBRICANTES", M, y); y += 6;
    d.autoTable({ ...estilo, startY: y, head: [["Producto", "Cant.", "P. unit.", "Subtotal"]], columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } },
      body: o.repuestos.map(r => [r.nombre, cant(Number(r.cantidad) || 0), q(Number(r.precio) || 0), q((Number(r.cantidad) || 0) * (Number(r.precio) || 0))]),
      didParseCell: c => { if (c.section === "head" && c.column.index > 0) c.cell.styles.halign = "right"; } });
    y = d.lastAutoTable.finalY + 18;
  }
  if (y > H - 160) { d.addPage(); y = 50; }
  d.setFont("helvetica", "bold"); d.setFontSize(20); const tw = Math.max(150, d.getTextWidth(q(o.total)) + 36);
  d.setFillColor(...AZUL); d.roundedRect(W - M - tw, y, tw, 52, 12, 12, "F");
  d.setFontSize(8.5); d.setTextColor(209, 213, 219); d.text("TOTAL", W - M - 16, y + 17, { align: "right" });
  d.setFontSize(20); d.setTextColor(255, 255, 255); d.text(q(o.total), W - M - 16, y + 41, { align: "right" });
  y += 70;
  if (o.observaciones) {
    const ls = d.splitTextToSize("Observaciones: " + o.observaciones, W - 2 * M - 26); const alto = 18 + ls.length * 13;
    d.setFillColor(...CLARO); d.roundedRect(M, y, W - 2 * M, alto, 10, 10, "F");
    d.setFont("helvetica", "normal"); d.setFontSize(9.5); d.setTextColor(75, 85, 99); d.text(ls, M + 13, y + 16);
  }
  const n = d.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    d.setPage(i); d.setFillColor(...AZUL); d.rect(0, H - 30, W, 30, "F");
    d.setFont("helvetica", "normal"); d.setFontSize(8.5); d.setTextColor(229, 231, 235);
    d.text("Centro de Servicios Liam · ¡Gracias por su preferencia!", M, H - 11); d.text("Servicios preventivos express", W - M, H - 11, { align: "right" });
  }
  d.save(`Orden_${o.num}_${(o.placa || "").replace(/[^A-Za-z0-9]/g, "")}.pdf`);
  aviso("PDF descargado");
}

async function pdfVenta(x, n) {
  if (!x) return;
  aviso("Generando PDF…");
  const { jsPDF } = window.jspdf;
  const d = new jsPDF({ unit: "pt", format: "letter" }), W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight(), M = 34;
  const logo = await logoData();
  const prop = await new Promise(ok => { const im = new Image(); im.onload = () => ok(im.width / im.height); im.onerror = () => ok(1.57); im.src = logo; });
  const NAV = [11, 31, 58], AZUL = [30, 58, 95], LINEA = [47, 125, 246], CLARO = [243, 244, 246], TXT = [20, 21, 24], SUAVE = [107, 114, 128];
  d.setFillColor(...NAV); d.rect(0, 0, W, 80, "F"); d.setFillColor(...LINEA); d.rect(0, 80, W, 3, "F");
  const lh = 62, lw = lh * prop; d.addImage(logo, "PNG", M - 4, 9, lw, lh);
  d.setTextColor(255, 255, 255); d.setFont("helvetica", "bold"); d.setFontSize(12.5); d.text("CENTRO DE SERVICIOS LIAM", M + lw + 6, 38);
  d.setFont("helvetica", "normal"); d.setFontSize(8); d.setTextColor(175, 195, 227); d.text("Aceitera · Taller · Carwash", M + lw + 6, 53);
  d.setFont("helvetica", "bold"); d.setFontSize(12.5); d.setTextColor(255, 255, 255); d.text("COMPROBANTE DE VENTA", W - M, 38, { align: "right" });
  d.setFont("helvetica", "normal"); d.setFontSize(8.5); d.setTextColor(175, 195, 227); d.text(`Venta #${n} · ${fHora(x.fecha)}`, W - M, 53, { align: "right" });
  let y = 108; const bw = (W - 2 * M) / 2;
  d.setFillColor(...CLARO); d.roundedRect(M, y, W - 2 * M, 46, 10, 10, "F");
  [["FECHA", fHora(x.fecha)], ["FORMA DE PAGO", x.formaPago || "—"]].forEach(([t, v], i) => {
    d.setFont("helvetica", "bold"); d.setFontSize(7.5); d.setTextColor(...SUAVE); d.text(t, M + 12 + i * bw, y + 17);
    d.setFontSize(10.5); d.setTextColor(...TXT); d.text(String(v), M + 12 + i * bw, y + 33);
  });
  y += 68;
  d.autoTable({ theme: "plain", startY: y, margin: { left: M, right: M }, styles: { fontSize: 9.5, textColor: TXT, cellPadding: 6, lineColor: [238, 240, 243], lineWidth: { bottom: 0.6 } },
    headStyles: { fillColor: AZUL, textColor: 255, fontStyle: "bold" }, head: [["Producto", "Cant.", "P. unit.", "Subtotal"]],
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } },
    body: x.items.map(i => [i.nombre, cant(Number(i.cantidad) || 0), q(Number(i.precio) || 0), q((Number(i.cantidad) || 0) * (Number(i.precio) || 0))]),
    didParseCell: c => { if (c.section === "head" && c.column.index > 0) c.cell.styles.halign = "right"; } });
  y = d.lastAutoTable.finalY + 18;
  if (y > H - 110) { d.addPage(); y = 50; }
  d.setFont("helvetica", "bold"); d.setFontSize(20); const tw = Math.max(150, d.getTextWidth(q(x.total)) + 36);
  d.setFillColor(...AZUL); d.roundedRect(W - M - tw, y, tw, 52, 12, 12, "F");
  d.setFontSize(8.5); d.setTextColor(209, 213, 219); d.text("TOTAL", W - M - 16, y + 17, { align: "right" });
  d.setFontSize(20); d.setTextColor(255, 255, 255); d.text(q(x.total), W - M - 16, y + 41, { align: "right" });
  if (x.anulada) { d.setTextColor(215, 25, 31); d.setFontSize(90); d.setGState(new d.GState({ opacity: 0.18 })); d.text("ANULADA", W / 2, H / 2, { align: "center", angle: 28 }); d.setGState(new d.GState({ opacity: 1 })); }
  for (let i = 1; i <= d.getNumberOfPages(); i++) {
    d.setPage(i); d.setFillColor(...AZUL); d.rect(0, H - 30, W, 30, "F");
    d.setFont("helvetica", "normal"); d.setFontSize(8.5); d.setTextColor(229, 231, 235); d.text("Centro de Servicios Liam · ¡Gracias por su compra!", M, H - 11);
  }
  d.save(`Comprobante_venta_${n}.pdf`);
  aviso("PDF descargado");
}

// ---------- Taller: catálogo ----------
VISTAS.t_servicios = v => {
  v.innerHTML = esqueleto(5);
  quitarVista.push(onSnapshot(collection(db, "servicios"), s => {
    const l = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.activo !== false).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
    v.innerHTML = `<p style="color:var(--suave);font-size:13px;margin-bottom:12px">Precios por defecto. En cada orden se pueden cambiar. Los servicios se agregan desde la app.</p>` +
      (l.length ? tabla([{ t: "Servicio" }, { t: "Detalle" }, { t: "Precio", n: 1 }], l.map(x => [`<b>${esc(x.nombre)}</b>`, esc(x.detalle || ""), q(Number(x.precio) || 0)]))
        : vacio("🛠️", "Todavía no hay servicios en el catálogo"));
  }));
};

// ---------- Carwash ----------
function vistaCarwash(v, soloBajos) {
  let f = soloBajos ? "bajos" : (v.dataset.f || "todos");
  v.innerHTML = esqueleto(5);
  quitarVista.push(onSnapshot(collection(db, "carwash"), s => {
    const todos = s.docs.map(insumoDe).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
    const pintar = () => {
      const l = f === "bajos" ? todos.filter(i => i.bajo) : todos;
      v.innerHTML = `<div class="grid g3">${kpi(0, "🧴", "teal", "Insumos", { n: todos.length, f: "n" })}${kpi(1, "⚠️", "rojo", "Bajo el mínimo", { n: todos.filter(i => i.bajo).length, f: "n" })}${kpi(2, "⛔", "rojo", "Agotados", { n: todos.filter(i => i.agotado).length, f: "n" })}</div>
        <div class="tit" style="margin-top:18px">${soloBajos ? "<h3>Insumos para comprar</h3>" : `<div class="chips" style="margin:0">${[["todos", "Todos"], ["bajos", "Bajo el mínimo"]].map(([k, t]) => `<button class="chip ${k === f ? "on" : ""}" data-k="${k}">${t}</button>`).join("")}</div>`}${botonesExportar("c_inventario")}</div>` +
        (l.length ? tabla([{ t: "Insumo" }, { t: "Unidad" }, { t: "Existencia", n: 1 }, { t: "Mínimo", n: 1 }, { t: "Estado" }],
          l.map(i => [`${emojiInsumo(i.nombre)} <b>${esc(i.nombre)}</b>`, esc(i.unidad || ""), cant(i.existencia), cant(i.minimo), etqExist(i)]))
          : vacio(soloBajos || f === "bajos" ? "👍" : "🧴", todos.length ? "Ningún insumo está bajo el mínimo" : "Todavía no hay insumos"));
      v.querySelectorAll(".chip[data-k]").forEach(b => b.onclick = () => { f = v.dataset.f = b.dataset.k; pintar(); });
      contar(v);
    };
    pintar();
  }));
}
VISTAS.c_inventario = v => vistaCarwash(v, false);
VISTAS.c_bajos = v => vistaCarwash(v, true);

VISTAS.c_movimientos = v => {
  v.innerHTML = chipsPeriodo(() => cargar()) + `<div class="tit"><h3></h3>${botonesExportar("c_movimientos")}</div><div id="resMov">${esqueleto(5)}</div>`;
  const cargar = async () => {
    const inf = await informe("c_movimientos", periodoActual);
    $("#resMov").innerHTML = inf.filas.length ? tabla(inf.cols.map(([t, f]) => ({ t, n: f ? 1 : 0 })), inf.filas.map(f => f.map((x, i) => esc(celda(x, inf.cols[i][1])))))
      : vacio("🧾", "No hay movimientos en este periodo");
  };
  cargar();
};

// ---------- Reportes del taller y del carwash ----------
function centroArea(v, area) {
  v.innerHTML = `<p style="color:var(--suave);font-size:13.5px;margin-bottom:14px">Elija el reporte · se ve aquí, en PDF o en Excel</p>
    <div class="grid g3">${Object.entries(TIPOS).filter(([, t]) => t.area === area).map(([k, t], i) => `<button class="tarjeta mueve entra" style="--i:${i};text-align:left" data-rep="${k}">
      <span class="ico grande" style="--c:var(--${t.c})">${t.e}</span><h3 style="font-size:16px;margin-top:12px">${t.t}</h3>
      <small style="color:var(--suave);font-size:12.5px">${t.d}</small></button>`).join("")}</div>`;
  v.querySelectorAll("[data-rep]").forEach(b => b.onclick = () => { tipoVista = b.dataset.rep; elegirReporte(b.dataset.rep); });
}
VISTAS.t_reportes = v => centroArea(v, "taller");
VISTAS.c_reportes = v => centroArea(v, "carwash");

VISTAS.vista_informe = async v => {
  const tipo = tipoVista; if (!tipo) return mostrar("inicio");
  const T = TIPOS[tipo];
  $("#titulo").textContent = T.t; $("#subtitulo").textContent = T.d; $("#tituloIco").textContent = T.e;
  v.innerHTML = (T.sinPeriodo ? "" : chipsPeriodo(() => pintar())) + `<div id="resInf">${esqueleto(5)}</div>`;
  const pintar = async () => {
    $("#resInf").innerHTML = esqueleto(5);
    const inf = await informe(tipo, T.sinPeriodo ? null : periodoActual);
    $("#resInf").innerHTML = `<div class="grid g4">${inf.resumen.slice(0, 4).map((r, i) => `<div class="tarjeta entra kpi" style="--i:${i}"><div><small>${r.e}</small><div class="num">${r.v}</div></div></div>`).join("")}</div>
      <div class="tit" style="margin-top:18px"><h3>${esc(inf.periodo ? inf.periodo.nombre : "Existencias actuales")}</h3>${botonesExportar(tipo)}</div>` +
      (inf.filas.length ? tabla(inf.cols.map(([t, f]) => ({ t, n: f ? 1 : 0 })), inf.filas.map(f => f.map((x, i) => esc(celda(x, inf.cols[i][1])))),
        inf.total ? inf.total.map((x, i) => celda(x, inf.cols[i][1])) : null) : vacio("📊", "No hay datos en este periodo"));
  };
  pintar();
};

async function informeArea(tipo, p) {
  const T = TIPOS[tipo], R = (e, v) => ({ e, v });
  if (tipo === "c_inventario") {
    const l = (await getDocs(collection(db, "carwash"))).docs.map(insumoDe).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
    return { tipo, titulo: T.t, periodo: null, resumen: [R("Insumos", cant(l.length)), R("Bajo el mínimo", cant(l.filter(i => i.bajo).length)), R("Agotados", cant(l.filter(i => i.agotado).length))],
      cols: [["Insumo"], ["Unidad"], ["Existencia", "n"], ["Mínimo", "n"], ["Estado"]],
      filas: l.map(i => [i.nombre || "", i.unidad || "", i.existencia, i.minimo, i.agotado ? "Agotado" : i.bajo ? "Bajo el mínimo" : "Bien"]), total: null };
  }
  if (tipo === "c_movimientos") {
    const s = await getDocs(query(collection(db, "carwash_movs"), where("fecha", ">=", Timestamp.fromDate(p.desde)), where("fecha", "<", Timestamp.fromDate(p.hasta))));
    const l = s.docs.map(d => ({ ...d.data(), fecha: d.data().fecha?.toDate?.() })).sort((a, b) => a.fecha - b.fecha);
    const ent = l.filter(m => m.tipo === "entrada").length;
    return { tipo, titulo: T.t, periodo: p, resumen: [R("Movimientos", cant(l.length)), R("Entradas", cant(ent)), R("Salidas / uso", cant(l.length - ent))],
      cols: [["Fecha"], ["Insumo"], ["Tipo"], ["Cantidad", "n"], ["Unidad"], ["Nota"], ["Registró"]],
      filas: l.map(m => [fHora(m.fecha), m.nombre || "", m.tipo === "entrada" ? "Entrada" : "Salida / uso", Number(m.cantidad) || 0, m.unidad || "", m.nota || "", m.usuario || ""]), total: null };
  }
  const ords = (await getDocs(qOrdenes(p.desde, p.hasta))).docs.map(ordenDe).filter(o => o.estado !== "anulada").sort((a, b) => a.fecha - b.fecha);
  if (tipo === "t_ordenes") {
    const T1 = ords.reduce((a, o) => a + o.total, 0), S = ords.reduce((a, o) => a + o.totalServicios, 0), Rp = ords.reduce((a, o) => a + o.totalRepuestos, 0);
    return { tipo, titulo: T.t, periodo: p, resumen: [R("Órdenes", cant(ords.length)), R("Servicios", q(S)), R("Repuestos", q(Rp)), R("Total", q(T1)), R("Promedio por orden", q(ords.length ? T1 / ords.length : 0))],
      cols: [["No."], ["Fecha"], ["Placa"], ["Vehículo"], ["Cliente"], ["Servicios", "q"], ["Repuestos", "q"], ["Total", "q"], ["Estado"]],
      filas: ords.map(o => ["#" + o.num, fHora(o.fecha), o.placa || "", o.vehiculoTexto, o.cliente || "", o.totalServicios, o.totalRepuestos, o.total, ESTADOS[o.estado]?.[0] || "Abierta"]),
      total: ["TOTAL", "", "", "", "", S, Rp, T1, ""] };
  }
  if (tipo === "t_servicios") {
    const filas = [], g = {};
    ords.forEach(o => o.servicios.forEach(x => {
      const cobro = x.gratis ? 0 : Number(x.precio) || 0, a = g[x.nombre] ||= { v: 0, gr: 0, t: 0 }; a.v++; if (x.gratis) a.gr++; a.t += cobro;
      filas.push([x.nombre || "", fCorta(o.fecha), "#" + o.num, o.placa || "", o.vehiculoTexto, o.cliente || "", x.gratis ? "Gratis" : cobro]);
    }));
    const orden = Object.entries(g).sort((a, b) => b[1].t - a[1].t), pos = Object.fromEntries(orden.map(([k], i) => [k, i]));
    filas.sort((a, b) => pos[a[0]] - pos[b[0]]);
    const tot = orden.reduce((a, [, x]) => a + x.t, 0);
    return { tipo, titulo: T.t, periodo: p, resumen: [R("Servicios hechos", cant(filas.length)), R("Gratis", cant(orden.reduce((a, [, x]) => a + x.gr, 0))), R("Total cobrado", q(tot)), R("Más hecho", orden.sort((a, b) => b[1].v - a[1].v)[0]?.[0] || "—")],
      cols: [["Servicio"], ["Fecha"], ["Orden"], ["Placa"], ["Vehículo"], ["Cliente"], ["Precio", "q"]], filas, total: ["TOTAL", "", "", "", "", "", tot] };
  }
  const g = {};
  ords.forEach(o => o.repuestos.forEach(r => { const a = g[r.nombre] ||= { c: 0, t: 0, k: 0 }; const c = Number(r.cantidad) || 0; a.c += c; a.t += c * (Number(r.precio) || 0); a.k += c * (Number(r.costo) || 0); }));
  const f = Object.entries(g).sort((a, b) => b[1].t - a[1].t), V = f.reduce((a, [, x]) => a + x.t, 0), K = f.reduce((a, [, x]) => a + x.k, 0);
  return { tipo, titulo: T.t, periodo: p, resumen: [R("Productos distintos", cant(f.length)), R("Unidades usadas", cant(f.reduce((a, [, x]) => a + x.c, 0))), R("Cobrado al cliente", q(V)), R("Ganancia", q(V - K))],
    cols: [["Producto"], ["Cantidad", "n"], ["Cobrado", "q"], ["Costo", "q"], ["Ganancia", "q"]],
    filas: f.map(([n, x]) => [n, x.c, x.t, x.k, x.t - x.k]), total: ["TOTAL", f.reduce((a, [, x]) => a + x.c, 0), V, K, V - K] };
}

// ---------------- v2.8.1 · Íconos de línea en cuadros de color (reemplaza los emojis) ----------------
const SVG = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
  recibo: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
  tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  carpeta: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  caja: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  abajo: '<path d="M12 4v12M6 10l6 6 6-6"/><path d="M5 20h14"/>',
  arriba: '<path d="M12 20V8M6 14l6-6 6 6"/><path d="M5 4h14"/>',
  moneda: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .9-3 2s1.3 1.6 3 2 3 .9 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2"/>',
  persona: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
  camion: '<path d="M2 6h11v10H2zM13 10h5l3 3v3h-8z"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  grupo: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2 .6 3.5 2.3 3.5 5.2"/>',
  factura: '<path d="M7 3h8l4 4v14H7z"/><path d="M15 3v4h4M10 12h6M10 16h6"/>',
  lupa: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  luna: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  salir: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
  tienda: '<path d="M3 9l2-5h14l2 5"/><path d="M4 9v11h16V9"/><path d="M3 9h18M9 20v-6h6v6"/>',
  llave: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  gota: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  grafica: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  alerta: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>',
  carrito: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h11l2-8H6"/>',
  billete: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v.5M18 14.5v.5"/>',
  copa: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M10 17h4"/>',
  lista: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v3h6V3M9 11h6M9 15h4"/>',
  herramientas: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  sube: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  prohibido: '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
  barril: '<ellipse cx="12" cy="5" rx="7" ry="2.5"/><path d="M5 5v14c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V5M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"/>',
  botella: '<path d="M10 2h4v4l2 3v12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9l2-3z"/><path d="M8 13h8"/>',
  numeros: '<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>',
  calculadora: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8M8 11h.5M12 11h.5M16 11h.5M8 15h.5M12 15h.5M16 15h.5M8 19h.5M12 19h4"/>',
  tarjeta: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  doc: '<path d="M7 3h8l4 4v14H7z"/><path d="M15 3v4h4"/>',
  medio: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  auto: '<path d="M5 16V11l2-5h10l2 5v5"/><path d="M3 16h18v3H3zM5 11h14"/><circle cx="7.5" cy="16" r="1.5"/><circle cx="16.5" cy="16" r="1.5"/>'
};
// emoji → [ícono, color]
const ICONOS = {
  "🏠": ["home", "#3B6FD8"], "🧾": ["recibo", "#6D5BD0"], "🏷️": ["tag", "#2F8FBF"], "🗂️": ["carpeta", "#5B6B8C"],
  "📦": ["caja", "#D08A2E"], "⬇️": ["abajo", "#2E9E6B"], "⬆️": ["arriba", "#C2413A"], "💰": ["moneda", "#C79A2B"],
  "👤": ["persona", "#8B5CF6"], "🏪": ["tienda", "#3B6FD8"], "👥": ["grupo", "#3B82C4"], "📑": ["factura", "#1F8F7A"],
  "🔎": ["lupa", "#0E9AA7"], "📋": ["lista", "#3B6FD8"], "🛠️": ["herramientas", "#5B6B8C"], "📊": ["grafica", "#5B6B8C"],
  "📈": ["sube", "#2E9E6B"], "⚠️": ["alerta", "#C2413A"], "🛒": ["carrito", "#6D5BD0"], "💵": ["billete", "#2E9E6B"],
  "🏆": ["copa", "#C79A2B"], "🌓": ["luna", "#5B6B8C"], "💬": ["chat", "#25A35A"], "🚪": ["salir", "#C2413A"],
  "⛔": ["prohibido", "#C2413A"], "✅": ["check", "#2E9E6B"], "🔧": ["llave", "#475569"], "🛢️": ["barril", "#C79A2B"],
  "🧴": ["botella", "#0E9AA7"], "🔢": ["numeros", "#3B6FD8"], "🧮": ["calculadora", "#C79A2B"], "💳": ["tarjeta", "#3B82C4"],
  "📄": ["doc", "#5B6B8C"], "🚗": ["auto", "#3B6FD8"], "💧": ["gota", "#0E9AA7"], "🚚": ["camion", "#C26B3A"], "🌙": ["luna", "#5B6B8C"], "☀️": ["sol", "#C79A2B"]
};
const svgDe = (n, t = 20) => `<svg viewBox="0 0 24 24" width="${t}" height="${t}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG[n]}</svg>`;
function pasarIcono(el) {
  if (el.dataset.svg) return;
  const t = el.textContent.trim(), m = ICONOS[t] || ICONOS[t.replace(/\uFE0F/g, "")] || ICONOS[t + "\uFE0F"];
  if (!m) return;
  el.dataset.svg = "1";
  el.style.setProperty("--c", m[1]);
  el.innerHTML = svgDe(m[0], el.classList.contains("grande") ? 22 : 18);
}
function pasarTitulo(h) {
  if (h.dataset.svg) return;
  const t = h.textContent.trim(), cp = [...t][0] || "", k = ICONOS[cp] ? cp : ([...t].slice(0, 2).join("") in ICONOS ? [...t].slice(0, 2).join("") : null);
  if (!k) return;
  h.dataset.svg = "1";
  const resto = t.slice(k.length).trim();
  h.innerHTML = `<span class="ico mini" style="--c:${ICONOS[k][1]}">${svgDe(ICONOS[k][0], 15)}</span>${esc(resto)}`;
}
function iconizar(raiz = document) {
  raiz.querySelectorAll?.(".areas-seg button > span:first-child:not([data-svg])").forEach(sp => {
    const m = ICONOS[sp.textContent.trim()]; if (!m) return; sp.dataset.svg = "1"; sp.innerHTML = svgDe(m[0], 19);
  });
  raiz.querySelectorAll?.(".ico:not([data-svg])").forEach(pasarIcono);
  raiz.querySelectorAll?.(".tit h3:not([data-svg])").forEach(pasarTitulo);
}
new MutationObserver(ms => { for (const m of ms) m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.classList?.contains("ico")) pasarIcono(n); iconizar(n); } else if (n.nodeType === 3 && n.parentElement?.classList.contains("ico")) { n.parentElement.removeAttribute("data-svg"); pasarIcono(n.parentElement); } }) })
  .observe(document.body, { childList: true, subtree: true, characterData: false });
iconizar();


// ---------------- v2.8.1 · Importar productos desde Excel o CSV ----------------
const COLS_IMP = ["Código", "Nombre", "Categoría", "Marca", "Unidad", "Costo", "% Ganancia", "Precio venta", "Existencia", "Mínimo", "Proveedor"];
const normCol = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f*]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const numImp = v => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return v;
  let t = String(v).replace(/[Qq\s]/g, "");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, ""); else t = t.replace(",", ".");
  const n = Number(t); return isNaN(n) ? NaN : n;
};
function descargarPlantilla() {
  const aoa = [COLS_IMP.map(c => ["Nombre", "Costo"].includes(c) ? c + " *" : c),
    ["ACE-1540", "Aceite 15W-40 (cuarto)", "Aceites", "Shell", "Cuarto", 40, 25, "", 24, 6, "Distribuidora Galo"],
    ["FIL-3614", "Filtro de aceite PH-3614", "Filtros", "Fram", "Unidad", 22, "", 32.5, 10, 3, "Repuestos del Sur"]];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [14, 34, 16, 14, 12, 12, 12, 13, 12, 10, 18].map(w => ({ wch: w }));
  COLS_IMP.forEach((_, c) => { const r = XLSX.utils.encode_cell({ r: 0, c }); ws[r].s = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "0B1F3A" } }, alignment: { horizontal: "center" } }; });
  for (let r = 1; r <= 2; r++) COLS_IMP.forEach((_, c) => { const k = XLSX.utils.encode_cell({ r, c }); if (ws[k]) ws[k].s = { font: { color: { rgb: "7A5B00" } }, fill: { fgColor: { rgb: "FFF8E1" } } }; });
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Productos");
  const inst = XLSX.utils.aoa_to_sheet([["Cómo llenar la plantilla"], ["1. Una fila por producto. Borre las 2 filas amarillas de ejemplo."], ["2. Solo Nombre y Costo son obligatorios."],
    ["3. Si deja vacío 'Precio venta', se calcula con Costo + % Ganancia (si el % está vacío usa 25 %)."], ["4. Si el Código ya existe, ese producto se actualiza en vez de crearse otro."],
    ["5. Números sin 'Q' ni comas de miles (ej. 1250.50)."], ["6. También puede guardarla como CSV separado por comas."]]);
  inst["!cols"] = [{ wch: 100 }];
  XLSX.utils.book_append_sheet(wb, inst, "Instrucciones");
  XLSX.writeFile(wb, "Plantilla productos Centro de Servicios Liam.xlsx");
}
async function leerImportacion(archivo) {
  try {
    const wb = XLSX.read(await archivo.arrayBuffer(), { type: "array" });
    const hoja = wb.Sheets["Productos"] || wb.Sheets[wb.SheetNames[0]];
    const filas = XLSX.utils.sheet_to_json(hoja, { header: 1, defval: "", raw: true });
    const iCab = filas.findIndex(f => f.some(c => normCol(c) === "nombre"));
    if (iCab < 0) return aviso("No se encontró la fila de títulos (debe tener la columna Nombre)");
    const cab = filas[iCab].map(normCol), idx = {};
    COLS_IMP.forEach(c => idx[c] = cab.indexOf(normCol(c)));
    if (idx["Costo"] < 0) return aviso("Falta la columna Costo");
    const val = (f, c) => idx[c] >= 0 ? f[idx[c]] : "";
    const porCodigo = new Map(productos.filter(p => p.codigo).map(p => [String(p.codigo).trim().toUpperCase(), p]));
    const porNombre = new Map(productos.map(p => [String(p.nombre || "").trim().toLowerCase(), p]));
    const vistos = new Set(), res = [];
    filas.slice(iCab + 1).forEach((f, k) => {
      const nombre = String(val(f, "Nombre") ?? "").trim();
      if (!nombre || /^obligatorio/i.test(nombre)) return;
      const fila = iCab + 2 + k, codigo = String(val(f, "Código") ?? "").trim().toUpperCase();
      const costo = numImp(val(f, "Costo")), pctG = numImp(val(f, "% Ganancia")), pv = numImp(val(f, "Precio venta"));
      const exist = numImp(val(f, "Existencia")), minimo = numImp(val(f, "Mínimo"));
      const errores = [];
      if (costo === null || isNaN(costo) || costo < 0) errores.push("costo no válido");
      [["% Ganancia", pctG], ["Precio venta", pv], ["Existencia", exist], ["Mínimo", minimo]].forEach(([n, x]) => { if (x !== null && isNaN(x)) errores.push(n + " no es número"); });
      const clave = codigo || nombre.toLowerCase();
      if (vistos.has(clave)) errores.push("repetido en el archivo"); vistos.add(clave);
      const previo = (codigo && porCodigo.get(codigo)) || porNombre.get(nombre.toLowerCase()) || null;
      const precio = errores.length ? 0 : (pv !== null && pv > 0 ? pv : Math.round(costo * (1 + (pctG ?? 25) / 100) * 100) / 100);
      res.push({ fila, nombre, codigo, categoria: String(val(f, "Categoría") ?? "").trim(), marca: String(val(f, "Marca") ?? "").trim(),
        unidad: String(val(f, "Unidad") ?? "").trim(), proveedor: String(val(f, "Proveedor") ?? "").trim(),
        costo, precio, exist, minimo, previo, errores });
    });
    if (!res.length) return aviso("El archivo no trae productos");
    vistaPreviaImportacion(res, archivo.name);
  } catch (e) { aviso("No se pudo leer el archivo: " + e.message); }
}
function vistaPreviaImportacion(res, nombreArchivo) {
  const malos = res.filter(r => r.errores.length), nuevos = res.filter(r => !r.errores.length && !r.previo), act = res.filter(r => !r.errores.length && r.previo);
  ventana(`<div class="modal-cab"><span class="ico grande" style="--c:#2E9E6B">⬇️</span><div><h3>Importar productos</h3><small>${esc(nombreArchivo)} · ${res.length} fila(s)</small></div></div>
    <div class="imp-res"><div><b>${nuevos.length}</b><small>nuevos</small></div><div><b>${act.length}</b><small>se actualizan</small></div><div class="${malos.length ? "mal" : ""}"><b>${malos.length}</b><small>con error</small></div></div>
    <div class="imp-lista">${res.slice(0, 80).map(r => `<div class="imp-f"><div><b>${esc(r.nombre)}</b><small>${r.errores.length ? `Fila ${r.fila}: ${esc(r.errores.join(", "))}` : `${esc(r.codigo || "sin código")} · costo ${q(r.costo)} · precio ${q(r.precio)}${r.exist !== null ? ` · existencia ${cant(r.exist)}` : ""}`}</small></div>
      <span class="pill" style="--c:${r.errores.length ? "var(--rojo)" : r.previo ? "var(--oro)" : "var(--verde)"}">${r.errores.length ? "Error" : r.previo ? "Actualiza" : "Nuevo"}</span></div>`).join("")}
      ${res.length > 80 ? `<small style="color:var(--suave)">…y ${res.length - 80} más</small>` : ""}</div>
    ${malos.length ? `<p class="imp-nota">Las filas con error no se importan. Corríjalas en el archivo y vuelva a subirlo si quiere incluirlas.</p>` : ""}
    <button class="btn" id="confirmarImp" style="width:100%;margin-top:12px" ${nuevos.length + act.length ? "" : "disabled"}>✓ Importar ${nuevos.length + act.length} producto(s)</button>`);
  $("#confirmarImp").onclick = () => guardarImportacion([...nuevos, ...act]);
}
async function guardarImportacion(lista) {
  const b = $("#confirmarImp"); b.disabled = true; b.textContent = "Guardando…";
  try {
    const ahora = Timestamp.now ? Timestamp.now() : Timestamp.fromDate(new Date());
    let lote = writeBatch(db), ops = 0;
    const enviar = async () => { if (ops) { await lote.commit(); lote = writeBatch(db); ops = 0; } };
    for (const r of lista) {
      const margen = r.costo > 0 ? Math.round((r.precio - r.costo) / r.costo * 1000) / 10 : 0;
      if (r.previo) {
        const cambios = { nombre: r.nombre, nombreBusqueda: r.nombre.toLowerCase(), costo: r.costo, precio: r.precio, margen, actualizado: ahora };
        if (r.codigo) cambios.codigo = r.codigo;
        ["categoria", "marca", "unidad", "proveedor"].forEach(k => { if (r[k]) cambios[k] = r[k]; });
        if (r.exist !== null) cambios.existencia = r.exist;
        if (r.minimo !== null) cambios.minimo = r.minimo;
        lote.update(doc(db, "productos", r.previo.id), cambios); ops++;
      } else {
        const ref = doc(collection(db, "productos"));
        lote.set(ref, { codigo: r.codigo, nombre: r.nombre, nombreBusqueda: r.nombre.toLowerCase(), categoria: r.categoria, marca: r.marca, unidad: r.unidad || "Unidad",
          costo: r.costo, precio: r.precio, margen, existencia: r.exist ?? 0, minimo: r.minimo ?? 0, proveedor: r.proveedor, actualizado: ahora }); ops++;
        if ((r.exist ?? 0) > 0) { lote.set(doc(collection(db, "movimientos")), { tipo: "entrada", productoId: ref.id, nombre: r.nombre, cantidad: r.exist, costo: r.costo,
          proveedor: r.proveedor, nota: "Importación desde archivo", nuevo: true, fecha: ahora, usuario: yo?.nombre || "" }); ops++; }
      }
      if (ops >= 400) await enviar();
    }
    await enviar();
    cerrarVentana(); aviso(`Listo: ${lista.length} producto(s) importados`);
  } catch (e) { b.disabled = false; b.textContent = "Reintentar"; aviso("No se pudo importar: " + e.message); }
}
