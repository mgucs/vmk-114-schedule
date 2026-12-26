// name, label, scheme, swatch colours (background, lecture, now)
export const THEMES = [
  ['snow','Снег','light',['#f6f7f9','#3b6fe0','#e5484d']], ['fog','Туман','light',['#e9edf1','#5b7896','#d9735b']],
  ['msu-light','МГУ день','light',['#eaf1f8','#c07a45','#2f6fd1']], ['mint','Мята','light',['#edf5f1','#2e9a74','#e0604e']], ['lavender','Лаванда','light',['#f3f1f9','#7b66d6','#df5a86']],
  ['pearl','Жемчуг','light',['#f6f3ed','#9a7738','#16151a']], ['paper','Бумага','light',['#f3efe6','#f5c518','#ff5a36']],
  ['spring','Весна','light',['#f1f5ec','#6dbb5a','#ea4f8a']], ['summer','Лето','light',['#fff6e3','#ffae1f','#ff4e2e']],
  ['msu','МГУ ночь','dark',['#0b1030','#d8b45c','#2a3aa8']], ['winter-evening','Зимний вечер','dark',['#0b172b','#88c0d0','#ebcb8b']],
  ['amber','Тёплая осень','dark',['#160f06','#ffb547','#ffd27a']], ['midnight','Полночь','dark',['#111120','#9f8cff','#ff7eb0']],
  ['ocean','Океан','dark',['#0b161b','#4cc2c4','#ff8a73']], ['forest','Лес','dark',['#0e1512','#74c98f','#ffae6b']],
  ['steel','Сталь','dark',['#17181b','#7aa7ff','#ff7a7a']], ['onyx','Оникс','dark',['#0d0d0f','#c9a96e','#ece7de']],
  ['night','Ночь','dark',['#15130f','#e8b923','#ff6a48']], ['graphite','Графит','dark',['#111214','#b8f34a','#ff4f8b']],
  ['winter','Зима','dark',['#0b1220','#6ea8ff','#ff6b9a']], ['autumn','Осень','dark',['#17100b','#ea7a36','#ff5e3a']],
] as const;
// Layout and type, independent of the colour theme.
export const STYLES = [
  ['glass','Стекло','Лёгкое стекло'],
  ['atelier','Журнал','Антиква и тонкие линейки'],
  ['minimal','Минимал','Время, предмет, аудитория'],
  ['timeline','Лента','Шкала времени и карточки'],
  ['cards','Карточки','Как в приложениях iOS'],
] as const;
