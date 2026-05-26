require('dotenv').config();
const express = require('express');
const fetch   = require('node-fetch');
const path    = require('path');
const fs      = require('fs');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

const {
  APS_CLIENT_ID,
  APS_CLIENT_SECRET,
  APS_CALLBACK_URL = 'http://localhost:3001/api/auth/callback',
  PORT = 3001,
} = process.env;

// ── Maquette Gradins ──────────────────────────────────────────────────────────
const LINEAGE_URN   = 'urn:adsk.wipprod:dm.lineage:m2FmR04HTsWuBbzlpP5Ocw';
const VIEWABLE_GUID = '6c129224-1ba8-94ad-7e53-56ed6418e517';
const PROJECT_ID    = '34c7de6e-c8f0-4545-aa61-c4fd3adaa031';

// Résolution automatique de la version URN
let _versionUrnCache = null;
async function getDerivativeUrn(token) {
  if (_versionUrnCache) return _versionUrnCache;
  try {
    const accProjId = 'b.' + PROJECT_ID;
    const url = `https://developer.api.autodesk.com/data/v1/projects/${accProjId}/items/${encodeURIComponent(LINEAGE_URN)}/versions`;
    const resp = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
    if (resp.ok) {
      const json = await resp.json();
      if (json.data && json.data.length > 0) {
        const versionUrn = json.data[0].id;
        _versionUrnCache = Buffer.from(versionUrn).toString('base64')
          .replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');
        DERIVATIVE_URN = _versionUrnCache;
        console.log('[URN] Version résolue ✓');
        return _versionUrnCache;
      }
    }
  } catch(e) { console.warn('[URN] Fallback lineage:', e.message); }
  _versionUrnCache = Buffer.from(LINEAGE_URN).toString('base64')
    .replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');
  DERIVATIVE_URN = _versionUrnCache;
  console.log('[URN] Fallback lineage URN');
  return _versionUrnCache;
}

let DERIVATIVE_URN = Buffer.from(LINEAGE_URN).toString('base64')
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

console.log('[Config] URN gradins:', DERIVATIVE_URN);

// ── Session persistante (survit aux redémarrages) ─────────────────────────────
const SESSION_FILE = path.join(__dirname, '../.session.json');

function saveSession(s) {
  try { fs.writeFileSync(SESSION_FILE, JSON.stringify(s), 'utf8'); } catch(e) { console.warn('[Session] Impossible de sauvegarder:', e.message); }
}

function loadSession() {
  try {
    if (fs.existsSync(SESSION_FILE)) {
      const s = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
      console.log('[Session] Session chargée depuis fichier ✓');
      return s;
    }
  } catch(e) { console.warn('[Session] Erreur lecture:', e.message); }
  return { token: null, refreshToken: null, expiresAt: 0 };
}

let session = loadSession();

// ── Token 3-legged ────────────────────────────────────────────────────────────
async function getValidToken() {
  // Token encore valide
  if (session.token && Date.now() < session.expiresAt) return session.token;

  // Rafraîchir via refresh_token
  if (session.refreshToken) {
    console.log('[Auth] Rafraîchissement du token...');
    const resp = await fetch('https://developer.api.autodesk.com/authentication/v2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type:    'refresh_token',
        refresh_token: session.refreshToken,
        client_id:     APS_CLIENT_ID,
        client_secret: APS_CLIENT_SECRET,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      session = {
        token:        data.access_token,
        refreshToken: data.refresh_token || session.refreshToken,
        expiresAt:    Date.now() + (data.expires_in - 60) * 1000,
      };
      saveSession(session);
      console.log('[Auth] Token rafraîchi ✓');
      return session.token;
    } else {
      console.warn('[Auth] Refresh échoué, reconnexion requise');
      session = { token: null, refreshToken: null, expiresAt: 0 };
      saveSession(session);
    }
  }
  throw new Error('NON_AUTHENTIFIE');
}

// ══ AUTH ══════════════════════════════════════════════════════════════════════

app.get('/api/auth/login', (_req, res) => {
  const url = new URL('https://developer.api.autodesk.com/authentication/v2/authorize');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id',     APS_CLIENT_ID);
  url.searchParams.set('redirect_uri',  APS_CALLBACK_URL);
  url.searchParams.set('scope',         'data:read viewables:read');
  res.redirect(url.toString());
});

app.get('/api/auth/callback', async (req, res) => {
  const { code } = req.query;
  if (!code) return res.status(400).send('Code manquant');
  try {
    const resp = await fetch('https://developer.api.autodesk.com/authentication/v2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type:    'authorization_code',
        code,
        client_id:     APS_CLIENT_ID,
        client_secret: APS_CLIENT_SECRET,
        redirect_uri:  APS_CALLBACK_URL,
      }),
    });
    if (!resp.ok) throw new Error(`${resp.status} — ${await resp.text()}`);
    const data = await resp.json();
    session = {
      token:        data.access_token,
      refreshToken: data.refresh_token,
      expiresAt:    Date.now() + (data.expires_in - 60) * 1000,
    };
    saveSession(session);
    // Réinitialiser le cache URN pour recharger avec le nouveau token
    _versionUrnCache = null;
    console.log('[Auth] Connecté et session sauvegardée ✓');
    res.redirect('/');
  } catch (err) {
    console.error('[Auth] Callback error:', err.message);
    res.redirect('/?error=' + encodeURIComponent(err.message));
  }
});

