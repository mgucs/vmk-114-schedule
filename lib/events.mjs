// Group announcements with no confirmed start time. Show once on their date, outside the regular grid.
export const EVENTS = [
  {group:'114', date:'2026-10-17', kind:'test', title:'Контрольная по матанализу', subject:'Математический анализ'},
  {group:'114', date:'2026-10-28', kind:'colloquium', title:'Коллоквиум по линейной алгебре', subject:'Алгебра и геометрия'},
  {group:'114', date:'2026-11-11', kind:'colloquium', title:'Коллоквиум по матанализу', subject:'Математический анализ'},
  {group:'114', date:'2026-12-01', kind:'colloquium', title:'Коллоквиум по алгоритмам', subject:'Алгоритмы и алгоритмические языки'},
  {group:'114', date:'2026-12-05', kind:'test', title:'Контрольная по матанализу', subject:'Математический анализ'},
  {group:'114', date:'2026-12-12', kind:'test', title:'Контрольная по линейной алгебре', subject:'Алгебра и геометрия'},
  {group:'114', date:'2026-12-16', kind:'extra', title:'Дополнительная пара по матанализу', subject:'Математический анализ'},
  {group:'114', date:'2026-12-18', kind:'quiz', title:'Опрос по теории матанализа', subject:'Математический анализ'},
  {group:'114', date:'2026-12-19', kind:'test', title:'Контрольная по матанализу', subject:'Математический анализ'},
];

/** @param {string} group @returns {{group:string,date:string,kind:'test'|'colloquium'|'extra'|'quiz',title:string,subject:string}[]} */
export const eventsOf = group => EVENTS.filter(e => e.group === group).sort((a, b) => a.date.localeCompare(b.date));
/** @param {string} group @param {string} date */
export const eventsOn = (group, date) => EVENTS.filter(e => e.group === group && e.date === date);
