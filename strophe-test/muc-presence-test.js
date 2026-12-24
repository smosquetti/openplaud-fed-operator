/**
 * Test the MUC-presence approach for operator online status (app behavior).
 *
 * Design (per product decision): operators occupy their group's persistent
 * MUC room as their xmppUser (exact identity — group rooms never carry chat),
 * while temp customer rooms use the display name. MUC broadcasts occupant
 * presence to all occupants, so each operator sees every same-group peer
 * join (online) / leave (offline). No roster/approval needed.
 *
 * Timeline:
 *   t+0    op  (stevanmosquetti) joins backendsupportteam@conference
 *   t+3s   op2 (secondop) joins — op must see 'secondop' online,
 *          op2 must see the initial occupant list (incl. 'stevanmosquetti')
 *   t+8s   op2 leaves — op must see 'secondop' unavailable
 *
 * Usage: node muc-presence-test.js [waitSeconds]  (from strophe-test/)
 */
const { Strophe, $pres } = require('strophe.js');
const WebSocket = require('ws');
const { DOMParser } = require('@xmldom/xmldom');
globalThis.WebSocket = WebSocket;
globalThis.DOMParser = DOMParser;

const WAIT_MS = Number(process.argv[2] || 15) * 1000;
const WS = process.env.XMPP_WS_URL || 'ws://localhost:5280/websocket';
const ROOM = 'backendsupportteam@conference';
const tag = (l) => console.log('[' + l + '] ' + new Date().toISOString().slice(11, 23));

let sawOpSeeOp2Join = false;
let sawOp2SeeOpList = false;
let sawOpSeeOp2Leave = false;

function makeConn(label, jid, nick) {
  const conn = new Strophe.Connection(WS);
  conn.addHandler((st) => {
    if (st.nodeName === 'presence') {
      const from = st.getAttribute('from') || '';
      const type = st.getAttribute('type') || '';
      const at = from.indexOf('@');
      const svc = at > 0 ? from.slice(at + 1).split('/')[0] : '';
      if (svc === 'conference' && from.indexOf(ROOM) === 0) {
        const parts = from.split('/');
        const nickPart = parts.length > 1 ? parts.slice(1).join('/') : '(room)';
        tag(label);
        console.log('  occupant-presence from=' + from + ' type=' + (type || '(none)') + ' nick=' + nickPart);
        if (label === 'op' && nickPart === 'secondop' && type !== 'unavailable') sawOpSeeOp2Join = true;
        if (label === 'op2' && nickPart === 'stevanmosquetti') sawOp2SeeOpList = true;
        if (label === 'op' && nickPart === 'secondop' && type === 'unavailable') sawOpSeeOp2Leave = true;
        console.log('    => ' + (type === 'unavailable' ? 'LEFT (offline)' : 'IN ROOM (online)'));
      }
    }
    return true;
  }, null, null, null);
  conn.connect(`${jid}@localhost/${label}`, '12345678', (status) => {
    if (status === 5) {
      tag(label);
      console.log('  CONNECTED, sending $pres + joining ' + ROOM + ' as ' + nick);
      conn.send($pres({}).tree());
      setTimeout(() => {
        conn.send($pres({ to: `${ROOM}/${nick}` }).c('x', { xmlns: 'http://jabber.org/protocol/muc' }).tree());
      }, 1500);
    } else if ([4, 2, 10, 0].includes(status)) {
      console.error('[' + label + '] connect FAILED status', status);
    }
  });
  return conn;
}

const connOp = makeConn('op', 'stevanmosquetti', 'stevanmosquetti');
let op2Conn = null;
setTimeout(() => { op2Conn = makeConn('op2', 'secondop', 'secondop'); }, 3000);

// op2 leaves the group room at t+8s to verify the unavailable broadcast.
setTimeout(() => {
  tag('op2');
  console.log('  leaving ' + ROOM);
  if (op2Conn) {
    op2Conn.send($pres({ to: `${ROOM}/secondop`, type: 'unavailable' }).tree());
  }
}, 8000);

setTimeout(() => {
  tag('done');
  console.log('RESULT opSawOp2Join: ' + sawOpSeeOp2Join);
  console.log('RESULT op2SawInitialList: ' + sawOp2SeeOpList);
  console.log('RESULT opSawOp2Leave: ' + sawOpSeeOp2Leave);
  process.exit(0);
}, WAIT_MS);
