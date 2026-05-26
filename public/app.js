/* ═══════════════════════════════════════════════════════════
   SGTM GRADINS — app.js  v3  (layout identique Chambord)
   Paramètres Revit : BB POSE · BB FERR · BB COULAGE · BB_Bloc
   ME_ELEMENT SUB ZONE · ME_ELEMENT ZONE · YE_Zone
═══════════════════════════════════════════════════════════ */

const ETAT_COLORS = {
  'POSE':      { hex:'#2ecc71', label:'Posé'      },
  'POSÉ':      { hex:'#2ecc71', label:'Posé'      },
  'COULE':     { hex:'#3498db', label:'Coulé'     },
  'COULÉ':     { hex:'#3498db', label:'Coulé'     },
  'FERRAILLE': { hex:'#ffa017', label:'Ferraillé' },
  'FERRAILLÉ': { hex:'#ffa017', label:'Ferraillé' },
};
function colorForEtat(e) {
  const k = (e||'').toUpperCase().replace(/[ÉÈÊË]/g,'E').replace(/\s/g,'');
  return (ETAT_COLORS[k] || { hex:'#aaaaaa', label: e || '—' });
}

// ── Données fallback ───────────────────────────────────────
const STATIC_DATA = [
  { dbId:2001, typeCode:'GR', sousType:'BE',  famille:'Gradin', bloc:'1', niveau:'LT',    zone:'1',  yeZone:'Z1', etat:'POSE',      pose:1, coulage:1, ferraille:1, surface:12.5, volume:3.2 },
  { dbId:2002, typeCode:'GR', sousType:'BN',  famille:'Gradin', bloc:'1', niveau:'LT',    zone:'2',  yeZone:'Z1', etat:'POSE',      pose:1, coulage:1, ferraille:1, surface:11.8, volume:3.0 },
  { dbId:2003, typeCode:'GR', sousType:'BNE', famille:'Gradin', bloc:'1', niveau:'MT-04A',zone:'3',  yeZone:'Z2', etat:'COULE',     pose:0, coulage:1, ferraille:1, surface:14.2, volume:3.6 },
  { dbId:2004, typeCode:'GR', sousType:'BNW', famille:'Gradin', bloc:'1', niveau:'MT-04A',zone:'4',  yeZone:'Z2', etat:'FERRAILLE', pose:0, coulage:0, ferraille:1, surface:13.0, volume:3.3 },
  { dbId:2005, typeCode:'GR', sousType:'BS',  famille:'Gradin', bloc:'1', niveau:'UT-03C',zone:'5',  yeZone:'Z3', etat:'FERRAILLE', pose:0, coulage:0, ferraille:1, surface:10.5, volume:2.7 },
  { dbId:2006, typeCode:'GR', sousType:'BE',  famille:'Gradin', bloc:'2', niveau:'LT',    zone:'6',  yeZone:'Z1', etat:'POSE',      pose:1, coulage:1, ferraille:1, surface:12.0, volume:3.1 },
  { dbId:2007, typeCode:'GR', sousType:'BN',  famille:'Gradin', bloc:'2', niveau:'LT',    zone:'7',  yeZone:'Z2', etat:'POSE',      pose:1, coulage:1, ferraille:1, surface:11.5, volume:2.9 },
  { dbId:2008, typeCode:'GR', sousType:'BNE', famille:'Gradin', bloc:'2', niveau:'MT-04A',zone:'8',  yeZone:'Z3', etat:'COULE',     pose:0, coulage:1, ferraille:1, surface:13.5, volume:3.4 },
  { dbId:2009, typeCode:'GR', sousType:'BNW', famille:'Gradin', bloc:'2', niveau:'UT-03C',zone:'9',  yeZone:'Z3', etat:'FERRAILLE', pose:0, coulage:0, ferraille:1, surface:10.0, volume:2.5 },
  { dbId:2010, typeCode:'GR', sousType:'BS',  famille:'Gradin', bloc:'3', niveau:'LT',    zone:'10', yeZone:'Z4', etat:'POSE',      pose:1, coulage:1, ferraille:1, surface:12.2, volume:3.1 },
  { dbId:2011, typeCode:'GR', sousType:'BNE', famille:'Gradin', bloc:'3', niveau:'MT-04A',zone:'11', yeZone:'Z4', etat:'COULE',     pose:0, coulage:1, ferraille:1, surface:13.0, volume:3.3 },
  { dbId:2012, typeCode:'GR', sousType:'BS',  famille:'Gradin', bloc:'3', niveau:'UT-03C',zone:'12', yeZone:'Z5', etat:'FERRAILLE', pose:0, coulage:0, ferraille:1, surface: 9.8, volume:2.5 },
];

