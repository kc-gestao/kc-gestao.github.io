// Servidor do WhatsApp do escritório (Cloudflare Worker + D1). Nenhuma senha fica neste arquivo.
// Segredos: WA_TOKEN, APP_SECRET. Variáveis: PHONE_ID, EMAILS (acesso geral) e COMUNS (só ler e responder), separados por vírgula; NOMES (email:Nome, ...). Banco D1: DB.
const PROJETO = 'crm-escritorio-4f6f6', ORIGEM = 'https://kc-gestao.github.io', GRAPH = 'https://graph.facebook.com/v25.0/';
const PALAVRA = 'kc-atendimento'; // só confirma o endereço na Meta; não dá acesso a nada
const TABELAS = [
  'CREATE TABLE IF NOT EXISTS conv (fone TEXT PRIMARY KEY, nome TEXT, texto TEXT, ts INTEGER, entrada INTEGER DEFAULT 0, novas INTEGER DEFAULT 0, anuncio TEXT)',
  'CREATE TABLE IF NOT EXISTS msg (id TEXT PRIMARY KEY, fone TEXT, ts INTEGER, dir TEXT, tipo TEXT, texto TEXT, midia TEXT, nome TEXT, st TEXT, quem TEXT)',
  'CREATE INDEX IF NOT EXISTS msg_fone ON msg (fone, ts)',
  'CREATE TABLE IF NOT EXISTS push (endpoint TEXT PRIMARY KEY, email TEXT)',
  'CREATE TABLE IF NOT EXISTS conf (k TEXT PRIMARY KEY, v TEXT)',
];
let pronto = false, chaves = { ate: 0, l: [] };
const banco = async env => { if (!pronto) { await env.DB.batch(TABELAS.map(t => env.DB.prepare(t))); for (const c of ['atende', 'tr']) try { await env.DB.prepare(`ALTER TABLE conv ADD COLUMN ${c} TEXT`).run(); } catch { /* coluna já existe */ } pronto = true; } return env.DB; };
const b64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const js = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': ORIGEM, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS', vary: 'origin' } });

