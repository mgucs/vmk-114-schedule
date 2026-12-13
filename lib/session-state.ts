import type {Session} from '@/components/session';

export function isCurrent(session:Session|null|undefined, academicYear:number) { return !!session && session.year===academicYear; }