let allElements      = [];
let filteredElements = [];
let charts           = {};
let viewer           = null;
let tableData        = [];  // pour filterTable()

const sum = (arr, key) => arr.reduce((s, i) => s + (Number(i[key]) || 0), 0);

function niveauGroup(n) {
  return (n || '').split(/[-_]/)[0].trim().toUpperCase();
}
function naturalSort(a, b) {
  return a.localeCompare(b, 'fr', { numeric:true, sensitivity:'base' });
}

// ── INIT ──────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  document.getElementById('currentDate').textContent = new Date().toLocaleDateString('fr-FR');
  checkAuth();
  loadData();
  document.getElementById('btnHome')?.addEventListener('click', () => viewer?.fitToView());
  document.getElementById('btnFullscreen')?.addEventListener('click', () => {
    document.getElementById('viewer3d')?.requestFullscreen?.();
  });
});

// ── AUTH ──────────────────────────────────────────────────
async function checkAuth() {
  const badge = document.getElementById('accStatus');
  const label = document.getElementById('accLabel');
  const btnDeco = document.getElementById('btnDeconnect');
  try {
    const data = await fetch('/api/auth/status').then(r => r.json());
    if (data.connected) {
      badge.className = 'acc-pill acc-on';
      badge.style.cursor = 'default';
      badge.onclick = null;
      label.textContent = 'ACC connecté ✓';
      if (btnDeco) btnDeco.style.display = '';
      initViewer();
    } else {
      badge.className = 'acc-pill acc-off';
      label.textContent = 'Connexion en cours…';
      showViewerAutoLogin();
      setTimeout(() => { window.location.href = '/api/auth/login'; }, 1500);
    }
  } catch {
    badge.className = 'acc-pill acc-off';
    label.textContent = 'Reconnexion…';
    setTimeout(() => { window.location.href = '/api/auth/login'; }, 1500);
  }
}

// ── DATA ──────────────────────────────────────────────────
async function loadData() {
  try {
    const res  = await fetch('/api/properties');
    const data = await res.json();
    if (data.elements && data.elements.length >= 3) {
      allElements = data.elements.map(e => ({
        dbId:      e.dbId,
        name:      e.name || '',
        typeCode:  e.typeCode || '',
        famille:   e.famille || 'Gradin',
        bloc:      String(e.bloc      || '').trim(),
        niveau:    String(e.niveau    || '').trim().toUpperCase(),
        zone:      String(e.zone      || '').trim(),
        sousType:  String(e.sousType  || '').trim().toUpperCase(),
        yeZone:    String(e.yeZone    || '').trim(),
        etat:      String(e.etat      || '').trim().toUpperCase(),
        pose:      Number(e.pose),
        coulage:   Number(e.coulage),
        ferraille: Number(e.ferraille),
        surface:   parseFloat(e.surface) || 0,
        volume:    parseFloat(e.volume)  || 0,
      }));
    } else throw new Error('fallback');
  } catch {
    allElements = STATIC_DATA;
  }
  filteredElements = [...allElements];
  populateFilters();
  refresh();
}

// ── FILTRES ───────────────────────────────────────────────
function toggleDropdown(id) {
  const dd   = document.getElementById(id);
  const menu = dd.querySelector('.f-menu');
  const open = menu.classList.contains('open');
  document.querySelectorAll('.f-menu.open').forEach(m => m.classList.remove('open'));
  document.querySelectorAll('.f-dropdown.active').forEach(d => d.classList.remove('active'));
  if (!open) { menu.classList.add('open'); dd.classList.add('active'); }
}

function selectAll(menuId) {
  const menu  = document.getElementById(menuId);
  const boxes = menu.querySelectorAll('input[type="checkbox"]:not(.cb-selectall)');
  const all   = [...boxes].every(cb => cb.checked);
  boxes.forEach(cb => cb.checked = !all);
  const master = menu.querySelector('.cb-selectall');
  if (master) master.checked = !all;
  applyFilters();
}

