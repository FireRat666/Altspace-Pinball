// Altspace Cadet Pinball as a SideQuest/Altspace Creator SDK snippet.
//
//   <bs-snippet name="pinball" title="Altspace Cadet Pinball" script="https://pinball.firer.at/snippet.js" position="0 0 0"></bs-snippet>
//
// A playable pinball machine: real ball physics, flippers, plunger, pop bumpers, slingshots, drop targets, sounds and
// lights. One person plays at a time and everyone else in the space watches: the ball, the flippers, the score and
// the status are synced. The table is free again at game over, or when its player leaves.
//
// Leaderboard: each player's best score goes into the space's state when a game ends, and the backglass's HIGH SCORES
// button shows the top 10. Space state is only kept for 24 hours after the last change, so the board says so.
//
// The machine is a kit (an asset bundle with the cabinet and the Visual Scripting graphs that run the game), loaded
// once for each <bs-snippet name="pinball"> element.
//
// Controls:
//   VR: hold either side of the cabinet with one or both hands; the left trigger works the left flipper and the right
//       trigger the right one. Grab the plunger knob, pull it back (further = harder) and let go to launch.
//   Backglass buttons (point and click): START GAME, EXIT GAME, HIGH SCORES. One person plays at a time; anyone can
//       take over with START GAME once the player has been idle for 45 seconds.
//   PC: stand on the glowing square in front of the machine, then LeftShift / RightShift for the flippers, and hold
//       Enter and let go to launch (the longer you hold, the harder). The keys only work while you stand on the
//       square, so they don't get in the way anywhere else in the world.
//
// The app sends the keyboard to the page, not to Visual Scripting, so this script forwards the pinball keys to the
// machine's graph as pb-left-down / pb-left-up, pb-right-*, pb-launch-*.
//
// Settings (attributes on the element, all optional):
//   position     Where the machine stands, "x y z" (Unity world position, the floor under its middle).  Default "0 0 0"
//   rotation     Its rotation, "x y z" in degrees (usually just y). The player stands on its +Z side.  Default "0 0 0"
//   bundle-base  Folder URL of the kit bundles.                                       Default bundles/ next to this file
//   leaderboard  "off" hides the HIGH SCORES button.                                  Default shown
//   playfield-light  "off" turns off the lamp over the playfield (the machine's one real-time light).  Default on
//   playfield-glow   "on" makes the playfield artwork glow softly (no light), for dark worlds.        Default off
//
// Only one machine per space: copies share the same synced ball and space state.
(() => {
  const SNIPPET_NAME = 'pinball';
  const BUNDLE_FILE = 'pinball';
  // The app caches kit bundles by URL, so bump this whenever the bundles are rebuilt.
  const BUNDLE_VERSION = '13';
  const LOG = 'Pinball (snippet)';

  // BS.KeyCode values: LeftShift, RightShift, Return, KeypadEnter.
  const KEYS = { 304: 'left', 303: 'right', 13: 'launch', 271: 'launch' };

  const thisScript = document.currentScript;
  const started = new WeakSet();
  let count = 0;

  const bundleUrls = (el) => {
    const scriptUrl = el.getAttribute('script') || (thisScript && thisScript.src) || location.href;
    const custom = (el.getAttribute('bundle-base') || '').trim();
    const base = new URL(custom || 'bundles/', new URL(scriptUrl, location.href));
    if (!base.pathname.endsWith('/')) base.pathname += '/';
    const url = (platform) => new URL(`${platform}/${BUNDLE_FILE}?v=${BUNDLE_VERSION}`, base).href;
    return { windowsUrl: url('windows'), androidUrl: url('android'), linuxUrl: url('linux'), osxUrl: url('osx'), isScene: false };
  };

  const parseVector = (text, fallback) => {
    const parts = String(text || '').trim().split(/[\s,]+/).map(parseFloat);
    return parts.length === 3 && parts.every(Number.isFinite) ? parts : fallback;
  };

  const start = async (el) => {
    if (started.has(el)) return;
    started.add(el);
    const key = `pinball-${(el.getAttribute('instance') || '').trim() || ++count}`;
    const [x, y, z] = parseVector(el.getAttribute('position'), [0, 0, 0]);
    const [rx, ry, rz] = parseVector(el.getAttribute('rotation'), [0, 0, 0]);
    try {
      const obj = new BS.GameObject({
        name: key,
        localPosition: new BS.Vector3(x, y, z),
        localEulerAngles: new BS.Vector3(rx, ry, rz),
      });
      await obj.Async();
      await obj.AddComponent(new BS.AssetBundle(bundleUrls(el)));
      // "*" = the first prefab in the AssetBundle on this same object.
      await obj.AddComponent(new BS.KitItem({ path: '*' }));
      // Options the graph only hears once the kit has loaded, so each is said a few times.
      const tellMachine = (id, value = 'false') => {
        for (const ms of [2000, 5000, 10000, 20000]) {
          setTimeout(() => BS.Scene.GetInstance().SendToVisualScripting(id, value).catch(() => {}), ms);
        }
      };
      const isOff = (name) => (el.getAttribute(name) || '').trim().toLowerCase() === 'off';
      if (isOff('leaderboard')) tellMachine('pb-leaderboard');
      if (isOff('playfield-light')) tellMachine('pb-playfield-light');
      if ((el.getAttribute('playfield-glow') || '').trim().toLowerCase() === 'on') tellMachine('pb-playfield-glow', 'true');
      console.log(`${LOG}: loading ${key} (bundle v${BUNDLE_VERSION}) at ${x} ${y} ${z}`);
    } catch (e) {
      console.error(`${LOG}: failed to start ${key}`, e);
    }
  };

  // ---- Leaderboard ----
  // pinball_scores: JSON [{u: uid, n: name, s: score}], each player's best, highest first (top 20 kept).
  // pinball_board:  the text the machine's board shows (top 10). Written by whoever just finished a game.
  const SCORES_KEY = 'pinball_scores';
  const BOARD_KEY = 'pinball_board';
  const BOARD_SIZE = 10;
  const KEEP = 20;
  // Space-state string values can't hold these characters (they would be cut short).
  const clean = (text) => String(text || 'Player').replace(/[¶§|‽¤<>\n\r]/g, '').trim().slice(0, 18) || 'Player';
  const readScores = (scene) => {
    try {
      const list = JSON.parse((scene.spaceState && scene.spaceState.public && scene.spaceState.public[SCORES_KEY]) || '[]');
      return Array.isArray(list) ? list.filter((e) => e && typeof e.s === 'number') : [];
    } catch (e) {
      return [];
    }
  };
  const renderBoard = (list) => list.slice(0, BOARD_SIZE)
    .map((e, i) => `${String(i + 1).padStart(2, ' ')}.  ${e.s.toLocaleString('en-US').padStart(9, ' ')}   ${clean(e.n)}`)
    .join('\n');
  // Called by the machine's graph (Inject BullSchript) when a game ends, on the player's copy only.
  const gameOver = (scene, score) => {
    score = Math.floor(Number(score));
    const me = scene.localUser;
    if (!(score > 0) || !me) return;
    const list = readScores(scene);
    const mine = list.find((e) => e.u === me.uid);
    if (mine && mine.s >= score) return; // not a new best: the board doesn't change
    if (mine) { mine.s = score; mine.n = clean(me.name); } else list.push({ u: me.uid, n: clean(me.name), s: score });
    list.sort((a, b) => b.s - a.s);
    const top = list.slice(0, KEEP);
    scene.SetPublicSpaceProps({ [SCORES_KEY]: JSON.stringify(top), [BOARD_KEY]: renderBoard(top) });
    console.log(`${LOG}: ${me.name} scored ${score}`);
  };

  const scan = () => document.querySelectorAll(`bs-snippet[name="${SNIPPET_NAME}"]`).forEach(start);

  window.addEventListener('bs-loaded', () => {
    const scene = BS.Scene.GetInstance();
    window.pinballGameOver = (score) => gameOver(scene, score);
    // Enter and Keypad Enter share one action: only the first press and the last release count.
    const held = new Set();
    const send = (e, down) => {
      const action = KEYS[e.detail && e.detail.key];
      if (!action) return;
      if (down) { if (held.has(action)) return; held.add(action); }
      else if (!held.delete(action)) return;
      scene.SendToVisualScripting(`pb-${action}-${down ? 'down' : 'up'}`, down ? 'true' : 'false').catch(() => {});
    };
    scene.On('key-press', (e) => send(e, true));
    scene.On('key-release', (e) => send(e, false));
    // A free hand's trigger (one not holding the cabinet): the machine works that hand's flipper while the other
    // hand holds the table, and ignores it otherwise. Sent only when the trigger crosses half-way.
    const trig = { left: false, right: false };
    const sendTrigger = (side, down) => {
      if (trig[side] === down) return;
      trig[side] = down;
      scene.SendToVisualScripting(`pb-trig-${side}-${down ? 'down' : 'up'}`, down ? 'true' : 'false').catch(() => {});
    };
    const sideOf = (s) => (s === BS.HandSide.LEFT || s === 0 || s === 'LEFT' || s === 'left' ? 'left' : 'right');
    scene.On('trigger-axis-update', (e) => {
      const d = e.detail || {};
      if (typeof d.value === 'number') sendTrigger(sideOf(d.hand), d.value > 0.35);
    });
    const isTrigger = (b) => b === BS.ButtonType.TRIGGER || b === BS.ButtonType.TRIGGER_ACTION;
    scene.On('button-pressed', (e) => { const d = e.detail || {}; if (isTrigger(d.button)) sendTrigger(sideOf(d.side), true); });
    scene.On('button-released', (e) => { const d = e.detail || {}; if (isTrigger(d.button)) sendTrigger(sideOf(d.side), false); });
    scan();
    // Placements added later, e.g. with document.createElement('bs-snippet').
    new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  });
})();
