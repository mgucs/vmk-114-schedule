import {useLiquid} from './liquid';
import {ChartSpline, ChevronDown, Sigma} from 'lucide-react';
import {examQuestionLists} from '../lib/exam-questions';

export const questionsFor = (group:string,year:number,season:string) => examQuestionLists.filter(list=>list.group===group && list.year===year && list.season===season);

export function ExamQuestions({lists}:{lists:typeof examQuestionLists}) {
  const kit=useLiquid();
  if (!lists.length) return null;

  return <section className="exam-questions" aria-labelledby="exam-questions-title">
    <h2 id="exam-questions-title" tabIndex={-1}>Билеты и вопросы</h2>
    {lists.map(({subject,semester,sections})=><section className="exam-question-subject" key={subject}>
      <header><span className="question-symbol" aria-hidden="true">{subject.includes("анализ") ? <ChartSpline size={21}/> : <Sigma size={21}/>}</span><div><h3>{subject}</h3>
      <p>{semester}-й семестр · {sections.reduce((total,section)=>total+section.questions.length,0)} вопросов</p></div></header>
      {kit?<kit.GlassAccordion variant="tiles"><kit.GlassAccordionList aria-label={subject}>
        {sections.map(({title,questions,start})=><kit.GlassAccordionItem key={title} value={title}>
          <kit.GlassAccordionTrigger>{title}</kit.GlassAccordionTrigger>
          <kit.GlassAccordionContent><ol start={start}>{questions.map(question=><li key={question}>{question}</li>)}</ol></kit.GlassAccordionContent>
        </kit.GlassAccordionItem>)}
      </kit.GlassAccordionList></kit.GlassAccordion>:sections.map(({title,questions,start})=><details key={title}>
        <summary><span>{title}</span><small>{start ? `${start}–${start+questions.length-1}` : questions.length}</small><ChevronDown size={17} aria-hidden="true"/></summary>
        <ol start={start}>{questions.map(question=><li key={question}>{question}</li>)}</ol>
      </details>)}
    </section>)}
  </section>;
}