function syncSelectAll(menuId) {
  const menu   = document.getElementById(menuId);
  const boxes  = [...menu.querySelectorAll('input[type="checkbox"]:not(.cb-selectall)')];
  const master = menu.querySelector('.cb-selectall');
  if (master) master.checked = boxes.length > 0 && boxes.every(cb => cb.checked);
  applyFilters();
}

function buildMenu(menuId, items) {
  return `<label class="f-item f-item-all">
    <input type="checkbox" class="cb-selectall" onchange="selectAll('${menuId}')"> Tout sélectionner
  </label><div class="f-divider"></div>` + items;
}

function populateFilters() {
  const blocs = [...new Set(allElements.map(e => e.bloc).filter(b => b && b.toUpperCase() !== 'TGCC'))].sort(naturalSort);
  document.getElementById('menuBloc').innerHTML = blocs.length
    ? buildMenu('menuBloc', blocs.map(b =>
        `<label class="f-item"><input type="checkbox" value="${b}" onchange="syncSelectAll('menuBloc')"> Bloc ${b}</label>`).join(''))
    : '<div style="padding:8px 12px;font-size:10px;color:#aaa">Aucun bloc</div>';

  // Zone → valeurs YE_Zone (paramètre Revit)
  const zones = [...new Set(allElements.map(e => e.yeZone).filter(Boolean))].sort(naturalSort);
  document.getElementById('menuZone').innerHTML = zones.length
    ? buildMenu('menuZone', zones.map(z =>
        `<label class="f-item"><input type="checkbox" value="${z}" onchange="syncSelectAll('menuZone')"> ${z}</label>`).join(''))
    : '<div style="padding:8px 12px;font-size:10px;color:#aaa">Aucune zone</div>';
}

function getChecked(menuId) {
  return [...document.querySelectorAll(`#${menuId} input[type="checkbox"]:checked:not(.cb-selectall)`)].map(cb => cb.value);
}

function updateBadge(id, values) {
  const el = document.getElementById(id);
  if (!el) return;
  if (values.length) { el.textContent = values.length; el.classList.add('visible'); }
  else               { el.textContent = '';             el.classList.remove('visible'); }
}

let activeNiveaux = new Set();
function toggleNiveau(n) {
  if (activeNiveaux.has(n)) activeNiveaux.delete(n);
  else activeNiveaux.add(n);
  document.querySelectorAll('.btn-niv').forEach(b =>
    b.classList.toggle('active', activeNiveaux.has(b.dataset.niv)));
  updateBadge('badgeNiveau', [...activeNiveaux]);
  applyFilters();
}

function applyFilters() {
  const blocs = getChecked('menuBloc');
  const zones = getChecked('menuZone');
  const etats = getChecked('menuEtat');
  updateBadge('badgeBloc', blocs);
  updateBadge('badgeZone', zones);
  updateBadge('badgeEtat', etats);

  filteredElements = allElements.filter(e => {
    const okBloc   = !blocs.length  || blocs.includes(e.bloc);
    const okZone   = !zones.length  || zones.includes(e.yeZone);
    const okNiveau = !activeNiveaux.size || [...activeNiveaux].some(n => e.niveau.startsWith(n));
    const okEtat   = !etats.length  || etats.some(et => {
      const k = (e.etat||'').toUpperCase().replace(/[ÉÈÊË]/g,'E');
      return k === et;
    });
    return okBloc && okZone && okNiveau && okEtat;
  });
  refresh();
  updateViewerHighlight();
}

function resetFilters() {
  document.querySelectorAll('.f-menu input[type="checkbox"]').forEach(cb => cb.checked = false);
  activeNiveaux.clear();
  document.querySelectorAll('.btn-niv').forEach(b => b.classList.remove('active'));
  ['badgeBloc','badgeZone','badgeNiveau','badgeEtat'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.textContent = ''; el.classList.remove('visible'); }
  });
  filteredElements = [...allElements];
  _activeRow = null;
  closeDetail();
  refresh();
  resetViewerHighlight();
}

// ── REFRESH ───────────────────────────────────────────────
function refresh() {
  const n = filteredElements.length;
  document.getElementById('elementCount').textContent = `${n.toLocaleString('fr-FR')} éléments`;
  updateKPIs();
  updateCharts();
  updateTable();
}

