"""Regenerate original teaching documents with Python 3 and reportlab."""
import json
from pathlib import Path
from math import atan2, sin, cos

from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase.pdfmetrics import stringWidth

root = Path(__file__).resolve().parents[1]
W, H = 612, 792
L, R = 49, 563
ink, muted, purple, line = '#172032', '#525c71', '#5649b1', '#c5c8d6'
serif, bold, sans, strong = 'Times-Roman', 'Times-Bold', 'Helvetica', 'Helvetica-Bold'


def tx(x, y, s, size=11, f=serif, color=ink, align='left'):
    c.setFillColor(HexColor(color))
    c.setFont(f, size)
    {'left': c.drawString, 'right': c.drawRightString,
     'center': c.drawCentredString}[align](x, H-y, s)


def rule(x1, y1, x2, y2, color=line, weight=.65):
    c.setLineWidth(weight)
    c.setStrokeColor(HexColor(color))
    c.line(x1, H-y1, x2, H-y2)


def dot(x, y, radius, fill, stroke=None, weight=1):
    c.setFillColor(HexColor(fill))
    c.setLineWidth(weight)
    if stroke:
        c.setStrokeColor(HexColor(stroke))
    c.circle(x, H-y, radius, fill=1, stroke=bool(stroke))


def box(x, y, width, height, fill, stroke=None, rad=5):
    if stroke:
        c.setLineWidth(.85)
        c.setStrokeColor(HexColor(stroke))
    c.setFillColor(HexColor(fill))
    c.roundRect(x, H-y-height, width, height, rad, fill=1, stroke=bool(stroke))


def arrow(x1, y1, x2, y2, color='#777e9c'):
    t = atan2(y2-y1, x2-x1)
    rule(x1, y1, x2, y2, color, 1.15)
    for a in [t-.56, t+.56]:
        rule(x2, y2, x2-5*cos(a), y2-5*sin(a), color, 1.15)


def para(y, s, x=L, width=R-L, size=12, leading=16, f=serif):
    for ln in simpleSplit(s, f, size, width):
        tx(x, y, ln, size, f)
        y += leading
    return y


def header(n, heading):
    c.bookmarkPage(str(n))
    c.addOutlineEntry(heading, str(n))
    tx(L, 36, p['topic'].upper(), 8.5, strong, purple)
    tx(R, 36, 'RESEARCH NOTE     /     '+p['year']+'      •      '+str(index).zfill(2), 8.2, strong, muted, 'right')
    rule(L, 44, R, 44, ink, .85)
    rule(L, 748, R, 748)
    tx(L, 765, 'PaperForge   /   Teaching example with synthetic data. Not for citation.', 8.5, sans, muted)
    tx(R, 765, str(n)+'   /   4', 9, strong, muted, 'right')


