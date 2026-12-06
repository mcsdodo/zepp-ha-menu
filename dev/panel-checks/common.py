import sys, json
sys.path.insert(0, __import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), '..', 'pw'))
from halogin import login
P = "ha-menu-panel"
FIND = """() => { const f = (r) => { const x = r.querySelector('ha-menu-panel'); if (x) return x; for (const el of r.querySelectorAll('*')) { if (el.shadowRoot) { const y = f(el.shadowRoot); if (y) return y } } return null }; window.__p = f(document); return !!window.__p }"""

def open_panel(b, w=1440, h=1100, scheme='light', simple=False, dark=False):
    ctx = b.new_context(viewport={"width": w, "height": h}, color_scheme=scheme)
    login(ctx, dark=dark) if dark else login(ctx)
    if simple:
        ctx.add_init_script("try { localStorage.setItem('ha-menu-simple', '1') } catch (e) {}")
    else:
        ctx.add_init_script("try { localStorage.removeItem('ha-menu-simple') } catch (e) {}")
    pg = ctx.new_page()
    logs = []
    pg.on("pageerror", lambda e: logs.append("pageerror: " + str(e)[:300]))
    pg.on("console", lambda m: logs.append(m.type + ": " + m.text[:300]) if m.type == "error" else None)
    pg.goto("http://127.0.0.1:8123/ha-menu")
    pg.wait_for_selector(f"{P} .irow", timeout=60000)
    pg.wait_for_timeout(2500)
    pg.evaluate(FIND)
    return ctx, pg, logs