// ── KPIs ──────────────────────────────────────────────────
function updateKPIs() {
  const all   = filteredElements;          // réactif au filtre actif
  const total = all.length;
  const poses   = all.filter(e => e.pose    === 1).length;
  const coulages= all.filter(e => e.coulage === 1 && e.pose === 0).length;
  const ferrs   = all.filter(e => e.ferraille === 1 && e.coulage === 0 && e.pose === 0).length;
  const pct     = total ? Math.round(poses / total * 100) : 0;

  const $ = id => document.getElementById(id);
  if ($('kpiPct'))    $('kpiPct').textContent    = `${pct}%`;
  if ($('kpiTotal'))  $('kpiTotal').textContent  = total.toLocaleString('fr-FR');
  if ($('kpiPose'))   $('kpiPose').textContent   = poses.toLocaleString('fr-FR');
  if ($('kpiCoulage'))$('kpiCoulage').textContent= coulages.toLocaleString('fr-FR');
  if ($('kpiFerr'))   $('kpiFerr').textContent   = ferrs.toLocaleString('fr-FR');
  // card 4 duplicates
  if ($('kpiTotal2')) $('kpiTotal2').textContent = total.toLocaleString('fr-FR');
  if ($('kpiPose2'))  $('kpiPose2').textContent  = poses.toLocaleString('fr-FR');

  // Comptes basés sur l'état dominant (exclusif) pour les jauges
  const norm = (e) => (e.etat||'').toUpperCase().replace(/[ÉÈÊË]/g,'E').replace(/\s/g,'');
  const posesI   = all.filter(e => norm(e) === 'POSE').length;
  const coulagesI= all.filter(e => norm(e) === 'COULE').length;
  const ferrsI   = all.filter(e => norm(e) === 'FERRAILLE').length;
  const pctC = total ? Math.round(coulagesI / total * 100) : 0;
  const pctF = total ? Math.round(ferrsI    / total * 100) : 0;
  const tot$ = total.toLocaleString('fr-FR');

  // ── Helpers ────────────────────────────────────────────
  const set$ = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  const gData = (v, t, col) => ({
    datasets: [{ data: [v, Math.max(0, t - v)], backgroundColor: [col, 'rgba(200,200,200,0.15)'], borderWidth: 0 }]
  });
  const gOpts = () => ({
    rotation: -90, circumference: 180, cutout: '74%',
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false }, tooltip: { enabled: false } },
    animation: { duration: 550, easing: 'easeInOutQuart' },
  });

  // ── Card 1 : Posé = demi-jauge, Coulé/Ferraillé = anneau complet
  const gOptsRing = () => ({          // anneau 360°
    cutout: '68%',
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false }, tooltip: { enabled: false } },
    animation: { duration: 550, easing: 'easeInOutQuart' },
  });

  mkChart('chartGaugePose',  'doughnut', gData(posesI,   total, '#2ecc71'), gOpts()); // demi-jauge
  mkChart('chartGaugeCoule', 'doughnut', gData(coulagesI, total, '#3498db'), gOpts()); // demi-jauge
  mkChart('chartGaugeFerr',  'doughnut', gData(ferrsI,    total, '#ffa017'), gOpts()); // demi-jauge

  set$('kpiPose',       posesI.toLocaleString('fr-FR'));
  set$('kpiPct',        `${pct}%`);
  set$('kpiTotal',      tot$);
  set$('kpiCoulage',    coulagesI.toLocaleString('fr-FR'));
  set$('kpiPctCoule',   `${pctC}%`);
  set$('kpiTotalCoule', tot$);
  set$('kpiFerr',       ferrsI.toLocaleString('fr-FR'));
  set$('kpiPctFerr',    `${pctF}%`);
  set$('kpiTotalFerr',  tot$);
}

// ── CHARTS ────────────────────────────────────────────────
const TT  = { backgroundColor:'#1a1a1a', titleColor:'#ffffff', bodyColor:'#aaaaaa', borderColor:'#333', borderWidth:1, padding:10, cornerRadius:6 };
const LEG = { labels:{ color:'#6b7280', font:{ size:10 }, boxWidth:10, padding:10 } };

function mkChart(id, type, data, options) {
  if (charts[id]) { charts[id].destroy(); delete charts[id]; }
  const canvas = document.getElementById(id);
  if (!canvas) return null;
  charts[id] = new Chart(canvas, { type, data, options });
  return charts[id];
}

