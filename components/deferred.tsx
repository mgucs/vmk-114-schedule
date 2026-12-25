import {Action} from '@/components/glass-controls';
import {Component, Suspense, type ReactNode} from 'react';
import {Dialog, DialogContent, DialogDescription, DialogTitle} from './ui/dialog';

// A failed dynamic import must leave the timetable and navigation usable.
type Props = {children:ReactNode; fallback?:ReactNode; onClose?:()=>void};
export class Deferred extends Component<Props> {
  state = {failed:false};
  static getDerivedStateFromError() { return {failed:true}; }
  render() {
    const {children,fallback,onClose} = this.props;
    if (!this.state.failed) return <Suspense fallback={fallback ?? <p role="status">Загружаем…</p>}>{children}</Suspense>;
    const hint = 'Проверь подключение к интернету и обнови страницу.';
    if (!onClose) return <p role="alert">Раздел не загрузился. {hint}</p>;
    return <Dialog open onOpenChange={open=>{if(!open)onClose();}}><DialogContent className="changes-dialog">
      <DialogTitle>Раздел не загрузился</DialogTitle><DialogDescription>{hint}</DialogDescription>
      <Action className="text-button" onClick={onClose}>Закрыть</Action>
    </DialogContent></Dialog>;
  }
}