/** Só entra quem fez login no CRM com e-mail liberado. */
async function quem(req, env) {
  try {
    const t = (req.headers.get('authorization') || '').replace(/^Bearer /, ''), [h, p, s] = t.split('.'), dec = x => JSON.parse(new TextDecoder().decode(b64(x))), H = dec(h), P = dec(p), ag = Date.now() / 1000;
    if (H.alg !== 'RS256' || P.aud !== PROJETO || P.iss !== 'https://securetoken.google.com/' + PROJETO || !(P.exp > ag) || !(P.iat <= ag + 60) || !P.sub || P.email_verified !== true) return null;
    const esta = l => String(l || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean).includes(String(P.email).toLowerCase()), papel = esta(env.EMAILS) ? 'geral' : esta(env.COMUNS) ? 'comum' : ''; if (!papel) return null;
    if (Date.now() > chaves.ate || !chaves.l.some(k => k.kid === H.kid)) chaves = { ate: Date.now() + 36e5, l: (await (await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')).json()).keys };
    const k = chaves.l.find(k => k.kid === H.kid); if (!k) return null;
    const c = await crypto.subtle.importKey('jwk', { kty: k.kty, n: k.n, e: k.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', c, b64(s), new TextEncoder().encode(h + '.' + p)) ? { email: P.email, papel } : null;
  } catch { return null; }
}
/** Confere se o aviso veio mesmo da Meta. */
async function daMeta(corpo, sig, env) {
  if (!env.APP_SECRET || !/^sha256=[0-9a-f]{64}$/.test(sig || '')) return false;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.APP_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', k, Uint8Array.from(sig.slice(7).match(/../g), x => parseInt(x, 16)), corpo);
}
const MIDIA = { image: 'Imagem', audio: 'Áudio', video: 'Vídeo', document: 'Documento', sticker: 'Figurinha' }, LIMITE = { image: 5 * 1048576, audio: 16 * 1048576, video: 16 * 1048576, document: 25 * 1048576 };
const tipoDe = t => /^image\/(jpeg|png)$/.test(t) ? 'image' : /^audio\/(aac|amr|mpeg|mp4|ogg)/.test(t) ? 'audio' : /^video\/(mp4|3gpp)$/.test(t) ? 'video' : /^(application\/(pdf|msword|vnd\.ms-(excel|powerpoint)|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation))|text\/plain)$/.test(t) ? 'document' : '';
function conteudo(m) {
  const x = m[m.type] || {};
  if (m.type === 'text') return { texto: x.body || '' };
  if (MIDIA[m.type]) return { texto: x.caption || '', midia: x.id, nome: x.filename || MIDIA[m.type] };
  if (m.type === 'button') return { texto: x.text || '' };
  if (m.type === 'interactive') return { texto: (x.button_reply || x.list_reply || {}).title || '' };
  if (m.type === 'location') return { texto: `Localização: https://maps.google.com/?q=${+x.latitude},${+x.longitude}` };
  if (m.type === 'reaction') return { texto: 'Reagiu com ' + (x.emoji || '') };
  return { texto: 'Mensagem de um tipo que esta tela não mostra.' };
}
async function recebe(j, env) {
  const db = await banco(env), q = [];
  for (const e of j.entry || []) for (const c of e.changes || []) {
    const v = c.value || {}; if (c.field !== 'messages' || (v.metadata || {}).phone_number_id !== env.PHONE_ID) continue;
    for (const m of v.messages || []) {
      // a pessoa corrigiu uma mensagem dela no WhatsApp
      if (m.type === 'edit' && m.edit?.original_message_id) { const x = conteudo(m.edit.message || {}); q.push(db.prepare('UPDATE msg SET texto=? WHERE id=? AND fone=?').bind(x.texto + ' (editada)', m.edit.original_message_id, m.from)); continue; }
      const o = conteudo(m), ts = +m.timestamp * 1000, nome = ((v.contacts || []).find(x => x.wa_id === m.from) || {}).profile?.name || '', an = m.referral ? JSON.stringify({ titulo: m.referral.headline || '', id: m.referral.source_id || '' }) : null, r = o.texto || o.nome || '';
      // a contagem só sobe quando a mensagem é nova: a Meta pode repetir o mesmo aviso
      q.push(db.prepare('INSERT INTO conv (fone,nome,texto,ts,entrada,novas,anuncio) SELECT ?1,?2,?3,?4,?4,1,?5 WHERE NOT EXISTS (SELECT 1 FROM msg WHERE id=?6) ON CONFLICT(fone) DO UPDATE SET nome=CASE WHEN excluded.nome<>\'\' THEN excluded.nome ELSE nome END, texto=CASE WHEN excluded.ts>=ts THEN excluded.texto ELSE texto END, ts=MAX(ts,excluded.ts), entrada=MAX(entrada,excluded.ts), novas=novas+1, anuncio=COALESCE(anuncio,excluded.anuncio)').bind(m.from, nome, r.slice(0, 200), ts, an, m.id),
        db.prepare('INSERT OR IGNORE INTO msg (id,fone,ts,dir,tipo,texto,midia,nome) VALUES (?,?,?,?,?,?,?,?)').bind(m.id, m.from, ts, 'e', m.type, o.texto, o.midia || null, o.nome || null));
    }
    for (const s of v.statuses || []) q.push(db.prepare("UPDATE msg SET st=?1 WHERE id=?2 AND (st IS NULL OR st<>'read')").bind(s.status, s.id));
  }
  if (q.length) await db.batch(q);
}
const u64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), txt64 = o => u64(new TextEncoder().encode(JSON.stringify(o)));
/** Par de chaves dos avisos: criado aqui na primeira vez e guardado no banco. A parte privada nunca sai do servidor. */
async function vapid(db) {
  let r = await db.prepare("SELECT v FROM conf WHERE k='vapid'").first();
  if (!r) {
    const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    await db.prepare("INSERT OR IGNORE INTO conf (k,v) VALUES ('vapid',?)").bind(JSON.stringify({ publica: u64(await crypto.subtle.exportKey('raw', k.publicKey)), privada: await crypto.subtle.exportKey('jwk', k.privateKey) })).run();
    r = await db.prepare("SELECT v FROM conf WHERE k='vapid'").first();
  }
  return JSON.parse(r.v);
}
/** Avisa os aparelhos da pessoa. O aviso vai sem conteúdo: nenhum dado do cliente passa pelo Google ou pela Apple. */
async function notifica(db, email) {
  try {
    const l = (await db.prepare('SELECT endpoint FROM push WHERE email=?').bind(email).all()).results; if (!l.length) return; const v = await vapid(db), k = await crypto.subtle.importKey('jwk', v.privada, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    await Promise.all(l.map(async ({ endpoint }) => {
      const b = txt64({ typ: 'JWT', alg: 'ES256' }) + '.' + txt64({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: ORIGEM }), a = u64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, new TextEncoder().encode(b)));
      const r = await fetch(endpoint, { method: 'POST', headers: { authorization: `vapid t=${b}.${a}, k=${v.publica}`, ttl: '86400', urgency: 'high' } }); if (r.status === 404 || r.status === 410) await db.prepare('DELETE FROM push WHERE endpoint=?').bind(endpoint).run(); else if (!r.ok) console.error('aviso', r.status);
    }));
  } catch (e) { console.error('aviso', e.message); }
}
const lista = l => String(l || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
function usuarios(env) { const n = Object.fromEntries(String(env.NOMES || '').split(',').map(x => x.split(':').map(y => y.trim())).filter(x => x[1]).map(([e, t]) => [e.toLowerCase(), t])); return [...new Set([...lista(env.EMAILS), ...lista(env.COMUNS)])].map(e => ({ email: e, nome: n[e] || e.split('@')[0] })); }
async function api(req, env, url, { email, papel }) {
  if (url.pathname === '/api/eu') return js({ papel, usuarios: usuarios(env), chave: (await vapid(await banco(env))).publica });
  const db = await banco(env), rota = url.pathname.slice(5);
  if (req.method === 'GET') {
    if (rota === 'conversas') return js((await db.prepare('SELECT * FROM conv ORDER BY ts DESC LIMIT 300').all()).results);
    if (rota === 'mensagens') return js((await db.prepare('SELECT * FROM (SELECT * FROM msg WHERE fone=? ORDER BY ts DESC LIMIT 200) ORDER BY ts').bind(url.searchParams.get('fone') || '').all()).results);
    if (rota === 'midia') {
      const m = await db.prepare('SELECT midia FROM msg WHERE id=?').bind(url.searchParams.get('id') || '').first(); if (!m?.midia) return js({ erro: 'Arquivo não encontrado.' }, 404);
      const a = { authorization: 'Bearer ' + env.WA_TOKEN }, i = await (await fetch(GRAPH + m.midia, { headers: a })).json(); if (!i.url) return js({ erro: 'O WhatsApp não guarda mais este arquivo.' }, 404);
      const f = await fetch(i.url, { headers: { ...a, 'user-agent': 'crm' } }), r = new Response(f.body, js({}, f.status)); r.headers.set('content-type', i.mime_type || 'application/octet-stream'); return r;
    }
  }
  if (req.method === 'POST') {
    if (rota === 'push') {
      const e = String((await req.json().catch(() => ({}))).endpoint || ''); let h = ''; try { const u = new URL(e); h = u.protocol === 'https:' ? u.hostname : ''; } catch { /* endereço inválido */ }
      if (!/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w.-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)$/.test(h)) return js({ erro: 'Este navegador não aceita avisos.' }, 400);
      await db.prepare('INSERT INTO push (endpoint,email) VALUES (?1,?2) ON CONFLICT(endpoint) DO UPDATE SET email=?2').bind(e, email.toLowerCase()).run(); return js({ ok: 1 });
    }
    const o = /^multipart\//.test(req.headers.get('content-type') || '') ? Object.fromEntries(await req.formData()) : await req.json().catch(() => ({})), fone = String(o.fone || ''), c = await db.prepare('SELECT * FROM conv WHERE fone=?').bind(fone).first();
    if (!c) return js({ erro: 'Conversa não encontrada.' }, 404);
    if (rota === 'lida') { await db.prepare('UPDATE conv SET novas=0 WHERE fone=?').bind(fone).run(); return js({ ok: 1 }); }
    if (rota === 'apagar' && papel !== 'geral') return js({ erro: 'Só o acesso geral pode apagar conversas.' }, 403);
    if (rota === 'atende') {
      if (papel !== 'geral') return js({ erro: 'Só o acesso geral pode escolher o atendente.' }, 403);
      const a = String(o.atende || '').toLowerCase(); if (a && !usuarios(env).some(x => x.email === a)) return js({ erro: 'Usuário não encontrado.' }, 400);
      await db.prepare('UPDATE conv SET atende=? WHERE fone=?').bind(a || null, fone).run(); return js({ ok: 1 });
    }
    if (rota === 'transferir') {
      const para = String(o.para || '').toLowerCase(), obs = String(o.obs || '').trim().slice(0, 1000), de = email.toLowerCase(), ts = Date.now();
      if (!usuarios(env).some(x => x.email === para)) return js({ erro: 'Escolha para quem transferir.' }, 400);
      await db.batch([db.prepare('UPDATE conv SET atende=?, tr=? WHERE fone=?').bind(para, JSON.stringify({ de, para, obs, ts, vista: para === de }), fone),
        db.prepare('INSERT INTO msg (id,fone,ts,dir,tipo,texto,nome,quem) VALUES (?,?,?,?,?,?,?,?)').bind('i-' + crypto.randomUUID(), fone, ts, 'i', 'transferencia', obs, para, de)]);
      if (para !== de) await notifica(db, para); return js({ ok: 1 });
    }
    if (rota === 'vista') { const t = JSON.parse(c.tr || 'null'); if (t && t.para === email.toLowerCase()) await db.prepare('UPDATE conv SET tr=? WHERE fone=?').bind(JSON.stringify({ ...t, vista: true }), fone).run(); return js({ ok: 1 }); }
    if (rota === 'apagar') { await db.batch([db.prepare('DELETE FROM msg WHERE fone=?').bind(fone), db.prepare('DELETE FROM conv WHERE fone=?').bind(fone)]); return js({ ok: 1 }); }
    if (rota === 'enviar') {
      const texto = String(o.texto || '').trim(), arq = o.arquivo && typeof o.arquivo === 'object' ? o.arquivo : null; if ((!texto && !arq) || texto.length > (arq ? 1024 : 4096)) return js({ erro: arq ? 'A legenda do anexo pode ter até 1.024 caracteres.' : 'Escreva uma mensagem de até 4.096 caracteres.' }, 400);
      if (Date.now() - c.entrada > 864e5) return js({ erro: 'Passaram 24 horas da última mensagem da pessoa. O WhatsApp só libera resposta quando ela escrever de novo.' }, 409);
      const corpo = { messaging_product: 'whatsapp', to: fone }; let tipo = 'text', midia = null, nome = null;
      if (o.cita) { const m = await db.prepare('SELECT id FROM msg WHERE id=? AND fone=?').bind(String(o.cita), fone).first(); if (m) corpo.context = { message_id: m.id }; }
      if (arq) {
        tipo = tipoDe(arq.type); if (!tipo) return js({ erro: 'O WhatsApp não aceita esse tipo de arquivo. Use foto, PDF, Word, Excel, PowerPoint, texto, áudio ou vídeo MP4.' }, 400);
        if (arq.size > LIMITE[tipo]) return js({ erro: `Arquivo grande demais: o limite para ${MIDIA[tipo].toLowerCase()} é ${LIMITE[tipo] / 1048576} MB.` }, 400);
        nome = String(arq.name || 'arquivo').slice(0, 200); const f = new FormData(); f.set('messaging_product', 'whatsapp'); f.set('type', arq.type); f.set('file', arq, nome);
        const u = await fetch(GRAPH + env.PHONE_ID + '/media', { method: 'POST', headers: { authorization: 'Bearer ' + env.WA_TOKEN }, body: f }), k = await u.json().catch(() => ({})); midia = k.id;
        if (!midia) { console.error('anexo', u.status, k.error?.code, k.error?.message); return js({ erro: 'O WhatsApp não aceitou o anexo (código ' + (k.error?.code || u.status) + ').' }, 502); }
        corpo[tipo] = { id: midia, ...(texto && tipo !== 'audio' ? { caption: texto } : {}), ...(tipo === 'document' ? { filename: nome } : {}) };
      } else corpo.text = { body: texto };
      corpo.type = tipo; const dito = tipo === 'audio' ? '' : texto;
      const r = await fetch(GRAPH + env.PHONE_ID + '/messages', { method: 'POST', headers: { authorization: 'Bearer ' + env.WA_TOKEN, 'content-type': 'application/json' }, body: JSON.stringify(corpo) }), j = await r.json().catch(() => ({})), id = j.messages?.[0]?.id;
      if (!id) { console.error('envio', r.status, j.error?.code, j.error?.message); return js({ erro: 'O WhatsApp não aceitou o envio (código ' + (j.error?.code || r.status) + ').' }, 502); }
      const ts = Date.now(); await db.batch([db.prepare('INSERT OR IGNORE INTO msg (id,fone,ts,dir,tipo,texto,midia,nome,st,quem) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(id, fone, ts, 's', tipo, dito, midia, nome, 'accepted', email), db.prepare('UPDATE conv SET texto=?, ts=?, novas=0 WHERE fone=?').bind('Você: ' + (dito || nome).slice(0, 190), ts, fone)]); return js({ ok: 1, id });
    }
  }
  return js({ erro: 'Caminho não existe.' }, 404);
}
const POLITICA = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Política de privacidade</title><body style="font:17px/1.6 Georgia,serif;max-width:680px;margin:40px auto;padding:0 20px;color:#14223a"><h1>Política de privacidade do atendimento por WhatsApp</h1><p><b>Kélita Cavalcante Advocacia</b>, Dra. Kélita da Costa Cavalcante, OAB/SP 518.890.</p><h2>O que guardamos</h2><p>Número de WhatsApp, nome do perfil, mensagens e arquivos que você nos envia. Se você chegou por um anúncio, guardamos também qual foi.</p><h2>Para que usamos</h2><p>Só para responder ao seu contato, agendar atendimento e prestar serviços jurídicos. Não vendemos dados nem usamos as conversas para publicidade.</p><h2>Quem tem acesso</h2><p>A equipe autorizada do escritório, com login. As mensagens passam pelo WhatsApp (Meta), e o sistema fica hospedado na Cloudflare e no Google.</p><h2>Seus direitos</h2><p>Você pode pedir acesso, correção ou exclusão dos seus dados (Lei 13.709/2018) escrevendo para o WhatsApp (11) 93621-5477. Podemos manter o que a lei exigir para o exercício de direitos em processo.</p></body></html>`;
export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
    try {
      if (p === '/privacidade') return new Response(POLITICA, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (p === '/webhook' && req.method === 'GET') return url.searchParams.get('hub.verify_token') === PALAVRA ? new Response(url.searchParams.get('hub.challenge') || '') : new Response('', { status: 403 });
      if (p === '/webhook' && req.method === 'POST') {
        const corpo = await req.arrayBuffer(); if (!await daMeta(corpo, req.headers.get('x-hub-signature-256'), env)) return new Response('', { status: 401 });
        await recebe(JSON.parse(new TextDecoder().decode(corpo)), env); return new Response('ok');
      }
      if (p.startsWith('/api/')) {
        if (req.method === 'OPTIONS') return js({});
        const u = await quem(req, env); return u ? await api(req, env, url, u) : js({ erro: 'Sem acesso.' }, 401);
      }
      return new Response('', { status: 404 });
    } catch (e) { console.error(e.message); return p.startsWith('/api/') ? js({ erro: 'O servidor falhou. Tente de novo.' }, 500) : new Response('', { status: 500 }); }
  },
};