def diagram(y):
    lesson = p['lesson']
    if 'stages' in lesson:
        colors = ['#6554c7', '#4276bd', '#22877c', '#6554c7']
        for n,(label,detail) in enumerate(zip(lesson['stages'],lesson['details'])):
            center = 105 + 134*n
            color = colors[n]
            tx(center,y+12,label,10.6,strong,ink,'center')
            box(center-54,y+25,108,92,'#f7f8fc','#d3d9eb',7)
            if n:
                arrow(center-76,y+67,center-59,y+67)
            if n==0:
                for k in (0,4,8):
                    box(center-22+k,y+39+k,36,38,'#fffefd',color,2)
                for k in range(4):
                    rule(center-8,y+54+7*k,center+(13 if k!=3 else 5),y+54+7*k,color,1.2)
            if n==1:
                for k in range(3):
                    dot(center-26,y+45+18*k,5,color)
                    rule(center-21,y+45+18*k,center+16,y+63,color,1)
                dot(center+20,y+63,9,color)
            if n==2:
                for k,value in enumerate((0.88,0.58,0.72)):
                    box(center-33,y+42+k*17,66,8,'#e4ebf0',None,2)
                    box(center-33,y+42+k*17,66*value,8,color,None,2)
            if n==3:
                dot(center,y+63,22,color)
                rule(center-12,y+62,center-3,y+71,'#ffffff',3)
                rule(center-3,y+71,center+12,y+54,'#ffffff',3)
            tx(center,y+104,detail,9.1,strong,color,'center')
        tx(L,y+147,'Figure 1.',11,bold)
        tx(L+46,y+147,lesson['diagramNote'],11)
        return y+147
    # Edges are drawn first. The nodes and labels stay sharp at every zoom level.
    def label(x, t):
        tx(x, y+10, t, 10.8, strong, ink, 'center')
    label(120, 'Input context')
    label(306, 'Evidence graph')
    label(489, 'Candidate scores')
    short = ['Jordan', 'Material', 'Claim', 'Alias', 'Relation', 'Answer'][index-1]
    box(55, y+38, 128, 64, '#f5f5fe', '#bbb9e6', 6)
    for row in [51, 62, 88]:
        for a, b in [(66, 86), (91, 126), (131, 169 if row != 88 else 151)]:
            rule(a, y+row, b, y+row, '#c4c2e2', 3.2)
    box(65, y+69, 47, 13, '#dbd6ff', None, 2)
    tx(88.5, y+78.5, short, 9.2, strong, purple, 'center')
    rule(119, y+75, 161, y+75, '#c4c2e2', 3.2)
    arrow(190, y+70, 220, y+70)
    colors = ['#6656cd', '#4793d2', '#37a695', '#f4aa55', '#9993df']
    spots = [(302,69,15,0),(255,49,9,1),(248,91,9,4),(284,112,7,1),
             (345,103,10,3),(365,61,9,2),(324,32,8,2),(278,28,6,4),
             (234,69,5,1),(380,85,5,3),(351,27,5,2),(320,121,5,4)]
    for a,b in [(1,7),(7,6),(6,5),(1,2),(2,3),(3,4),(4,5),(5,9),(4,9),(6,10),(5,10),(8,1),(8,2),(4,11),(3,11),(0,7),(0,2),(0,3)]:
        rule(spots[a][0], y+spots[a][1], spots[b][0], y+spots[b][1], '#abb3cd', 1)
    for k in [1,4,5,6]:
        rule(302,y+69,spots[k][0],y+spots[k][1],colors[spots[k][3]],2)
    for x,h,r,a in spots:
        dot(x,y+h,r, colors[a], '#ffffff', 1.3)
    tx(302,y+73,'m',12,bold,'#ffffff','center')
    arrow(388, y+70, 416, y+70)
    for k, (name, score, i) in enumerate([('A',.86,0),('B',.10,2),('C',.04,3)]):
        h = y+46+24*k
        dot(433,h,8,colors[i])
        tx(433,h+3,name,8,strong,'#ffffff','center')
        box(450,h-4,74,8,'#edf0f6',None,2)
        box(450,h-4,74*score,8,colors[i],None,1.4)
        tx(553,h+3,format(score,'.2f'),9,strong,ink,'right')
    tx(L,y+147,'Figure 1.',11,bold)
    tx(L+46,y+147,'From a text span to ranked candidates through weighted relational evidence.',11)
    return y+147


