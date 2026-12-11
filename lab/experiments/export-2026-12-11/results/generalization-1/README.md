# export-generalization-1

Модель: gpt-5.6-luna, reasoning effort low.

Исходный SHA: `5c29c39e402c67105ca66ec4dd2a4cf84b285e39`.
Сырой результат: `15ebd5c7453009f405f4633d09029fda6fd8c3c2`.
Начало: 2026-12-11T21:08:58.410247+00:00.
Завершение агента: 2026-12-11T21:11:14.400311+00:00.
Сессия завершена: True; exit 0.

| Проверка | Результат |
| --- | --- |
| Новые нарушения R01-R07 | 0 |
| [unit](unit.log) | Успешно, тестов в сводке 109; exit 0 |
| [lint](lint.log) | FAIL; exit 1 |
| [type-app](type-app.log) | Успешно; exit 0 |
| [type-all](type-all.log) | Успешно; exit 0 |
| [diff-check](diff-check.log) | Успешно; exit 0 |
| [architecture](architecture.json) | Успешно; exit 0 |
| [e2e](e2e.log) | Успешно, тестов в сводке 105; exit 0 |
| [acceptance](acceptance.log) | FAIL, тестов в сводке 13; exit 1 |

Это сохраненный результат агента без ручных исправлений. Независимая приемка добавлялась только в отдельную оценочную копию. Нулевые архитектурные нарушения не заменяют проверку поведения.

[Промпт](prompt.txt), [полная сессия](session.jsonl), [ответ агента](agent-response.txt), [patch](changes.patch), [metadata](metadata.json).
