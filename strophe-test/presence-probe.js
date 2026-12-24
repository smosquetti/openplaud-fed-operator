/**
 * Probe: does adding a user to our roster push THEIR presence to us without
 * their explicit approval?
 *
 * - Connect secondop@localhost/online  (secondop becomes "available")
 * - Connect stevanmosquetti@localhost/roster-probe (the app's operator)
 * - stevanmosquetti sends a roster IQ: <iq type='set'><query xmlns='jabber:iq:roster'>
 *     <item jid='secondop@localhost'/></query></iq>
 * - Capture every <presence> stanza stevanmosquetti receives for ~18s.
 *
 * Verdict:
 *   - presence from='secondop@localhost/<resource>' (no type)  -> ONLINE, roster works
 *   - presence from='secondop@localhost' type='unavailable'     -> OFFLINE stanza (roster works, but op offline)
 *   - neither                                                  -> presence NOT delivered (approval required)
 *
 * Usage: node presence-probe.js [waitSeconds]   (from strophe-test/)
 */
const { Strophe, $pres, $iq } = require('strophe.js');
const WebSocket = require('ws');
const { DOMParser } = require('@xmldom/xmldom');
globalThis.WebSocket = WebSocket;
globalThis.DOMParser = DOMParser;

const WAIT_MS = Number(process.argv[2] || 18) * 1000;
const WS = process.env.XMPP_WS_URL || 'ws://localhost:5280/websocket';

const presLog = []; // { from, type, resource, raw }

// --- secondop: come online ---
const connOp = new Strophe.Connection(WS);
connOp.connect('secondop@localhost/online', '12345678', (status) => {
  if (status === 5) {
    console.log('[secondop] CONNECTED (available)');
    connOp.send($pres({}).tree());
  } else if ([4, 2, 10, 0].includes(status)) {
    console.error('[secondop] connect FAILED status', status);
  }
});

// --- stevanmosquetti: the operator, captures presence ---
const conn = new Strophe.Connection(WS);
let rosterSent = false;
conn.connect('stevanmosquetti@localhost/roster-probe', '12345678', (status) => {
  if (status === 5) {
    console.log('[op] CONNECTED, authorizing stream');
    conn.send($pres({}).tree());
    setTimeout(() => {
      const tree = $iq({ type: 'set' }).c('query', { xmlns: 'jabber:iq:roster' }).c('item', { jid: 'secondop@localhost' }).tree();
      console.log('[op] sending roster IQ add secondop@localhost');
      conn.sendIQ(
        tree,
        (res) => {
          rosterSent = true;
          console.log('[op] roster IQ result:', res ? res.nodeName + ' (id=' + res.getAttribute('id') + ')' : 'null');
        },
        (err) => {
          rosterSent = true;
          console.log('[op] roster IQ ERROR:', err ? String(err).slice(0, 300) : 'null');
        },
      );
    }, 2500); // give secondop a moment to be fully online first
  } else if ([4, 2, 10, 0].includes(status)) {
    console.error('[op] connect FAILED status', status);
  }
});

conn.addHandler((st) => {
  if (st.nodeName === 'presence') {
    const from = st.getAttribute('from') || '';
    const type = st.getAttribute('type') || '';
    const slash = from.indexOf('/');
    const resource = slash > 0 ? from.slice(slash + 1) : '';
    const local = from.slice(0, slash > 0 ? slash : undefined);
    if (local === 'secondop') {
      presLog.push({ from, type, resource, raw: String(st).slice(0, 300) });
      console.log('[op] PRESENCE from=' + from + ' type=' + (type || '(none)') + ' resource=' + (resource || '(bare)'));
      console.log('[op]   raw:', String(st).slice(0, 300));
    }
  }
  return true;
});

setTimeout(() => {
  const online = presLog.some((p) => !p.type && p.resource);
  const unavailable = presLog.some((p) => p.type === 'unavailable');
  console.log('---');
  console.log('secondop presence stanzas received by op: ' + presLog.length);
  if (online) console.log('RESULT rosterPresence: ONLINE (delivered without approval)');
  else if (unavailable) console.log('RESULT rosterPresence: UNAVAILABLE-stanza delivered (roster works)');
  else console.log('RESULT rosterPresence: NONE (presence NOT delivered — approval required)');
  conn.disconnect();
  connOp.disconnect();
  process.exit(online || unavailable ? 0 : 2);
}, WAIT_MS);
