# -*- coding: utf-8 -*-
"""把 pandoc 生成的 docx 按中文教材版式重排"""
import sys, io
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

SRC = sys.argv[1]
DST = sys.argv[2]

doc = Document(SRC)


def style_by_id(doc, sid):
    for s in doc.styles:
        if s.style_id == sid:
            return s
    return None


def set_font(style, ascii_font, cn_font, size=None, bold=None, color=None):
    f = style.font
    f.name = ascii_font
    if size is not None:
        f.size = Pt(size)
    if bold is not None:
        f.bold = bold
    if color is not None:
        f.color.rgb = color
    rPr = style.element.get_or_add_rPr()
    rFonts = rPr.find(qn('w:rFonts'))
    if rFonts is None:
        rFonts = OxmlElement('w:rFonts')
        rPr.append(rFonts)
    rFonts.set(qn('w:ascii'), ascii_font)
    rFonts.set(qn('w:hAnsi'), ascii_font)
    rFonts.set(qn('w:eastAsia'), cn_font)


# ---------- 页面：A4，教材常用页边距 ----------
for sec in doc.sections:
    sec.page_width = Cm(21.0)
    sec.page_height = Cm(29.7)
    sec.top_margin = Cm(2.5)
    sec.bottom_margin = Cm(2.3)
    sec.left_margin = Cm(2.6)
    sec.right_margin = Cm(2.4)
    sec.header_distance = Cm(1.5)
    sec.footer_distance = Cm(1.4)

# ---------- 样式 ----------
normal = style_by_id(doc, 'Normal')
if normal:
    set_font(normal, 'Times New Roman', '宋体', 12)
    normal.paragraph_format.line_spacing = 1.45
    normal.paragraph_format.space_after = Pt(0)
    normal.paragraph_format.space_before = Pt(0)

body = style_by_id(doc, 'BodyText')
if body:
    set_font(body, 'Times New Roman', '宋体', 12)
    body.paragraph_format.line_spacing = 1.45
    body.paragraph_format.space_after = Pt(3)
    body.paragraph_format.first_line_indent = Pt(24)

fp = style_by_id(doc, 'FirstParagraph')
if fp:
    set_font(fp, 'Times New Roman', '宋体', 12)
    fp.paragraph_format.line_spacing = 1.45
    fp.paragraph_format.space_after = Pt(3)
    fp.paragraph_format.first_line_indent = Pt(24)

compact = style_by_id(doc, 'Compact')
if compact:
    set_font(compact, 'Times New Roman', '宋体', 11.5)
    compact.paragraph_format.line_spacing = 1.35
    compact.paragraph_format.space_after = Pt(2)

for sid, size, before, after in [('Heading1', 18, 18, 12),
                                 ('Heading2', 14, 14, 8),
                                 ('Heading3', 12, 10, 6)]:
    st = style_by_id(doc, sid)
    if st:
        set_font(st, 'Arial', '黑体', size, True, RGBColor(0x1f, 0x1f, 0x1d))
        st.paragraph_format.space_before = Pt(before)
        st.paragraph_format.space_after = Pt(after)
        st.paragraph_format.line_spacing = 1.2
        st.paragraph_format.first_line_indent = Pt(0)
        st.paragraph_format.keep_with_next = True

src = style_by_id(doc, 'SourceCode')
if src:
    set_font(src, 'Consolas', 'Consolas', 9)
    src.paragraph_format.line_spacing = 1.0
    src.paragraph_format.space_before = Pt(4)
    src.paragraph_format.space_after = Pt(4)
    src.paragraph_format.left_indent = Cm(0.4)
    src.paragraph_format.first_line_indent = Pt(0)

title = style_by_id(doc, 'Title')
if title:
    set_font(title, 'Arial', '黑体', 26, True)
    title.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.space_before = Pt(90)
    title.paragraph_format.space_after = Pt(10)

sub = style_by_id(doc, 'Subtitle')
if sub:
    set_font(sub, 'Arial', '黑体', 15, False)
    sub.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    sub.paragraph_format.space_after = Pt(8)

date = style_by_id(doc, 'Date')
if date:
    set_font(date, 'Times New Roman', '宋体', 12)
    date.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER

toc_h = style_by_id(doc, 'TOCHeading')
if toc_h:
    set_font(toc_h, 'Arial', '黑体', 16, True)

# ---------- 代码块加浅灰底 ----------
def shade_paragraph(p, fill='F6F6F4'):
    pPr = p._p.get_or_add_pPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), fill)
    pPr.append(shd)


code_count = 0
for p in doc.paragraphs:
    if p.style is not None and p.style.style_id == 'SourceCode':
        shade_paragraph(p)
        code_count += 1

