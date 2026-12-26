import assert from 'node:assert/strict';
import {test} from 'node:test';
import {wantedPeople} from '../scripts/wanted-people.mjs';

test('staff sync skips missing winter lecturers and incomplete names from every source', () => {
  const source = {schedule:{groups:{'114':{lessons:[
    {detail:'Фомичёв В.В.'}, {detail:'Иванов-Петров А.Б.'}, {detail:''},
  ]}}}, faculty:{session:{lists:{pmi:[
    {lecturer:''}, {}, {lecturer:'   '}, {lecturer:'Иванов'}, {lecturer:'неизвестно.'},
    {lecturer:'доцент Фомичев Владимир Васильевич'},
  ]}, credits:{pmi:[{teachers:['', 'Петров', 'Петров И.П.', 'Фомичёв В.В.']}, {}]}}}};
  assert.deepEqual([...wantedPeople(source)].sort(), ['Иванов-Петров А.Б.', 'Петров И.П.', 'Фомичев В.В.']);
  assert.deepEqual([...wantedPeople({schedule:{groups:{}}})], []);
});

test('adding upper-year timetables and joint session lists preserves the profile request scope',()=>{
  const source={
    schedule:{groups:{114:{lessons:[{detail:'Смирнов А.А.'}]}}},
    second:{schedule:{groups:{214:{lessons:[{detail:'Петров Б.Б.'}]}}}},
    faculty:{session:{
      lists:{114:[{lecturer:'Иванов В.В.'}],314:[{lecturer:'Соколов Г.Г.'}]},
      credits:{501:[{teachers:['Попов Д.Д.']}]},
    }},
  };
  assert.deepEqual([...wantedPeople(source)].sort(),['Иванов В.В.','Петров Б.Б.','Смирнов А.А.']);
});
