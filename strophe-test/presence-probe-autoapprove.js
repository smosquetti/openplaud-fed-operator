/**
 * Probe: confirm the auto-approve workaround.
 *
 * If the operator app auto-approves incoming <presence type='subscribe'>, then
 * when A adds B to A's roster, B's running app approves and A receives B's
 * presence. This makes presence flow without manual approval.
 *
 * - Connect secondop@localhost/online, auto-approve ANY incoming subscribe.
 * - Connect stevanmosquetti@localhost/roster-probe, add secondop to roster.
 * - Capture presence for secondop that stevanmosquetti receives.
 *
 * Usage: node presence-probe-autoapprove.js [waitSeconds]  (from strophe-test/)
 */
const { Strophe, $pres, $iq } = require('strophe.js');
const WebSocket = require('ws');
const { DOMParser } = require('@xmldom/xmldom');
globalThis.WebSocket = WebSocket;
globalThis.DOMParser = DOMParser;

const WAIT_MS = Number(process.argv[2] || 18) * 1000;
const WS = process.env.XMPP_WS_URL || 'ws://localhost:5280/websocket';

const presLog = [];

// --- secondop: online + auto-approve subscriptions ---
const connOp = new Strophe.Connection(WS);
connOp.connect('secondop@localhost/online', '12345678', (status) => {
  if (status === 5) {
    console.log('[secondop] CONNECTED (available)');
    connOp.send($pres({}).tree());
  } else if ([4, 2, 10, 0].includes(status)) {
    console.error('[secondop] connect FAILED status', status);
  }
});
connOp.addHandler((st) => {
  if (st.nodeName === 'presence') {
    const type = st.getAttribute('type') || '';
    const from = st.getAttribute('from') || '';
    if (type === 'subscribe') {
      const to = from.slice(0, from.indexOf('@') > 0 ? from.indexOf('@') : undefined) + '@localhost';
      console.log('[secondop] got subscribe request from ' + from + ' -> auto-approving (subscribed)');
      connOp.send($pres({ to, type: 'subscribed' }).tree());
    }
  }
  return true;
});

// --- stevanmosquetti: the operator, captures presence ---
const conn = new Strophe.Connection(WS);
conn.connect('stevanmosquetti@localhost/roster-probe', '12345678', (status) => {
  if (status === 5) {
    console.log('[op] CONNECTED, authorizing stream');
    conn.send($pres({}).tree());
    setTimeout(() => {
      const tree = $iq({ type: 'set' }).c('query', { xmlns: 'jabber:iq:roster' }).c('item', { jid: 'secondop@localhost' }).tree();
      console.log('[op] sending roster IQ add secondop@localhost');
      conn.sendIQ(tree, (res) => console.log('[op] roster IQ result:', res ? res.nodeName : 'null'), (err) =>
        console.log('[op] roster IQ ERROR:', err ? String(err).slice(0, 200) : 'null'));
    }, 2500);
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
      presLog.push({ from, type, resource });
      console.log('[op] PRESENCE from=' + from + ' type=' + (type || '(none)') + ' resource=' + (resource || '(bare)'));
    }
  }
  return true;
});

setTimeout(() => {
  const online = presLog.some((p) => !p.type && p.resource);
  const unavailable = presLog.some((p) => p.type === 'unavailable');
  console.log('---');
  console.log('secondop presence stanzas received by op: ' + presLog.length);
  if (online) console.log('RESULT autoApprovePresence: ONLINE (delivered after auto-approval)');
  else if (unavailable) console.log('RESULT autoApprovePresence: UNAVAILABLE-stanza delivered');
  else console.log('RESULT autoApprovePresence: NONE (still no presence)');
  conn.disconnect();
  connOp.disconnect();
  process.exit(online || unavailable ? 0 : 2);
}, WAIT_MS);
