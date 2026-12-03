// Pinball as a SideQuest/Altspace Creator SDK snippet.
//
//   <bs-snippet name="pinball" title="Pinball" script="https://pinball.firer.at/snippet.js" position="0 0 0"></bs-snippet>
//
// A playable pinball machine: real ball physics, flippers, plunger, pop bumpers, slingshots, drop targets, sounds and
// lights. Everyone plays their own game on their own copy of the ball (it isn't synced).
//
// The machine is a kit (an asset bundle with the cabinet and the Visual Scripting graphs that run the game), loaded
// once for each <bs-snippet name="pinball"> element.
//
// Controls:
//   VR: grab the sides of the cabinet and use the triggers for the flippers; pull the plunger back and let go.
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
(() => {
  const SNIPPET_NAME = 'pinball';
  const BUNDLE_FILE = 'pinball';
  // The app caches kit bundles by URL, so bump this whenever the bundles are rebuilt.
  const BUNDLE_VERSION = '1';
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
      console.log(`${LOG}: loading ${key} (bundle v${BUNDLE_VERSION}) at ${x} ${y} ${z}`);
    } catch (e) {
      console.error(`${LOG}: failed to start ${key}`, e);
    }
  };

  const scan = () => document.querySelectorAll(`bs-snippet[name="${SNIPPET_NAME}"]`).forEach(start);

  window.addEventListener('bs-loaded', () => {
    const scene = BS.Scene.GetInstance();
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
    scan();
    // Placements added later, e.g. with document.createElement('bs-snippet').
    new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  });
})();
