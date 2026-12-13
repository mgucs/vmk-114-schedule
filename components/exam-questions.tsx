import {ChevronDown} from 'lucide-react';
import {examQuestionLists} from '../lib/exam-questions';

export function ExamQuestions({group, year, season}:{group:string;year:number;season:string}) {
  const lists = examQuestionLists.filter(list=>list.group===group && list.year===year && list.season===season);
  if (!lists.length) return null;

  return <section className="exam-questions" aria-labelledby="exam-questions-title">
    <h2 id="exam-questions-title">Билеты и вопросы</h2>
    {lists.map(({subject,semester,sections})=><section className="exam-question-subject" key={subject}>
      <h3>{subject}</h3>
      <p>{semester}-й семестр · {sections.reduce((total,section)=>total+section.questions.length,0)} вопросов</p>
      {sections.map(({title,questions,start})=><details key={title}>
        <summary><span>{title}</span><small>{start ? `${start}–${start+questions.length-1}` : questions.length}</small><ChevronDown size={17} aria-hidden="true"/></summary>
        <ol start={start}>{questions.map(question=><li key={question}>{question}</li>)}</ol>
      </details>)}
    </section>)}
  </section>;
}
