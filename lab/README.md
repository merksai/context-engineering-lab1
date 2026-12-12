# Лабораторная работа: context engineering

Эксперимент: экспорт учетной записи и перенос соглашений на смену email. Вариант Б, открытый проект [typescript-clean-architecture](https://github.com/pvarentsov/typescript-clean-architecture). Итоговый [REPORT.md](../REPORT.md).

Модель - GPT-5.6 Luna, effort low, Codex CLI 0.171.0-alpha.13.2. Исходный SHA всех четырех запусков: `5c29c39e402c67105ca66ec4dd2a4cf84b285e39`. Каждый запуск использует новую сессию и чистую копию, одинаковые настройки и промпт T1; поиск и сеть команд отключены. Baseline видит исходный проект, но не AGENTS.md, skill, checker и решения других запусков.

## Результаты эксперимента

| Запуск | Новые нарушения R01-R07 | Независимая приемка |
| --- | ---: | --- |
| [Baseline 1](results/export-baseline-1/README.md) | 1 | 12/12 |
| [Baseline 2](results/export-baseline-2/README.md) | 1 | 12/12 |
| [С контекстом](results/export-configured-1/README.md) | 0 | 12/12 |
| [Перенос на email](results/export-generalization-1/README.md) | 0 | 12/13 |

R02: оба baseline собирают экспорт в контроллере. С контекстом эта работа находится в сервисе через core-порты. [Разбор кода](analysis.md). Ошибка сравнения email без учета регистра отдельно исправлена в [принятой версии](results/accepted/README.md); исходный результат T2 не подменяется исправлением.

## Состав работы

- [AGENTS.md](../AGENTS.md) и один [skill](../.agents/skills/implement-api-use-case/SKILL.md) содержат семь соглашений и порядок работы над REST-сценарием.
- [Промпт экспорта](prompts/export-account.txt) одинаков для обоих baseline и configured; [промпт email](prompts/change-email.txt) проверяет перенос.
- [Описание checker](checker.md), [его код](check.js) и [34 проверки](checker-validation.json).
- [Manifest четырех запусков](manifest.json): SHA кода, версия измерителя и хеши неизмененных логов, промптов и patches.
- В каждом результате run.json описывает кодирующую сессию; evaluation.json разделяет функциональную и архитектурную оценки. Полные исходные записи доступны по sourceRecord в истории Git.
- [Независимая приемка](acceptance/) и [описание окружения](environment-setup.txt).

## Воспроизведение

Установите зависимости исходного проекта на Node 18.20.8. Для проверки ветки используйте чистую копию ее SHA из manifest и текущий checker:

```sh
node lab/check.js --repo /path/to/snapshot --base 5c29c39e402c67105ca66ec4dd2a4cf84b285e39 --json
node lab/check.test.js . 5c29c39e402c67105ca66ec4dd2a4cf84b285e39
```

Скрипт уточнен после разбора кода, затем одна зафиксированная версия применена ко всем четырем результатам. Названия задач и поля экспорта в критерии R02 не используются. Коды возврата: 0 - нет новых находок, 1 - найдены нарушения, 2 - ошибка разбора или запуска.

Функциональные проверки и приемка запускались отдельно на PostgreSQL и Minio. Каждая оценка использует собственную БД; независимый spec копируется из acceptance в test/e2e/tests/user или post и запускается точечно. Архитектурный ноль сам по себе не доказывает функциональную корректность.