app.get('/api/auth/status', (_req, res) => {
  const connected = !!(session.token || session.refreshToken);
  res.json({ connected });
});

app.get('/api/token', async (_req, res) => {
  try { res.json({ access_token: await getValidToken(), expires_in: 3600 }); }
  catch { res.status(401).json({ error: 'NON_AUTHENTIFIE' }); }
});

app.get('/api/model-urn', async (_req, res) => {
  try {
    const token = await getValidToken();
    const urn   = await getDerivativeUrn(token);
    res.json({ urn, viewableGuid: VIEWABLE_GUID });
  } catch {
    res.json({ urn: DERIVATIVE_URN, viewableGuid: VIEWABLE_GUID });
  }
});

// ══ /api/properties — lit les gradins depuis Revit ════════════════════════════
app.get('/api/properties', async (_req, res) => {
  try {
    const token = await getValidToken();
    await getDerivativeUrn(token);

    // Metadata
    const metaResp = await fetch(
      `https://developer.api.autodesk.com/modelderivative/v2/designdata/${DERIVATIVE_URN}/metadata`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!metaResp.ok) {
      const txt = await metaResp.text();
      console.log('[Metadata] Error:', metaResp.status, txt.slice(0,200));
      return res.status(metaResp.status).json({ error: `Metadata: ${metaResp.status}` });
    }
    const metaData = await metaResp.json();
    console.log('[Metadata]', JSON.stringify(metaData).slice(0,300));

    const metaList = (metaData.data && metaData.data.metadata) || [];
    let guid = metaList.find(m => m.guid === VIEWABLE_GUID)?.guid
            || metaList.find(m => m.role === '3d')?.guid
            || metaList[0]?.guid
            || VIEWABLE_GUID;

    console.log('[Properties] Using guid:', guid);

    // Properties
    const propsResp = await fetch(
      `https://developer.api.autodesk.com/modelderivative/v2/designdata/${DERIVATIVE_URN}/metadata/${guid}/properties?forceget=true`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!propsResp.ok) {
      const txt = await propsResp.text();
      return res.status(propsResp.status).json({ error: `Properties: ${propsResp.status} — ${txt.slice(0,200)}` });
    }

    const propsData  = await propsResp.json();
    const collection = (propsData.data && propsData.data.collection) || [];
    const elements   = [];

    function normKey(s) { return String(s).replace(/[^a-z0-9]/gi,'').toLowerCase(); }
    function buildPropMap(properties) {
      const map = {};
      for (const group of Object.values(properties || {})) {
        if (typeof group !== 'object' || group === null) continue;
        for (const [k,v] of Object.entries(group)) map[normKey(k)] = v;
      }
      return (name) => map[normKey(name)];
    }
    function toBool(v) {
      if (v === null || v === undefined || v === '') return 0;
      if (v === 1 || v === true) return 1;
      const s = String(v).trim().toLowerCase();
      return (s === 'yes' || s === '1' || s === 'true' || s === 'oui') ? 1 : 0;
    }
    function toNum(v) {
      const s = String(v||'').replace(/[^0-9.\-]/g,'');
      return parseFloat(s) || 0;
    }

    const ETAT_CONNUS = new Set(['POSE','POSÉ','COULE','COULÉ','PREFABRIQUE','PRÉFABRIQUÉ','FERRAILLE','FERRAILLÉ']);
    const dimCounts   = {};

    for (const obj of collection) {
      const P = buildPropMap(obj.properties);

      // ── États depuis paramètres BB (priorité) puis fallback OO ───────────────
      const poseBB    = toBool(P('BB POSE')    || P('BB_POSE'));
      const ferrBB    = toBool(P('BB FERR')    || P('BB_FERR'));
      const coulageBB = toBool(P('BB COULAGE') || P('BB_COULAGE'));

      const pose      = poseBB    || toBool(P('OOP-POSE')        || P('POSE'));
      const ferraille = ferrBB    || toBool(P('OOP-FERRAILLE')   || P('FERRAILLE'));
      const coulage   = coulageBB || toBool(P('OOP-PREFABRIQUE') || P('PREFABRIQUE'));

      // ── État global (le plus avancé) ─────────────────────────────────────────
      let etatRaw = '';
      if (poseBB || ferrBB || coulageBB) {
        if (poseBB)         etatRaw = 'POSE';
        else if (coulageBB) etatRaw = 'COULE';
        else if (ferrBB)    etatRaw = 'FERRAILLE';
      } else {
        // Scan fuzzy sur clés "ooeta..." (fallback)
        outer: for (const group of Object.values(obj.properties || {})) {
          if (typeof group !== 'object' || !group) continue;
          for (const [k, v] of Object.entries(group)) {
            const kn = normKey(k);
            const vs = String(v||'').trim().toUpperCase();
            if (kn.startsWith('ooeta') && ETAT_CONNUS.has(vs)) {
              etatRaw = vs; break outer;
            }
          }
        }
        if (!etatRaw) {
          const raw = String(
            P("OO-ETAT D'AVENCEMENT 1") || P("OO-ETAT D'AVENCEMENT") ||
            P("OO-ETAT DAVENCEMENT 1")  || P("ETAT D'AVANCEMENT")    ||
            P('ETAT') || ''
          ).trim().toUpperCase();
          etatRaw = raw.replace(/[ÉÈÊË]/g,'E').replace(/[ÀÂÄÃ]/g,'A');
        }
      }

      // ── Position — BB_Bloc pour bloc, ME_ELEMENT SUB ZONE pour niveau ────────
      const bloc    = String(P('BB_Bloc') || P('BB BLOC') || P('OO_Bloc') || P('BLOC') || '').trim();
      const niveau  = String(P('ME_ELEMENT SUB ZONE') || P('ME_ELEMENT SUBZONE') || P('NIVEAU') || P('Level') || '').trim().toUpperCase();
      const zone    = String(P('ME_ELEMENT ZONE') || P('OOP_Zone') || P('OO_Zone') || '').trim();
      const famille  = String(P('OOP_Type') || P('Type') || 'Gradin').trim();
      const subType  = String(P('ME_ELEMENT TYPE') || '').trim().toUpperCase();
      const sousType = String(
        P('ME_ELEMENT SUB TYPE') || P('ME_ELEMENT SUBTYPE') ||
        P('ME_ELEMENT ZONE')     || P('OOP_Zone')           || ''
      ).trim().toUpperCase();
      const yeZone   = String(P('YE_Zone') || P('YE Zone') || P('YE ZONE') || P('YE_ZONE') || '').trim();

      // ── Quantités ─────────────────────────────────────────────────────────────
      const surface = toNum(P('ME_AREA')   || P('Area'));
      const volume  = toNum(P('ME_VOLUME') || P('Volume'));

      if (!obj.name && !bloc && !niveau && !etatRaw) continue;

      // Comptage par niveau
      if (niveau) {
        if (!dimCounts[niveau]) dimCounts[niveau] = { count:0, pose:0, coulage:0, ferraille:0 };
        dimCounts[niveau].count++;
        if (pose)      dimCounts[niveau].pose++;
        if (coulage)   dimCounts[niveau].coulage++;
        if (ferraille) dimCounts[niveau].ferraille++;
      }

      elements.push({
        dbId: obj.objectid, name: obj.name || '',
        typeCode: subType, sousType, famille,
        bloc, niveau, zone, yeZone,
        etat: etatRaw,
        pose, coulage, ferraille,
        surface, volume,
      });
    }

    console.log(`[Properties] ${elements.length} gradins trouvés`);
    res.json({ total: elements.length, elements, dimCounts });

  } catch (err) {
    console.error('[Properties]', err.message);
    res.status(err.message === 'NON_AUTHENTIFIE' ? 401 : 500).json({ error: err.message });
  }
});

