/* Товары, скрытые с сайта (каталог, конфигуратор, страницы товаров, ИИ-консультант).
   Каждая строка — слова, которые все должны быть в названии товара (регистр не важен).
   В программе «Склад и касса» эти товары не меняются. */
window.BC_HIDE = [
  'warranty protection hologram void labels',   // 2026-12-24: гарантийные наклейки из прайса поставщика
  'gigabyte gs32q',   // 2026-12-14: монитор, 1 шт с браком
];
// слово ищется целиком: «gs32q» не скроет «gs32qc»
window.BC_HIDDEN = function (n) { var l = ' ' + String(n || '').toLowerCase().replace(/[^a-zа-яё0-9]+/g, ' ') + ' '; return window.BC_HIDE.some(function (q) { return q.toLowerCase().split(/\s+/).every(function (w) { return l.indexOf(' ' + w + ' ') >= 0; }); }); };
