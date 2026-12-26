import {createHash} from 'node:crypto';
import {announcedCredits} from '../lib/announced-credits.mjs';
import {parseGrid} from './session-parser.mjs';
import {juniorCredits} from './junior-credits.mjs';
import {seniorCredits} from './senior-credits.mjs';
import {masterAssessments, masterCredits} from './master-assessments.mjs';

// Expansions from the faculty's published list of exam subjects. The group and
// presence of a subject come exclusively from the current exam grid.
const names = {
  ИстРос:'История России', АиГ:'Алгебра и геометрия', АиАЯ:'Алгоритмы и алгоритмические языки',
  КлМех:'Классическая механика', ВвЧМ:'Введение в численные методы', ОС:'Операционные системы', Фил:'Философия',
  Экон:'Экономика', ФВП:'Физика волновых процессов', ИУ:'Интегральные уравнения', ФА:'Функциональный анализ',
  УМФ:'Уравнения математической физики', МиВ:'Матрицы и вычисления', МРСУ:'Методы решения сеточных уравнений',
  ОАД:'Основы анализа данных', ТО:'Теория оптимизации', ОК:'Основы кибернетики', СтФ:'Статистическая физика',
  АМ:'Актуарная математика', ПВФА:'Прикладные вопросы функционального анализа', ТМ:'Теоретическая механика',
  МРС:'Механика робототехнических систем', ММТУО:'Математические методы в теории управления и оптимизации',
  МнА:'Многозначный анализ', МОТВ:'Математические основы теории вероятностей', ММРО:'Математические методы распознавания образов',
  ИВДМ:'Избранные вопросы дискретной математики', ПА:'Прикладная алгебра', КГиМ:'Компьютерная графика и мультимедиа',
  БД:'Базы данных', ВСэвм:'Введение в сети ЭВМ', ИМИРИС:'Имитационное моделирование в исследовании и разработке информационных систем',
  ЯПPython:'Язык программирования Python', ССПП:'Средства и системы параллельного программирования',
  ФП:'Функциональное программирование', АНД:'Анализ неструктурированных данных', КЯОС:'Конструирование ядра операционной системы',
  ТОИБ:'Теоретические основы информационной безопасности', БКС:'Безопасность компьютерных систем',
  ТИИО:'Теория игр и исследование операций', ДГУЧП:'Дополнительные главы уравнений в частных производных',
  ОЗ:'Обратные задачи', ЧММФ:'Численные методы математической физики', ММЧА:'Математические методы численного анализа',
  ММГ:'Математические модели гидродинамики', ВНИ:'Визуализация в научных исследованиях', ЦФРЭ:'Целые функции и ряды экспонент',
  НМЗО:'Ньютоновские методы для задач оптимизации и вариационных задач', ТР:'Теория риска',
  ДГДМК:'Дополнительные главы дискретной математики и кибернетики', ММУП:'Математические модели управляемых процессов',
  ПДИ:'Позиционные дифференциальные игры', УОВП:'Условия оптимальности высших порядков', ЭТФК:'Элементы теории фильтрации Калмана',
  УМАС:'Управление мультиагентными системами', ТОС:'Теория обратной связи', САиМ:'Стохастический анализ и моделирование',
  ВИ:'Вариационное исчисление', ДГСП:'Дополнительные главы случайных процессов',
  МОМСА:'Методы одномерного и многомерного статистического анализа', ПЗТВ:'Прикладные задачи теории вероятностей',
  БММО:'Байесовские методы машинного обучения', ИВТГ:'Избранные вопросы теории графов', СА:'Сложность алгоритмов',
  МЛЛП:'Математическая логика и логическое программирование', РС:'Распределённые системы', КК:'Конструирование компиляторов',
  ОНСП:'Основы нечётких систем и их приложений', 'ППС++':'Проектирование и программирование на С++',
  ПВРС:'Планирование вычислений в распределённых системах', КВ:'Квантовые вычисления',
  ВРОД:'Высокопроизводительная и распределённая обработка данных', ИИ:'Искусственный интеллект',
  МСИП:'Методы и средства информационного поиска', ВФП:'Введение в функциональное программирование', ООТ:'Основы обработки текстов',
  КАХФ:'Коды аутентификации и хэш-функции', ВвТСВ:'Введение в теорию сложности вычислений', КП:'Криптопротоколы',
  МТАП:'Математическая теория анализа программ', 'ООП:технологииNET':'Объектно-ориентированное программирование, технологии .NET',
  УправлениепроцессамивИТ:'Управление процессами в информационных технологиях', РазработкаБДMSSQLServer:'Разработка баз данных MS SQL Server',
};

export function examEntry({date,time,room,subject},course) {
  const tail = !room && subject.match(/\s(П-\d+(?:,\d+)*[а-я]?|МЗ\+|\d{2,3}(?:,\d{3})*)$/);
  if (tail) { room=tail[1]; subject=subject.slice(0,tail.index); }
  const key = subject.replace(/^д\/в\s*/i,'').replace(/[\s.]/g,'');
  const title = key==='МА' && (course===1 || course===2)
    ? 'Математический анализ '+(course===1?'I':'III') : Object.hasOwn(names,key) ? names[key] : subject;
  return {date,time,room,subject:title,lecturer:''};
}