// Clic sur ligne du tableau → filtre + panneau de détail + highlight
let _activeRow = null;
function onRowClick(niv, pose, coule, ferr) {
  // Highlight de la ligne sélectionnée
  document.querySelectorAll('#tablePoseBody tr').forEach(tr => {
    const isThis = tr.dataset.niv === niv;
    tr.classList.toggle('tr-active', isThis);
  });
  _activeRow = niv;
  showDetail(`Niveau : ${niv}`, pose, coule, ferr);
  filterByNiveau(niv);
}

function updateCharts() {
  const all   = filteredElements;          // réactif au filtre actif
  const total = all.length;
  if (!total) return;

  // ── Bar horizontal : par Niveau — LT / MT / UT uniquement ─
  // Source : ME_ELEMENT SUB ZONE  |  2 séries : Posé + Coulé
  const NIV_ORDER = ['MT', 'LT', 'UT'];
  const niveaux   = NIV_ORDER.filter(n => all.some(e => niveauGroup(e.niveau) === n));

  const nivPose  = niveaux.map(n => all.filter(e => niveauGroup(e.niveau)===n && e.pose===1).length);
  const nivCoule = niveaux.map(n => all.filter(e => niveauGroup(e.niveau)===n && e.coulage===1).length);
  const nivFerr  = niveaux.map(n => all.filter(e => niveauGroup(e.niveau)===n && e.ferraille===1).length);

  mkChart('chartBarNiveau', 'bar', {
    labels: niveaux,
    datasets: [
      { label:'Coulé',     data: nivCoule, backgroundColor:'#00b4d8', borderRadius:3, barThickness:13 },
      { label:'Posé',      data: nivPose,  backgroundColor:'#2ecc71', borderRadius:3, barThickness:13 },
      { label:'Ferraillé', data: nivFerr,  backgroundColor:'#ffa017', borderRadius:3, barThickness:13 },
    ]
  }, {
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    onClick: (evt, elements) => {
      if (!elements.length) return;
      const n = niveaux[elements[0].index];
      showDetail(
        `Niveau : ${n}`,
        all.filter(e => niveauGroup(e.niveau)===n && e.pose===1).length,
        all.filter(e => niveauGroup(e.niveau)===n && e.coulage===1).length,
        all.filter(e => niveauGroup(e.niveau)===n && e.ferraille===1).length
      );
      filterByNiveau(n);
    },
    plugins: {
      legend: { ...LEG, position:'top' },
      tooltip: { ...TT, callbacks: {
        title: ctx => `Niveau ${ctx[0].label}`,
        label: ctx => ` ${ctx.dataset.label} : ${ctx.parsed.x.toLocaleString('fr-FR')}`,
      }}
    },
    scales: {
      x: {
        grid: { color:'#eeeeee' },
        ticks: {
          color:'#9ca3af', font:{ size:9 },
          callback: v => v >= 1000 ? (v/1000)+'K' : v,
        },
      },
      y: {
        ticks: { color:'#1a1a1a', font:{ size:12, weight:'700' } }
      }
    }
  });

  // ── Bar vertical : par Bloc ──────────────────────────────
  const blocs = [...new Set(all.map(e => e.bloc).filter(b => b && b.toUpperCase() !== 'TGCC'))].sort(naturalSort);
  mkChart('chartBarBloc', 'bar', {
    labels: blocs.map(b => `Bloc ${b}`),
    datasets: [
      { label:'Posé',      data: blocs.map(b => all.filter(e => e.bloc===b && e.pose===1).length),      backgroundColor:'#2ecc71', borderRadius:4, barThickness:14 },
      { label:'Coulé',     data: blocs.map(b => all.filter(e => e.bloc===b && e.coulage===1).length),   backgroundColor:'#3498db', borderRadius:4, barThickness:14 },
      { label:'Ferraillé', data: blocs.map(b => all.filter(e => e.bloc===b && e.ferraille===1).length), backgroundColor:'#ffa017', borderRadius:4, barThickness:14 },
    ]
  }, {
    responsive: true, maintainAspectRatio: false,
    onClick: (evt, elements) => {
      if (!elements.length) return;
      const b = blocs[elements[0].index];
      const pose  = all.filter(e => e.bloc===b && e.pose===1).length;
      const coule = all.filter(e => e.bloc===b && e.coulage===1).length;
      const ferr  = all.filter(e => e.bloc===b && e.ferraille===1).length;
      showDetail(`Bloc : ${b}`, pose, coule, ferr);
      filterByBloc(b);  // filtre le tableau sur ce bloc
    },
    plugins: { legend:{ ...LEG, position:'top' }, tooltip:{ ...TT } },
    scales: {
      x: { ticks:{ color:'#374151', font:{size:10} } },
      y: { grid:{ color:'#f3f4f6' }, ticks:{ color:'#9ca3af', font:{size:9} } }
    }
  });

  // ── Donut large : posés par YE_Zone ─────────────────────
  const yeKeys = [...new Set(all.map(e => e.yeZone).filter(Boolean))].sort(naturalSort);
  const PAL    = ['#ffa017','#2ecc71','#3498db','#e74c3c','#9b59b6','#1abc9c','#e67e22','#2c3e50','#f39c12','#27ae60','#8e44ad','#2980b9'];

  // données complètes par zone
  const yeStats = yeKeys.map(k => ({
    key:      k,
    total:    all.filter(e => e.yeZone === k).length,
    pose:     all.filter(e => e.yeZone === k && e.pose === 1).length,
    coulage:  all.filter(e => e.yeZone === k && e.coulage === 1).length,
    ferraille:all.filter(e => e.yeZone === k && e.ferraille === 1).length,
    color:    PAL[yeKeys.indexOf(k) % PAL.length],
  }));

  // Total general
  const $ = id => document.getElementById(id);
  if ($('kpiTotal2')) $('kpiTotal2').textContent = all.length.toLocaleString('fr-FR');

  if (yeStats.length > 0) {
    const chart = mkChart('chartDonutYEZone', 'doughnut', {
      labels: yeStats.map(y => y.key),
      datasets: [{
        data: yeStats.map(y => y.pose || y.total), // si aucun posé, afficher total
        backgroundColor: yeStats.map(y => y.color),
        borderWidth: 2, borderColor: '#fff', hoverOffset: 6,
      }]
    }, {
      responsive: true, maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: { display: false },
        tooltip: { ...TT, callbacks: {
          title: ctx => ctx[0].label,
          label: ctx => {
            const y = yeStats[ctx.dataIndex];
            return [`  Posé: ${y.pose}`, `  Coulé: ${y.coulage}`, `  Ferraillé: ${y.ferraille}`, `  Total: ${y.total}`];
          }
        }}
      },
      onClick: (evt, elements) => {
        if (!elements.length) return;
        const y = yeStats[elements[0].index];
        showDetail(`Zone YE : ${y.key}`, y.pose, y.coulage, y.ferraille);
        // filtrer par yeZone
        filterByYeZone(y.key);
      }
    });

    // Légende interactive
    const legend = document.getElementById('donutLegend');
    if (legend) {
      legend.innerHTML = yeStats.map((y, i) =>
        `<div class="dl-item" id="dl_${i}" onclick="clickZoneLegend(${i})">
           <span class="dl-dot" style="background:${y.color}"></span>
           <span class="dl-name">${y.key}</span>
           <span class="dl-count">${y.pose}</span>
         </div>`
      ).join('');
    }
  }
}