def document():
    lesson=p['lesson']
    header(1,'Overview')
    for y,title in zip([83,111],p['lines']):
        assert stringWidth(title,bold,24)<R-L+2, title
        tx(W/2,y,title,24,bold,align='center')
    tx(W/2,140,'     '.join(p['authors'].split(', ')),13,bold,align='center')
    tx(W/2,158,'PaperForge Research Collection    /    Illustrative study',10,sans,muted,'center')
    rule(L,178,R,178)
    tx(L,203,'Abstract',15,bold)
    y = para(222,p['abstract']+' '+p['quote']+' '+p['closing'],size=12.4,leading=16.6)
    rule(L,y+3,R,y+3)
    y = diagram(y+27)
    tx(L, y+37, '1    Introduction', 15, bold)
    left, right = 243, 320
    h = para(y+57, p['example'],width=left,size=11.75,leading=15)
    j = para(y+57, p['finding'],x=right,width=left,size=11.75,leading=15)
    assert max(h,j)<750, (p['id'],h,j)
    c.showPage()
    header(2,'Method and protocol')
    tx(L,90,'2    Method and protocol',22,bold)
    para(125,p['protocol'],size=13,leading=19)
    tx(L,239,'2.1    '+lesson['heading'],16,bold)
    end = para(265,lesson['reasoning'],size=13,leading=19)
    assert end < 356
    box(L,343,514,64,'#f5f5fc')
    tx(306,382,lesson['formula'],min(16,490/stringWidth(lesson['formula'],'Times-Italic',1)),'Times-Italic',purple,'center')
    tx(L,451,'2.2    Worked example',16,bold)
    end = para(480,lesson['worked'],size=13,leading=19)
    assert end < 595
    tx(L,600,'2.3    Evaluation split',16,bold)
    para(629,'Keep related documents together when assigning cases to splits. Choose all scoring parameters on validation cases, freeze the configuration, then compare the alternatives on the same test cases. Save the evidence associated with each prediction.',size=13,leading=19)
    c.showPage()
    header(3,'Results and analysis')
    tx(L,90,'3    Results and analysis',22,bold)
    para(125,'Table 1 compares four configurations under a common evaluation protocol. The figures are synthetic and are intended for practicing extraction, cross-paper comparison, and reporting.',size=13,leading=19)
    tx(L,222,'Table 1.   Illustrative evaluation results',13,bold)
    rule(L,240,R,240,ink,1.2)
    for i,row in enumerate([['Method',p['metric'],p['secondary']],*p['rows']]):
        y=264+35*i
        if i==4: box(L,y-21,514,32,'#f0efff',None,0)
        for j,(x,t) in enumerate(zip([L+9,388,552],row)):
            tx(x,y,t,12,strong if i in [0,4] else sans,purple if i==4 else ink,'right' if j else 'left')
        rule(L,y+12,R,y+12,ink if i in [0,4] else line,1 if i in [0,4] else .5)
    tx(L,474,'3.1    Reading the comparison',16,bold)
    delta=float(p['rows'][-1][1])-float(p['rows'][-2][1])
    para(504,f"The difference between the final two rows on the first metric is {delta:.1f} percentage points. The gap describes this collection of examples. It does not establish how the method would perform on a new population.",size=13,leading=19)
    tx(L,609,'3.2    Error patterns',16,bold)
    para(638,p['finding'],size=13,leading=19)
    c.showPage()
    header(4,'Discussion and limitations')
    tx(L,90,'4    Discussion and limitations',22,bold)
    para(125,p['finding'],size=13,leading=19)
    tx(L,231,'4.1    Sensitivity to missing evidence',16,bold)
    end = para(260,lesson['ablation'],size=13,leading=19)
    assert end < 365
    tx(L,374,'4.2    Questions for replication',16,bold)
    for i,question in enumerate(['Which sources are independent, and which repeat an earlier observation?',
                                  'Does the ranking change when the strongest source is removed?',
                                  'Which failure cases would be most costly in the intended application?']):
        tx(L,408+32*i,str(i+1).zfill(2),11,strong,purple)
        tx(L+32,408+32*i,question,12.5)
    tx(L,540,'5    Conclusion',17,bold)
    para(570,p['quote']+' '+p['closing'],size=13,leading=19)
    rule(L,674,R,674)
    para(698,'Editorial note. All authors, study settings, and results in this exercise are fictional. No external study is represented by these data.',size=10.6,leading=15,f='Times-Italic')
    c.showPage()
    c.save()


for index,p in enumerate(json.loads((root/'src/examples.json').read_text(encoding='utf-8')),1):
    c=Canvas(str(root/'src/assets'/f"{p['id']}.pdf"),pagesize=(W,H),invariant=1)
    c.setTitle(p['title'])
    c.setAuthor(p['authors'])
    c.setSubject('Synthetic teaching example - PaperForge')
    document()