export function assessmentFiles(links) {
  const files=[];
  for (const {url,label} of links) {
    if (files.some(f=>f.url===url)) continue;
    const credit=label.match(/^Расписание зач[её]тов\s+(?:группы\s+)?([1-4])/i);
    const exam=label.match(/^Бакалавриат\s+(ПМИ|ФИИТ)\s+([1-4])\s*курс/i);
    const master=label.match(/^(НЕинтегрированная\s+)?магистратура\s+([12])\s*кур[сc]/i);
    if (credit) files.push({kind:'credit',course:+credit[1],url,label});
    else if (/^Расписание зач[её]тов магистратуры$/i.test(label)) files.push({kind:'masterCredit',course:5,url,label});
    else if (exam) files.push({kind:'exam',course:+exam[2],url,label:'Экзамены · '+label});
    else if (master) files.push({kind:'master',course:(master[1]?6:4)+Number(master[2]),url,label:'Экзамены · '+label});
  }
  return files;
}

async function parseFile(file, bytes, groups, year, pdfjs) {
  const {kind,course}=file;
  if (kind==='masterCredit') return masterCredits(pdfjs,bytes,groups,year);
  if (kind==='master') return masterAssessments(pdfjs,bytes,groups,year);
  if (kind==='credit') return (course<3?juniorCredits:seniorCredits)(pdfjs,bytes,groups,year);
  const grid=await parseGrid(pdfjs,bytes,course);
  if (grid.year!==year) throw Error('Другой учебный год в PDF экзаменов.');
  const result=[];
  for (const [group,entries] of Object.entries(grid.entries)) {
    for (const e of entries) {
      if (!e.date.startsWith(year+'-12-') && !e.date.startsWith((year+1)+'-01-')) continue;
      const exam=examEntry(e,course);
      result.push({group,name:exam.subject,control:['экзамен'],exam});
    }
  }
  return result;
}

// One check of the index every sync. PDF grids are re-read when a link or group
// changes, or once a day to catch a file replaced under an unchanged URL.
export async function collectAssessments({page,links,pdfjs,download,previous,groups,now}) {
  const {title,season,year}=page;
  const matches=(f,id)=>f.kind==='masterCredit' ? /^[56]/.test(id) : +id[0]===f.course;
  const files=assessmentFiles(links).filter(f=>Object.keys(groups).some(id=>matches(f,id)));
  if (!files.length || !year || season!=='winter') throw Error('Не найдены PDF зимней сессии.');
  const key=createHash('sha256').update(JSON.stringify([3,files,Object.entries(groups).map(([id,g])=>[id,g.page,g.label,/^[56]/.test(id)?g.lessons?.map(l=>[l.title,l.detail]):null])])).digest('hex');
  const prior=previous?.session;
  const same=prior?.season===season && prior?.year===year;
  if (same && !previous.errors?.session && prior.assessmentKey===key && previous.checkedAt?.slice(0,10)===now().slice(0,10)) return prior;
  const lists={}, exams={}, sources=[], bookings=new Map();
  const add=({group,name,control,exam,dates,roomBookings})=>{
    for(const slot of roomBookings || []) {
      const {date,room,time,end}=slot;
      if (date && room) bookings.set([date,room,time,end].join('|'),slot);
    }
    if (!Object.hasOwn(groups,group) || !name) return;
    if (exam) (exams[group] ||= []).push(exam);
    const list=lists[group] ||= [];
    let item=list.find(e=>e.name===name);
    if (!item) {
      item={name,control:[],short:'',lecturer:'',position:'',program:+group[0]>=5?'master':/^.[4][12]$/.test(group)?'fiit':'pmi'};
      list.push(item);
    }
    // A credit and an exam may share a subject, but never share their dates.
    // The full timed exam grid is kept in exams[group] for the calendar.
    for (const form of control) {
      if (!item.control.includes(form)) item.control.push(form);
      if (!dates?.length) continue;
      const byForm=item.datesByControl ||= {};
      byForm[form]=[...new Set([...(byForm[form] || []),...dates])].sort();
    }
  };
  const failed=[];
  async function load(file) {
    const {url,label}=file;
    try {
      const entries=await parseFile(file,await download(url),groups,year,pdfjs);
      const rows=entries.filter(row=>matches(file,row.group) && Object.hasOwn(groups,row.group));
      if (!rows.length) throw Error('Пустой перечень предметов.');
      return {rows,source:{url,label,groups:[...new Set(rows.map(r=>r.group))]}};
    } catch (e) {
      failed.push(label);
      console.warn('Не удалось проверить '+label+': '+e.message);
    }
  }
  // Limit concurrent requests and PDF workers. Process results in document order.
  for (let i=0;i<files.length;i+=2) {
    for (const result of await Promise.all(files.slice(i,i+2).map(load))) {
      if (!result) continue;
      sources.push(result.source);
      result.rows.forEach(add);
    }
    if (failed.length>=3) break;
  }
  if (!sources.length || (same && failed.length)) throw Error('Не удалось проверить документы сессии: '+failed.join(', '));
  // Local announcements cover a few credits absent from the general PDF.
  if (groups['114']) for (const e of announcedCredits('114',year)) {
    if (e.commission || e.retake) continue;
    const name=e.subject==='БЖД'?'Безопасность жизнедеятельности':e.subject==='ЭВМ'?'Практикум на ЭВМ':e.subject;
    add({group:'114',name,control:['зачёт'],dates:[e.date]});
  }
  return {title,season,year,sources,lists,exams,credits:{},roomBookings:[...bookings.values()],assessmentKey:failed.length?undefined:key};
}
