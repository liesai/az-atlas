"""Import the unmodified SVGs used by the diagram from Microsoft's public pack."""
from pathlib import Path
import re
import sys
import zipfile
from xml.etree import ElementTree

root = Path(__file__).resolve().parents[1] / "azatlas"
icons = root / "static" / "azure"
icons.mkdir(exist_ok=True)
wanted = set(re.findall(r"'([0-9]{5,})'", (root / "catalog.mjs").read_text())) | {"10007"}
variants = {"10137": "Cache-Redis", "10227": "Entra-Managed-Identities", "10787": "Azure-Databricks"}
with zipfile.ZipFile(sys.argv[1]) as archive:
    for ident in sorted(wanted):
        candidates = [path for path in archive.namelist()
                      if "/" + ident + "-" in path and path.endswith(".svg")
                      and variants.get(ident, "") in path]
        if not candidates:
            raise ValueError(f"SVG {ident} absent")
        svg = archive.read(candidates[0])
        if not ElementTree.fromstring(svg).get("viewBox") or re.search(
                rb'<script|<foreignObject|\bon\w+\s*=|href="(?!#)|url\([^#]', svg, re.I):
            raise ValueError(candidates[0])
        (icons / (ident + ".svg")).write_bytes(svg)
print(f"{len(wanted)} SVG")