// ── TABLEAU AVANCEMENT ────────────────────────────────────
function buildTableGroups(src, allData, keyFn) {
  const groups = {};
  allData.forEach(e => {
    const k = keyFn(e) || '—';
    if (!groups[k]) groups[k] = { total:0, pose:0, coulage:0, ferraille:0, sousTypes: new Set() };
    groups[k].total++;
    if (e.sousType) groups[k].sousTypes.add(e.sousType);
  });
  src.forEach(e => {
    const k = keyFn(e) || '—';
    if (!groups[k]) return;
    if (e.pose === 1)      groups[k].pose++;
    if (e.coulage === 1)   groups[k].coulage++;
    if (e.ferraille === 1) groups[k].ferraille++;
  });
  Object.values(groups).forEach(g => {
    g.sousTypes = [...g.sousTypes].sort().join(', ') || '—';
  });
  return Object.entries(groups).sort(([a],[b]) => a.localeCompare(b,'fr',{numeric:true}));
}

function updateTable() {
  const src = filteredElements;
  const all = allElements;
  const NIV_KEEP  = new Set(['LT', 'MT', 'UT']);
  const NIV_ORDER = ['LT', 'MT', 'UT'];
  const raw = buildTableGroups(src, all, e => niveauGroup(e.niveau));
  // garder uniquement LT / MT / UT, dans l'ordre fixé
  tableData = raw
    .filter(([k]) => NIV_KEEP.has(k))
    .sort(([a], [b]) => NIV_ORDER.indexOf(a) - NIV_ORDER.indexOf(b));
  renderTableRows(tableData, '');
}