# ---------- 表格 ----------
def shade_cell(cell, fill):
    tcPr = cell._tc.get_or_add_tcPr()
    for old in tcPr.findall(qn('w:shd')):
        tcPr.remove(old)
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), fill)
    # OOXML 规定 tcPr 里 shd 必须排在 noWrap 之前，直接 append 可能被 Word 忽略
    tcPr.insert_element_before(shd, 'w:noWrap', 'w:tcMar', 'w:textDirection',
                               'w:tcFitText', 'w:vAlign', 'w:hideMark')


def set_table_borders(table):
    tbl = table._tbl
    tblPr = tbl.tblPr
    for old in tblPr.findall(qn('w:tblBorders')):
        tblPr.remove(old)
    borders = OxmlElement('w:tblBorders')
    for edge in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        el = OxmlElement('w:' + edge)
        el.set(qn('w:val'), 'single')
        el.set(qn('w:sz'), '4')
        el.set(qn('w:space'), '0')
        el.set(qn('w:color'), '999999')
        borders.append(el)
    # tblBorders 必须排在 shd / tblLayout / tblCellMar / tblLook 之前
    tblPr.insert_element_before(borders, 'w:shd', 'w:tblLayout',
                                'w:tblCellMar', 'w:tblLook', 'w:tblCaption',
                                'w:tblDescription')


def text_width(s):
    """中文按 2 个宽度、西文按 1 个宽度估算"""
    w = 0
    for ch in s:
        w += 2 if ord(ch) > 127 else 1
    return w


def fit_columns(table, total_cm=15.9):
    ncol = len(table.columns)
    if ncol == 0:
        return
    need = [0] * ncol
    for row in table.rows:
        for i, cell in enumerate(row.cells):
            if i >= ncol:
                continue
            for line in cell.text.split('\n'):
                need[i] = max(need[i], text_width(line))
    need = [max(2, x) for x in need]
    tot = sum(need) or 1
    raw = [total_cm * x / tot for x in need]
    raw = [max(1.7, x) for x in raw]
    k = total_cm / sum(raw)
    final = [x * k for x in raw]
    for i, col in enumerate(table.columns):
        col.width = Cm(final[i])
        for cell in col.cells:
            cell.width = Cm(final[i])


table_count = 0
for t in doc.tables:
    try:
        t.style = doc.styles['Table Grid']
    except Exception:
        set_table_borders(t)
    set_table_borders(t)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    fit_columns(t)
    table_count += 1
    for ri, row in enumerate(t.rows):
        for cell in row.cells:
            for p in cell.paragraphs:
                p.paragraph_format.first_line_indent = Pt(0)
                p.paragraph_format.space_after = Pt(0)
                p.paragraph_format.line_spacing = 1.15
                ncol = len(t.columns)
                fsize = 10.5 if ncol <= 4 else (9.5 if ncol <= 6 else 9)
                for r in p.runs:
                    r.font.size = Pt(fsize)
                    if r.font.name is None:
                        r.font.name = 'Times New Roman'
            if ri == 0:
                shade_cell(cell, 'EFEEE8')
                for p in cell.paragraphs:
                    for r in p.runs:
                        r.font.bold = True

# ---------- 页脚页码 ----------
def add_page_footer(section):
    footer = section.footer
    p = footer.paragraphs[0] if footer.paragraphs else footer.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.first_line_indent = Pt(0)
    run = p.add_run()
    run.font.size = Pt(9)
    run.font.name = 'Times New Roman'
    fld_begin = OxmlElement('w:fldChar')
    fld_begin.set(qn('w:fldCharType'), 'begin')
    instr = OxmlElement('w:instrText')
    instr.set(qn('xml:space'), 'preserve')
    instr.text = ' PAGE '
    fld_end = OxmlElement('w:fldChar')
    fld_end.set(qn('w:fldCharType'), 'end')
    run._r.append(fld_begin)
    run._r.append(instr)
    run._r.append(fld_end)


for sec in doc.sections:
    add_page_footer(sec)

# ---------- 打开时自动更新目录域 ----------
settings = doc.settings.element
for old in settings.findall(qn('w:updateFields')):
    settings.remove(old)
uf = OxmlElement('w:updateFields')
uf.set(qn('w:val'), 'true')
settings.append(uf)

# ---------- 封面分页 / 目录标题中文化 / 正文另起一页 ----------
from docx.enum.text import WD_BREAK

for p in doc.paragraphs:
    if p.style is not None and p.style.style_id == 'Date':
        p.add_run().add_break(WD_BREAK.PAGE)
        break

# 目录是 Word 的 sdt 块，python-docx 的 paragraphs 里看不到，只能改 XML
body = doc.element.body
for t in body.iter(qn('w:t')):
    if t.text and t.text.strip() == 'Table of Contents':
        t.text = '目录'

for p in doc.paragraphs:
    if p.style is not None and p.style.style_id == 'Heading1':
        p.paragraph_format.page_break_before = True
        break

doc.save(DST)
print('代码块:', code_count, '表格:', table_count)
print('已保存:', DST)
