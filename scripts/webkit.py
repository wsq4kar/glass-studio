# Opens a page in WebKitGTK (the engine family of Safari) without a visible window: python3 scripts/webkit.py URL [shot.png] [seconds] [w h]
# Needs webkitgtk-6.0 and gtk4-broadwayd. WebKit only draws while somebody looks, so open http://127.0.0.1:PORT/ (printed first)
# in a headless browser; scripts/webkit.mjs does both.
import os, subprocess, sys, time
url = sys.argv[1]; shot = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != '-' else None
secs = float(sys.argv[3]) if len(sys.argv) > 3 else 20; w, h = (int(v) for v in (sys.argv[4:6] or (390, 844)))
n = 200 + os.getpid() % 700; display = f':{n}'
server = subprocess.Popen(['gtk4-broadwayd', '--address', '127.0.0.1', '--port', str(8080 + n), display], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.5); print('PORT', 8080 + n, flush=True)
os.environ.update(GDK_BACKEND='broadway', BROADWAY_DISPLAY=display)
import gi
gi.require_version('Gtk', '4.0'); gi.require_version('WebKit', '6.0')
from gi.repository import GLib, Gtk, WebKit
Gtk.init()
view = WebKit.WebView(network_session=WebKit.NetworkSession.new_ephemeral()); s = view.get_settings()
s.set_property('enable-webgl', True); s.set_property('enable-write-console-messages-to-stdout', True); s.set_property('hardware-acceleration-policy', WebKit.HardwareAccelerationPolicy.ALWAYS)
win = Gtk.Window(); win.set_default_size(w, h); win.set_child(view); win.present(); loop = GLib.MainLoop()
def done(v, res):
    try: v.get_snapshot_finish(res).save_to_png(shot)
    except Exception as e: print('snapshot failed:', e)
    loop.quit()
def end():
    if shot: view.get_snapshot(WebKit.SnapshotRegion.VISIBLE, WebKit.SnapshotOptions.NONE, None, done)
    else: loop.quit()
    return False
GLib.timeout_add(int(secs * 1000), end); view.load_uri(url)
try: loop.run()
except KeyboardInterrupt: pass
finally: server.terminate()
