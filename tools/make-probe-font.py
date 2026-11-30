"""PPTX出力のフォント判定に使う「空フォント」（js/pptx-export.js の PROBE_FONT_BASE64）を生成する。

開発時だけ使うスクリプトで、配布物（利用者端末）では実行しない。fontTools が必要:

    pip install fonttools
    python3 tools/make-probe-font.py > probe-font.b64

基本ラテン・ラテン拡張・CJK記号・かな・CJK統合漢字（拡張A含む）・互換漢字・全角形の全文字を、
幅0の空の字形1つへ割り当てる（cmap format 13 = many-to-one）。
"""
import base64
import io

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables._c_m_a_p import CmapSubtable

RANGES = [
    (0x20, 0x7E), (0xA0, 0x24F), (0x3000, 0x30FF), (0x3400, 0x4DBF),
    (0x4E00, 0x9FFF), (0xF900, 0xFAFF), (0xFF00, 0xFFEF),
]

fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder(['.notdef', 'blank'])
fb.setupCharacterMap({0x20: 'blank'})
empty = TTGlyphPen(None).glyph()
fb.setupGlyf({'.notdef': empty, 'blank': empty})
fb.setupHorizontalMetrics({'.notdef': (0, 0), 'blank': (0, 0)})
fb.setupHorizontalHeader(ascent=800, descent=-200)
fb.setupNameTable({'familyName': 'MdutilProbeBlank', 'styleName': 'Regular'})
fb.setupOS2(sTypoAscender=800, usWinAscent=800, usWinDescent=200)
fb.setupPost()

sub = CmapSubtable.newSubtable(13)
sub.platformID, sub.platEncID, sub.language = 3, 10, 0
sub.cmap = {cp: 'blank' for start, end in RANGES for cp in range(start, end + 1)}
fb.font['cmap'].tables.append(sub)

# 何度生成しても同じバイト列になるよう、日時を固定する。
fb.font.recalcTimestamp = False
fb.font['head'].created = fb.font['head'].modified = 0

buf = io.BytesIO()
fb.font.save(buf)
print(base64.b64encode(buf.getvalue()).decode())
