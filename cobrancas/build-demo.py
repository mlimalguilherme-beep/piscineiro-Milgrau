# Gera um único arquivo HTML com a demonstração (npm run build:demo).
import glob, sys
out = sys.argv[1] if len(sys.argv) > 1 else "dist-demo/robo-cobranca-demo.html"
js = open(glob.glob("dist-demo/assets/*.js")[0], encoding="utf-8").read().replace("</script", "<\\/script")
css = open(glob.glob("dist-demo/assets/*.css")[0], encoding="utf-8").read()
html = f"""<meta charset="utf-8">
<title>Robô de Cobrança</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="color-scheme" content="light">
<style>{css}
html,body{{background:#f1f5f9;color:#0f172a}}
</style>
<div id="root"></div>
<script type="module">{js}</script>
"""
open(out, "w", encoding="utf-8").write(html)
print(out, len(html))
