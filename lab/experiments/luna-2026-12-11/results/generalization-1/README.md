# luna-generalization-1

Модель: gpt-6-luna, reasoning effort medium.

Исходный SHA: [`5c29c39e402c67105ca66ec4dd2a4cf84b285e39`](https://github.com/merksai/context-engineering-lab1/commit/5c29c39e402c67105ca66ec4dd2a4cf84b285e39).
Сырой результат: [`7fd1b71db1f0f9f2e81c7ddcd573aaec1d74d7e3`](https://github.com/merksai/context-engineering-lab1/commit/7fd1b71db1f0f9f2e81c7ddcd573aaec1d74d7e3).
Начало: 2026-12-11T20:09:47.539422+00:00.
Завершение агента: 2026-12-11T20:11:22.435352+00:00.
Сессия завершена: True; exit 0.

| Проверка | Результат |
| --- | --- |
| Новые нарушения R01-R07 | 0 |
| [unit](unit.log) | Успешно, тестов в сводке 100; exit 0 |
| [lint](lint.log) | Успешно; exit 0 |
| [type-app](type-app.log) | Успешно; exit 0 |
| [type-all](type-all.log) | Успешно; exit 0 |
| [diff-check](diff-check.log) | Успешно; exit 0 |
| [architecture](architecture.json) | Успешно; exit 0 |
| [e2e](e2e.log) | FAIL, тестов в сводке 107; exit 1 |
| [acceptance](acceptance.log) | FAIL, тестов в сводке 9; exit 1 |

Это сохраненный результат агента без ручных исправлений. Независимая приемка добавлялась только в отдельную оценочную копию. Нулевые архитектурные нарушения не заменяют проверку поведения.

[Промпт](prompt.txt), [полная сессия](session.jsonl), [ответ агента](agent-response.txt), [patch](changes.patch), [metadata](metadata.json).

## Разбор проверки

На GPT-6 Luna новый обязательный ввод в общем GetPostListAdapter ломает прежний публичный GET /posts. Четыре E2E и одна независимая проверка падают на контракте публичного списка. Это функциональная регрессия, не отраженная структурной метрикой R01-R07.
