"""Embed the exact sealed release into the existing JS config for local Mac builds."""
import hashlib, json, re, sys
from pathlib import Path
root=Path(sys.argv[1]); ui=root/'modulos/cuaderno-integrado/ui'
config=ui/'ratified-release-config.js'
sha=re.search(r'"([0-9a-f]{64})"',config.read_text()).group(1)
source=ui/f'ratified-release-{sha}.json'; payload=source.read_bytes()
assert hashlib.sha256(payload).hexdigest()==sha
text=payload.decode('utf-8'); assert text.encode('utf-8')==payload
config.write_text(f'export const releaseSha256 = "{sha}";\nexport const embeddedRelease = '+json.dumps(text,ensure_ascii=True)+';\n',encoding='utf-8')
# The original sealed JSON is retained in the source/continuity package; the local compiled copy needs only the embedded bytes.
source.unlink()