// ── Debug : liste toutes les vues ─────────────────────────────────────────────
app.get('/api/list-views', async (_req, res) => {
  try {
    const token = await getValidToken();
    await getDerivativeUrn(token);
    const r = await fetch(
      `https://developer.api.autodesk.com/modelderivative/v2/designdata/${DERIVATIVE_URN}/metadata`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    res.json(await r.json());
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ── Debug : propriétés des 3 premiers éléments ───────────────────────────────
app.get('/api/debug-props', async (_req, res) => {
  try {
    const token = await getValidToken();
    await getDerivativeUrn(token);
    const metaR = await fetch(
      `https://developer.api.autodesk.com/modelderivative/v2/designdata/${DERIVATIVE_URN}/metadata`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const metaD = await metaR.json();
    const guid  = (metaD.data?.metadata || [])[0]?.guid || VIEWABLE_GUID;
    const prR   = await fetch(
      `https://developer.api.autodesk.com/modelderivative/v2/designdata/${DERIVATIVE_URN}/metadata/${guid}/properties?forceget=true`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const prD = await prR.json();
    const col = (prD.data?.collection || []).slice(0,3);
    res.json({ total: prD.data?.collection?.length, sample: col.map(o => ({ id:o.objectid, name:o.name, properties:o.properties })) });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ── Catch-all SPA ─────────────────────────────────────────────────────────────
app.get(/^(?!\/api).*$/, (_req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

app.listen(PORT, () => console.log(`✅  Dashboard Gradins → http://localhost:${PORT}`));
