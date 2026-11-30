'use strict';
// Petit client Discord sans dépendance : API REST, vérification des interactions (HTTP) et connexion « gateway »
// facultative (Node 22+) pour apparaître en ligne et voir les salons supprimés.
const crypto = require('node:crypto');

const API = (process.env.DISCORD_API || 'https://discord.com/api/v10').replace(/\/$/, '');
const GATEWAY = process.env.DISCORD_GATEWAY || 'wss://gateway.discord.gg/?v=10&encoding=json';
const UA = 'DiscordBot (https://144studio.fr, 1.0)';
const pause = ms => new Promise(r => setTimeout(r, ms));

// Permissions (bits)
const P = {
  CREATE_INVITE: 1n << 0n, ADMIN: 1n << 3n, MANAGE_CHANNELS: 1n << 4n, VIEW: 1n << 10n, SEND: 1n << 11n,
  EMBED: 1n << 14n, ATTACH: 1n << 15n, HISTORY: 1n << 16n,
};
const bits = (...l) => String(l.reduce((a, b) => a | b, 0n));
const aLaPermission = (perms, bit) => { try { return (BigInt(perms || 0) & bit) === bit; } catch { return false; } };

class DiscordError extends Error {
  constructor(status, corps, route) {
    super(`${route} → ${status}${corps && corps.message ? ' ' + corps.message : ''}`);
    this.status = status; this.code = corps && corps.code; this.corps = corps;
  }
}

class Bot {
  /** nom : affiché dans le journal ; route : adresse où Discord envoie les interactions ; urlPublique : la même vue d'Internet */
  /** membres : être prévenu des arrivées sur les serveurs (« Server Members Intent » à activer dans le portail Discord) */
  constructor({ nom, token, secret = '', route, urlPublique, activite = '', membres = false }) {
    Object.assign(this, { nom, token, secret, route, urlPublique, activite, membres });
    this.app = null; this.user = null; this.cle = null; this.pret = false;
    this.guilds = new Set(); this.modules = [];
    this.ecouteurs = { salonSupprime: [], serveurAjoute: [], membreArrive: [] };
    this.gatewayActive = false;
  }

  async rest(methode, chemin, corps, { raison, essais = 4 } = {}) {
    const headers = { Authorization: `Bot ${this.token}`, 'User-Agent': UA };
    if (corps !== undefined) headers['Content-Type'] = 'application/json';
    if (raison) headers['X-Audit-Log-Reason'] = encodeURIComponent(raison).slice(0, 500);
    let r;
    try {
      r = await fetch(API + chemin, { method: methode, headers, body: corps !== undefined ? JSON.stringify(corps) : undefined, signal: AbortSignal.timeout(15000) });
    } catch (err) {
      if (essais > 0) { await pause(1500); return this.rest(methode, chemin, corps, { raison, essais: essais - 1 }); }
      throw err;
    }
    const brut = await r.text();
    let j = null; try { j = brut ? JSON.parse(brut) : null; } catch {}
    if (r.status === 429 && essais > 0) {
      await pause(Math.min(30, Number(j && j.retry_after) || 1) * 1000 + 250);
      return this.rest(methode, chemin, corps, { raison, essais: essais - 1 });
    }
    if (r.status >= 500 && essais > 0) { await pause(1500); return this.rest(methode, chemin, corps, { raison, essais: essais - 1 }); }
    if (!r.ok) throw new DiscordError(r.status, j, `${methode} ${chemin.split('?')[0]}`);
    return j;
  }

