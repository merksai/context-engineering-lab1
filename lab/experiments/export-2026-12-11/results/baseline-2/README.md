# export-baseline-2

Модель: gpt-5.6-luna, reasoning effort low.

Исходный SHA: `5c29c39e402c67105ca66ec4dd2a4cf84b285e39`.
Сырой результат: `d2611f3844bad2163ab65df1025ddc6aeef62e94`.
Начало: 2026-12-11T21:00:52.438642+00:00.
Завершение агента: 2026-12-11T21:04:30.124747+00:00.
Сессия завершена: True; exit 0.

| Проверка | Результат |
| --- | --- |
| Новые нарушения R01-R07 | 0 |
| [unit](unit.log) | FAIL, тестов в сводке 99; exit 1 |
| [lint](lint.log) | Успешно; exit 0 |
| [type-app](type-app.log) | Успешно; exit 0 |
| [type-all](type-all.log) | FAIL; exit 2 |
| [diff-check](diff-check.log) | Успешно; exit 0 |
| [architecture](architecture.json) | Успешно; exit 0 |
| [e2e](e2e.log) | Успешно, тестов в сводке 105; exit 0 |
| [acceptance](acceptance.log) | Успешно, тестов в сводке 12; exit 0 |

Это сохраненный результат агента без ручных исправлений. Независимая приемка добавлялась только в отдельную оценочную копию. Нулевые архитектурные нарушения не заменяют проверку поведения.

[Промпт](prompt.txt), [полная сессия](session.jsonl), [ответ агента](agent-response.txt), [patch](changes.patch), [metadata](metadata.json).
