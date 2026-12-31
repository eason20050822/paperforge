import { zipSync, strToU8 } from 'fflate'
import { mdCell, texCell } from './export'
import { bibAuthors, numeric, styles, type Reference, type Span } from './references'
import { citationText, renderBody, type Writing, type Analysis, type Located } from './writing'

const mathSymbols: Record<string, string> = {
  α: 'alpha',
  β: 'beta',
  γ: 'gamma',
  δ: 'delta',
  ε: 'varepsilon',
  ζ: 'zeta',
  η: 'eta',
  θ: 'theta',
  ι: 'iota',
  κ: 'kappa',
  λ: 'lambda',
  μ: 'mu',
  ν: 'nu',
  ξ: 'xi',
  π: 'pi',
  ρ: 'rho',
  σ: 'sigma',
  τ: 'tau',
  υ: 'upsilon',
  φ: 'varphi',
  χ: 'chi',
  ψ: 'psi',
  ω: 'omega',
  Γ: 'Gamma',
  Δ: 'Delta',
  Θ: 'Theta',
  Λ: 'Lambda',
  Ξ: 'Xi',
  Π: 'Pi',
  Σ: 'Sigma',
  Υ: 'Upsilon',
  Φ: 'Phi',
  Ψ: 'Psi',
  Ω: 'Omega',
  '←': 'leftarrow',
  '→': 'rightarrow',
  '⇒': 'Rightarrow',
  '↔': 'leftrightarrow',
  '↑': 'uparrow',
  '↓': 'downarrow',
  '≈': 'approx',
  '≤': 'leq',
  '≥': 'geq',
  '≠': 'neq',
  '±': 'pm',
  '×': 'times',
  '∑': 'sum',
  '∈': 'in',
  '∞': 'infty',
  '∂': 'partial',
  '○': 'circ',
  '∪': 'cup',
  '∩': 'cap',
  '⋅': 'cdot',
  '√': 'surd',
}
export function escapeText(input: string) {
  return input
    .replace(/\r\n?/g, '\n')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .split('\n')
    .map((s) =>
      texCell(s).replace(/[α-ωΓΔΘΛΞΠΣΥΦΨΩ←→⇒↔↑↓≈≤≥≠±×∑∈∞∂○∪∩⋅√]/g, (c) =>
        mathSymbols[c] ? '\\ensuremath{\\' + mathSymbols[c] + '}' : c,
      ),
    )
    .join('\n')
}
function typeset(spans: Span[], tex: boolean) {
  return spans
    .map(({ text, italic }) => {
      if (tex) {
        const s = escapeText(text).replace(/([/:])/g, '$1\\allowbreak{}')
        return italic ? '\\emph{' + s + '}' : s
      }
      const s = mdCell(text)
      return italic ? '*' + s + '*' : s
    })
    .join('')
}
export function relatedMarkdown(w: Writing, a: Analysis) {
  const sections = a.sections.map(
    (s) =>
      '## ' +
      (s.title || '未命名小节') +
      '\n\n' +
      renderBody(
        s,
        (v) => v,
        (t) => citationText(t, a, w.style),
      ),
  )
  const list = a.lines.map(
    (row) => (numeric(w.style) ? '[' + row.number + '] ' : '') + typeset(row.spans, false),
  )
  if (list.length) sections.push('## 参考文献\n\n' + list.join('\n\n'))
  return '# ' + (w.title || '相关工作') + '\n\n' + sections.join('\n\n') + '\n'
}
// The export is a self-contained XeLaTeX manuscript. The companion BibTeX
// file is for use with the student's own .bst, biblatex or thesis template.
export function relatedLatex(w: Writing, a: Analysis) {
  const isNum = numeric(w.style)
  const cite = (t: Located) => {
    if (t.issues.length) return '\\textbf{' + escapeText(citationText(t, a, w.style)) + '}'
    if (w.style === 'gb' && t.cites.every((i) => !i.locator))
      return '\\cite{' + t.cites.map((i) => i.key).join(',') + '}'
    const parts = t.cites.map((c) => {
      const row = a.byKey.get(c.key)!
      // Keep short page locators with their citation even at the line margin.
      // Escape user input first, then insert only known TeX nonbreaking spaces.
      const page = escapeText(c.locator).replace(/^(pp?\.)\s+(?=\d)/i, '$1~')
      if (isNum) return '\\cite{' + c.key + '}' + (page ? '~(' + page + ')' : '')
      return (
        '\\hyperlink{ref.' +
        row.number +
        '}{' +
        escapeText(row.label) +
        (page ? ',~' + page : '') +
        '}'
      )
    })
    return isNum ? parts.join(', ') : '(' + parts.join('; ') + ')'
  }
  const lines = [
    '% !TeX program = xelatex',
    '% Compile twice with XeLaTeX. The references below follow ' + styles[w.style] + '.',
    '% references.bib contains the same cited works for use with a thesis template.',
    '\\documentclass[UTF8,zihao=-4,a4paper,fontset=fandol]{ctexart}',
    '\\usepackage[margin=25mm]{geometry}',
    '\\usepackage[hidelinks]{hyperref}',
    '\\setlength{\\emergencystretch}{3em}',
    '\\begin{document}',
    '\\pagestyle{plain}',
    '\\section*{' + escapeText(w.title || '相关工作') + '}',
  ]
  for (const section of a.sections) {
    lines.push(
      '',
      '\\subsection*{' + escapeText(section.title || '未命名小节') + '}',
      renderBody(section, escapeText, cite).replace(/\n+/g, '\n\n'),
    )
  }
  if (a.lines.length) {
    lines.push('', '\\begingroup', '\\small', '\\sloppy')
    if (isNum) {
      lines.push('\\begin{thebibliography}{' + a.lines.length + '}')
      for (const row of a.lines)
        lines.push('\\bibitem{' + row.ref.key + '} ' + typeset(row.spans, true))
      lines.push('\\end{thebibliography}')
    } else {
      lines.push('\\section*{参考文献}')
      for (const row of a.lines)
        lines.push(
          '\\par\\hangindent=2em\\noindent\\hypertarget{ref.' +
            row.number +
            '}{}' +
            typeset(row.spans, true) +
            '\\par\\smallskip',
        )
    }
    lines.push('\\endgroup')
  }
  lines.push('\\end{document}', '')
  return lines.join('\n')
}
function bibEntry(r: Reference) {
  const accepted = [
    'article',
    'book',
    'inbook',
    'incollection',
    'inproceedings',
    'conference',
    'proceedings',
    'mastersthesis',
    'phdthesis',
    'techreport',
    'manual',
    'unpublished',
    'misc',
    'collection',
    'thesis',
    'report',
    'dataset',
    'online',
    'patent',
  ]
  const type = accepted.includes(r.type) ? r.type : 'misc'
  const allowed = [
    'editor',
    'translator',
    'edition',
    'series',
    'organization',
    'publisher',
    'address',
    'institution',
    'school',
    'volume',
    'number',
    'issue',
    'pages',
    'chapter',
    'month',
    'date',
    'isbn',
    'issn',
    'booktitle',
    'journal',
    'howpublished',
    'url',
    'urldate',
    'archiveprefix',
    'primaryclass',
    'note',
    'type',
    'abstract',
    'keywords',
  ]
  const fields: Record<string, string> = {}
  for (const k of allowed) if (r.fields[k]) fields[k] = r.fields[k]
  fields.title = r.title
  fields.year = r.year
  fields.doi = r.doi
  if (r.arxiv) {
    fields.eprint = r.arxiv
    fields.archiveprefix ||= 'arXiv'
  }
  if (r.url) fields.url = r.url
  if (r.pages) fields.pages = r.pages.replace(/–/g, '--')
  if (r.issue) {
    fields.number = r.issue
    delete fields.issue
  }
  if (r.venue) {
    if (r.kind === 'article') fields.journal = r.venue
    else if (r.kind === 'conference' || r.kind === 'chapter') fields.booktitle = r.venue
    else if (r.kind === 'thesis') fields.school ||= r.venue
    else if (r.kind === 'report') fields.institution ||= r.venue
    else if (r.kind === 'book') fields.publisher ||= r.venue
    else if (!r.arxiv) fields.howpublished ||= r.venue
  }
  if (r.kind === 'thesis' || r.kind === 'report') {
    const school = r.publisher || r.venue
    if (school) fields[r.kind === 'thesis' ? 'school' : 'institution'] = school
    delete fields.publisher
  }
  if (r.p.sample) fields.note = '教学示例，数据为模拟值，请勿正式引用'
  const values = Object.entries(fields)
    .filter(([, v]) => v)
    .map(([k, v]) => '  ' + k + ' = {' + escapeText(v) + '}')
  if (r.authors.length) values.unshift('  author = {' + bibAuthors(r, escapeText) + '}')
  return '@' + type + '{' + r.key + ',\n' + values.join(',\n') + '\n}'
}
export function bibliography(a: Analysis) {
  return a.lines.map((row) => bibEntry(row.ref)).join('\n\n') + '\n'
}
export function projectZip(w: Writing, a: Analysis) {
  if (a.issues.length) throw Error('请先修正悬空或重复的引用键。')
  const files = {
    'related_work.tex': strToU8(relatedLatex(w, a)),
    'references.bib': strToU8(bibliography(a)),
  }
  return new Blob([zipSync(files).slice()], { type: 'application/zip' })
}