function filterTable() {
  const q = (document.getElementById('tblSearch')?.value || '').toLowerCase();
  renderTableRows(tableData, q);
}

function renderTableRows(rows, query) {
  const filtered = query ? rows.filter(([k]) => k.toLowerCase().includes(query)) : rows;
  let tTot=0, tPose=0, tCoule=0, tFerr=0;

  document.getElementById('tablePoseBody').innerHTML = filtered.map(([k,g]) => {
    const pct = g.total ? Math.round(g.pose/g.total*100) : 0;
    const col = pct >= 80 ? '#2ecc71' : pct >= 40 ? '#ffa017' : '#e74c3c';
    tTot+=g.total; tPose+=g.pose; tCoule+=g.coulage; tFerr+=g.ferraille;
    const isActive = k === _activeRow ? ' tr-active' : '';
    return `<tr class="${isActive}" data-niv="${k}"
              onclick="onRowClick('${k}',${g.pose},${g.coulage},${g.ferraille})">
      <td class="td-niveau">${k}</td>
      <td class="td-total">${g.total.toLocaleString('fr-FR')}</td>
      <td class="td-pose">${g.pose.toLocaleString('fr-FR')}</td>
      <td class="td-coule">${g.coulage.toLocaleString('fr-FR')}</td>
      <td class="td-ferr">${g.ferraille.toLocaleString('fr-FR')}</td>
      <td><div class="pct-cell">
        <span class="pct-dot" style="background:${col}"></span>
        <div class="pct-track-s"><div class="pct-fill-s" style="width:${pct}%;background:${col}"></div></div>
        <span class="pct-txt">${pct}%</span>
      </div></td>
    </tr>`;
  }).join('');

  const pctT = tTot ? Math.round(tPose/tTot*100) : 0;
  document.getElementById('tablePoseFoot').innerHTML =
    `<tr class="tfoot-total">
      <td>TOTAL</td>
      <td>${tTot.toLocaleString('fr-FR')}</td>
      <td class="td-pose">${tPose.toLocaleString('fr-FR')}</td>
      <td class="td-coule">${tCoule.toLocaleString('fr-FR')}</td>
      <td class="td-ferr">${tFerr.toLocaleString('fr-FR')}</td>
      <td>${pctT}%</td>
    </tr>`;

  // table 2 (cachée / impression)
  const rows2 = buildTableGroups(filteredElements, allElements, e => e.zone);
  let t2=''; rows2.forEach(([k,g]) => {
    const pct = g.total ? Math.round(g.pose/g.total*100) : 0;
    t2+=`<tr><td>${k}</td><td>${g.total}</td><td>${g.pose}</td><td>${g.coulage}</td><td>${g.ferraille}</td><td>${pct}%</td></tr>`;
  });
  document.getElementById('tableSousTypeBody').innerHTML = t2;
}

function filterByNiveau(niv) {
  activeNiveaux.clear();
  activeNiveaux.add(niv);
  document.querySelectorAll('.btn-niv').forEach(b =>
    b.classList.toggle('active', b.dataset.niv === niv));
  updateBadge('badgeNiveau', [niv]);
  applyFilters();
}

// ── Panneau de détail (au-dessus du tableau) ──────────────
function showDetail(title, pose, coule, ferr) {
  const panel = document.getElementById('detailPanel');
  if (!panel) return;
  document.getElementById('detailTitle').textContent  = title;
  document.getElementById('detailPose').textContent   = pose.toLocaleString('fr-FR');
  document.getElementById('detailCoule').textContent  = coule.toLocaleString('fr-FR');
  document.getElementById('detailFerr').textContent   = ferr.toLocaleString('fr-FR');
  panel.style.display = '';
}

