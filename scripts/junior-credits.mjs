import {pages} from './session-parser.mjs';

// The winter grids mix exam notices and teachers with the credits. Recognise only
// the subject labels, including abbreviations and typos used by the faculty.
const subjects = [
  [/^алгебра/i, 'Алгебра и геометрия'],
  [/^мат(?:\.\s*анализ|ематический)/i, 'Математический анализ'],
  [/^пр?актикум/i, 'Практикум на ЭВМ'],
  [/^англ(?:\.\s*|ийский\s+)язык/i, 'Английский язык'],
  [/^БЖД$/i, 'Безопасность жизнедеятельности'],
  [/^(?:русский язык|иностранный язык)/i, 'Русский язык'],
  [/^(?:обыкн?ов\.\s*диф\.|ОДУ$)/i, 'Обыкновенные дифференциальные уравнения'],
  [/^ТВиМС/i, 'Теория вероятностей и математическая статистика'],
  [/^кратные(?:\s+интегралы|$)/i, 'Кратные интегралы и ряды'],
  [/^офисные технологии/i, 'Офисные технологии'],
];

export function juniorCreditRows(items, groups, year) {
  const rows = [...items].sort((a,b) => a.y-b.y || a.cx-b.cx);
  const out = [];
  function collect(group, column) {
    if (!Object.hasOwn(groups,group)) return;
    const words = column.map(i=>i.str.trim().replace(/^\d{1,2}[.:]\d\d\.?\s+/, ""));
    for (const [pattern, name] of subjects) {
      if (!words.some(s=>pattern.test(s))) continue;
      if (name==='Русский язык' && !words.some(s=>/русский/i.test(s))) continue;
      const title = name==='Алгебра и геометрия' && words.some(s=>/аналитическая геометрия/i.test(s))
        ? 'Алгебра и аналитическая геометрия' : name;
      out.push({group,name:title,control:['зачёт']});
    }
  }

  // International students have a separate, single-group sheet on each page.
  const single = rows[0]?.str.match(/группа\s+([12]\d\d)/i);
  if (single && /зач[её]ты/i.test(rows[0].str) && rows[0].str.includes(String(year))) {
    const header = rows.find(i=>/^дисциплина$/i.test(i.str.trim()));
    if (header) collect(single[1],rows.filter(i=>i.y>header.y && Math.abs(i.cx-header.cx)<header.width));
    return out;
  }

  // Several grids share a very small page. Use the actual centres of the
  // group headers instead of relying on the scale of the PDF border strokes.
  const headings = rows.filter(i=>/^расписание зач[её]тов/i.test(i.str.trim()));
  headings.forEach((head,index)=>{
    const stamp = head.str.match(/с\s+\d\d\.(?:11|12)\.(?:20)?(\d\d)\b/i);
    if (!stamp || 2000+Number(stamp[1])!==year) return;
    const table = rows.filter(i=>i.y>head.y && i.y<(headings[index+1]?.y ?? Infinity));
    const cols = table.filter(i=>Math.abs(i.y-table[0].y)<1 && /^[12]\d\d$/.test(i.str.trim())).sort((a,b)=>a.cx-b.cx);
    cols.forEach(({cx,str},k)=>{
      const left = cols[k-1] ? (cx+cols[k-1].cx)/2 : -Infinity;
      const right = cols[k+1] ? (cx+cols[k+1].cx)/2 : Infinity;
      collect(str.trim(),table.filter(i=>i.cx>left && i.cx<right));
    });
  });
  return out;
}

export async function juniorCredits(pdfjs,bytes,groups,year) {
  return (await pages(pdfjs,bytes)).flatMap(p=>juniorCreditRows(p.items,groups,year));
}
