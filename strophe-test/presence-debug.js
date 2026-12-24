/**
 * Debug: log EVERY stanza on both connections around the roster-add, to see
 * exactly what the server does when A adds B to A's roster.
 *
 * Usage: node presence-debug.js [waitSeconds]  (from strophe-test/)
 */
const { Strophe, $pres, $iq } = require('strophe.js');
const WebSocket = require('ws');
const { DOMParser } = require('@xmldom/xmldom');
globalThis.WebSocket = WebSocket;
globalThis.DOMParser = DOMParser;

const WAIT_MS = Number(process.argv[2] || 15) * 1000;
const WS = process.env.XMPP_WS_URL || 'ws://localhost:5280/websocket';
const tag = (label) => console.log('[' + label + '] ' + new Date().toISOString().slice(11, 23) + ' ');

const dump = (label, st) => {
  tag(label);
  console.log('  ' + String(st).replace(/\s+/g, ' ').slice(0, 400));
};

const wire = (conn, label) => {
  conn.addHandler((st) => {
    dump(label, st);
    return true;
  }, null, null, null);
};

// --- secondop ---
const connOp = new Strophe.Connection(WS);
connOp.connect('secondop@localhost/online', '12345678', (status) => {
  if (status === 5) {
    tag('secondop');
    console.log('  CONNECTED');
    connOp.send($pres({}).tree());
  } else if ([4, 2, 10, 0].includes(status)) {
    console.error('[secondop] connect FAILED status', status);
  }
});
wire(connOp, 'secondop');

// --- stevanmosquetti ---
const conn = new Strophe.Connection(WS);
conn.connect('stevanmosquetti@localhost/roster-probe', '12345678', (status) => {
  if (status === 5) {
    tag('op');
    console.log('  CONNECTED');
    conn.send($pres({}).tree());
    setTimeout(() => {
      tag('op');
      console.log('  -> send roster IQ add secondop');
      const tree = $iq({ type: 'set' }).c('query', { xmlns: 'jabber:iq:roster' }).c('item', { jid: 'secondop@localhost' }).tree();
      conn.sendIQ(tree, (res) => { tag('op'); console.log('  roster IQ RESULT:'); dump('op', res); }, (err) => { tag('op'); console.log('  roster IQ ERROR:'); dump('op', err); });
    }, 2000);
  } else if ([4, 2, 10, 0].includes(status)) {
    console.error('[op] connect FAILED status', status);
  }
});
wire(conn, 'op');

setTimeout(() => {
  tag('done');
  conn.disconnect();
  connOp.disconnect();
  process.exit(0);
}, WAIT_MS);