function closeDetail() {
  const panel = document.getElementById('detailPanel');
  if (panel) panel.style.display = 'none';
}

// Clic sur légende donut zone
let _yeStatsCache = [];
function clickZoneLegend(i) {
  const all = allElements;
  const yeKeys = [...new Set(all.map(e => e.yeZone).filter(Boolean))].sort(naturalSort);
  if (i >= yeKeys.length) return;
  const k = yeKeys[i];
  const pose     = all.filter(e => e.yeZone===k && e.pose===1).length;
  const coule    = all.filter(e => e.yeZone===k && e.coulage===1).length;
  const ferr     = all.filter(e => e.yeZone===k && e.ferraille===1).length;
  showDetail(`Zone YE : ${k}`, pose, coule, ferr);
  filterByYeZone(k);
  // highlight légende
  document.querySelectorAll('.dl-item').forEach((el,j) => el.classList.toggle('active', j===i));
}

// ── Filtres directs par clic graphe ──────────────────────
function filterByBloc(b) {
  filteredElements = allElements.filter(e => e.bloc === b);
  document.getElementById('elementCount').textContent =
    `${filteredElements.length.toLocaleString('fr-FR')} éléments (Bloc ${b})`;
  refresh();               // gauge + charts + tableau tout mis à jour
  updateViewerHighlight();
}

function filterByYeZone(k) {
  filteredElements = allElements.filter(e => e.yeZone === k);
  document.getElementById('elementCount').textContent =
    `${filteredElements.length.toLocaleString('fr-FR')} éléments (Zone ${k})`;
  refresh();               // gauge + charts + tableau tout mis à jour
  updateViewerHighlight();
}

// ── VIEWER ────────────────────────────────────────────────
async function initViewer() {
  try {
    const tokenResp = await fetch('/api/token');
    if (!tokenResp.ok) throw new Error('token');
    const { access_token } = await tokenResp.json();

    Autodesk.Viewing.Initializer({
      env: 'AutodeskProduction2', api: 'streamingV2',
      getAccessToken: (cb) => cb(access_token, 3600),
    }, async () => {
      const container = document.getElementById('viewer3d');
      viewer = new Autodesk.Viewing.GuiViewer3D(container);
      viewer.start();

      const { urn, viewableGuid } = await fetch('/api/model-urn').then(r => r.json());
      document.getElementById('viewerMsg').textContent = 'Chargement de la maquette gradins…';

      Autodesk.Viewing.Document.load('urn:' + urn, (doc) => {
        const items = doc.getRoot().search({ type:'geometry', guid: viewableGuid });
        const view  = items.length ? items[0] : doc.getRoot().getDefaultGeometry();
        viewer.loadDocumentNode(doc, view).then(() => {
          const ph = document.getElementById('viewerPlaceholder');
          if (ph) ph.classList.add('hidden');
          viewer.fitToView();
          if (filteredElements.length > 0) updateViewerHighlight();
        });
      }, (code, msg) => {
        document.getElementById('viewerMsg').textContent = `Erreur viewer: ${msg}`;
      });
    });
  } catch (err) {
    document.getElementById('viewerMsg').textContent = 'Connexion requise — ' + err.message;
  }
}

function showViewerAutoLogin() {
  const ph = document.getElementById('viewerPlaceholder');
  if (ph) {
    document.getElementById('viewerMsg').textContent = 'Redirection vers Autodesk…';
  }
}

function hexToVec4(hex) {
  const r = parseInt(hex.slice(1,3),16)/255;
  const g = parseInt(hex.slice(3,5),16)/255;
  const b = parseInt(hex.slice(5,7),16)/255;
  return new THREE.Vector4(r, g, b, 0.9);
}

function updateViewerHighlight() {
  if (!viewer) return;
  const src = filteredElements.length < allElements.length ? filteredElements : allElements;
  const ids = src.map(e => e.dbId);
  if (filteredElements.length < allElements.length) viewer.isolate(ids);
  else viewer.isolate([]);
  viewer.clearThemingColors();
  src.forEach(e => viewer.setThemingColor(e.dbId, hexToVec4(colorForEtat(e.etat).hex)));
}

function resetViewerHighlight() {
  if (!viewer) return;
  viewer.isolate([]);
  viewer.clearThemingColors();
  viewer.fitToView();
}
