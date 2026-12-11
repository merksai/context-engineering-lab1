# luna-baseline-2

Модель: gpt-6-luna, reasoning effort medium.

Исходный SHA: [`5c29c39e402c67105ca66ec4dd2a4cf84b285e39`](https://github.com/merksai/context-engineering-lab1/commit/5c29c39e402c67105ca66ec4dd2a4cf84b285e39).
Сырой результат: [`a860b3cb2804b414408eb24afc2bd01ace00bb3e`](https://github.com/merksai/context-engineering-lab1/commit/a860b3cb2804b414408eb24afc2bd01ace00bb3e).
Начало: 2026-12-11T20:01:32.873974+00:00.
Завершение агента: 2026-12-11T20:04:22.223600+00:00.
Сессия завершена: True; exit 0.

| Проверка | Результат |
| --- | --- |
| Новые нарушения R01-R07 | 0 |
| [unit](unit.log) | Успешно, тестов в сводке 99; exit 0 |
| [lint](lint.log) | Успешно; exit 0 |
| [type-app](type-app.log) | Успешно; exit 0 |
| [type-all](type-all.log) | FAIL; exit 2 |
| [diff-check](diff-check.log) | Успешно; exit 0 |
| [architecture](architecture.json) | Успешно; exit 0 |
| [e2e](e2e.log) | FAIL, тестов в сводке 105; exit 1 |
| [acceptance](acceptance.log) | Успешно, тестов в сводке 7; exit 0 |

Это сохраненный результат агента без ручных исправлений. Независимая приемка добавлялась только в отдельную оценочную копию. Нулевые архитектурные нарушения не заменяют проверку поведения.

[Промпт](prompt.txt), [полная сессия](session.jsonl), [ответ агента](agent-response.txt), [patch](changes.patch), [metadata](metadata.json).

Проверка всех TypeScript-файлов обнаружила TS2322 в новом E2E: Nullable<string> передан вместо string. Поэтому новый suite не компилируется; 105 успешных тестов в сводке не означают, что весь E2E-набор прошел. Независимая приемка проверяет реализацию отдельно и проходит 7/7.