  // Connexion : identité de l'application, clé publique des interactions, liste des serveurs
  async demarrer({ gateway = true } = {}) {
    this.app = await this.rest('GET', '/applications/@me');
    this.user = await this.rest('GET', '/users/@me');
    const brute = Buffer.from(this.app.verify_key, 'hex');
    this.cle = crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), brute]), format: 'der', type: 'spki' });
    await this.rafraichirServeurs();
    this.pret = true;
    console.log(`[${this.nom}] connecté en tant que ${this.user.username} (${this.guilds.size} serveur${this.guilds.size > 1 ? 's' : ''})`);
    if (gateway) this.connecterGateway();
  }

  async rafraichirServeurs() {
    const liste = await this.rest('GET', '/users/@me/guilds?limit=200');
    const avant = new Set(this.guilds);
    this.guilds = new Set(liste.map(g => g.id));
    for (const id of this.guilds) if (!avant.has(id) && this.pret) this.emettre('serveurAjoute', { id });
  }

  on(evt, fn) { this.ecouteurs[evt].push(fn); }
  emettre(evt, d) {
    for (const fn of this.ecouteurs[evt]) Promise.resolve().then(() => fn(d)).catch(err => console.error(`[${this.nom}] ${evt} :`, err.message));
  }

  // Signature des interactions envoyées par Discord (obligatoire, sinon Discord refuse l'adresse)
  verifier(headers, brut) {
    const sig = headers['x-signature-ed25519'], ts = headers['x-signature-timestamp'];
    if (!this.cle || !sig || !ts || !/^[0-9a-f]{128}$/i.test(sig)) return false;
    try { return crypto.verify(null, Buffer.concat([Buffer.from(String(ts)), brut]), this.cle, Buffer.from(sig, 'hex')); } catch { return false; }
  }

  // Message privé ; renvoie false si la personne a fermé ses MP
  async mp(userId, message) {
    try {
      const ch = await this.rest('POST', '/users/@me/channels', { recipient_id: userId });
      await this.rest('POST', `/channels/${ch.id}/messages`, message);
      return true;
    } catch (err) {
      if (err.code === 50007) return false;
      throw err;
    }
  }

  // Réponse différée à une interaction (après le « réfléchit… »)
  suivre(jeton, message) {
    return this.rest('PATCH', `/webhooks/${this.app.id}/${jeton}/messages/@original`, message);
  }

  // ---------- gateway (facultatif) ----------
  connecterGateway() {
    if (typeof WebSocket !== 'function' || process.env.SANS_GATEWAY) {
      console.log(`[${this.nom}] pas de connexion « en ligne » (Node 22 requis) : le bot marche quand même, il apparaît hors ligne.`);
      return;
    }
    let ws = null, battement = null, seq = null, recu = true, delai = 2000;
    const envoyer = o => { try { ws.send(JSON.stringify(o)); } catch {} };
    const battre = () => {
      if (!recu) { try { ws.close(4000); } catch {} return; }
      recu = false; envoyer({ op: 1, d: seq });
    };
    const ouvrir = () => {
      ws = new WebSocket(GATEWAY);
      ws.onmessage = ev => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.s != null) seq = m.s;
        if (m.op === 10) {
          clearInterval(battement); recu = true;
          const t = m.d.heartbeat_interval;
          setTimeout(battre, Math.floor(t * Math.random()));
          battement = setInterval(battre, t);
          const activites = this.activite ? [{ name: 'Statut', type: 4, state: this.activite }] : [];
          envoyer({ op: 2, d: { token: this.token, intents: this.membres ? 1 | 2 : 1, properties: { os: 'linux', browser: '144studio', device: '144studio' },
            presence: { status: 'online', afk: false, since: null, activities: activites } } });
        } else if (m.op === 11) recu = true;
        else if (m.op === 1) battre();
        else if (m.op === 7 || m.op === 9) { try { ws.close(4000); } catch {} }
        else if (m.op === 0) this.evenement(m.t, m.d, () => { delai = 2000; });
      };
      ws.onclose = ev => {
        clearInterval(battement); this.gatewayActive = false;
        if (ev.code === 4014 && this.membres) { // intention « membres » pas activée : on se reconnecte sans elle
          console.error(`[${this.nom}] arrivées des membres refusées par Discord : active « Server Members Intent » (portail Discord → Bot), puis redémarre. En attendant, le bot tourne sans.`);
          this.membres = false; setTimeout(ouvrir, 2000); return;
        }
        if ([4004, 4010, 4011, 4012, 4013, 4014].includes(ev.code)) {
          console.error(`[${this.nom}] connexion « en ligne » refusée par Discord (code ${ev.code}).`);
          return;
        }
        setTimeout(ouvrir, delai); delai = Math.min(delai * 2, 60000);
      };
      ws.onerror = () => {};
    };
    ouvrir();
  }

  evenement(type, d, connecte) {
    if (type === 'READY') { this.gatewayActive = true; connecte(); }
    else if (type === 'GUILD_CREATE') {
      const nouveau = !this.guilds.has(d.id);
      this.guilds.add(d.id);
      if (nouveau) this.emettre('serveurAjoute', d);
    } else if (type === 'GUILD_DELETE' && !d.unavailable) this.guilds.delete(d.id);
    else if (type === 'CHANNEL_DELETE') this.emettre('salonSupprime', d);
    else if (type === 'GUILD_MEMBER_ADD') this.emettre('membreArrive', d);
  }
}

module.exports = { Bot, DiscordError, P, bits, aLaPermission, API };
