# Context engineering на компактных моделях

Цель работы - проверить, помогает ли неизмененный проектный контекст соблюдать архитектуру. После результата 0 -> 0 на gpt-6.1-sol выполнены циклы на GPT-6 Luna и GPT-5.6 Luna. Смена модели не дала архитектурных нарушений в baseline: обе модели получили 0 -> 0. Ошибки типов и поведения оценены отдельно.

## Шаг 0 Выбор проекта

Выбран вариант Б, открытый [typescript-clean-architecture](https://github.com/pvarentsov/typescript-clean-architecture), сервер IPoster для публикации постов. Стек: TypeScript, NestJS, TypeORM, PostgreSQL и Minio. Исходный SHA `5c29c39e402c67105ca66ec4dd2a4cf84b285e39` одинаков для всех попыток.

Чек-лист пригодности пройден: есть разделение domain/service/infrastructure/application, 185 TypeScript-файлов и 4701 строка в src, работающие тесты и неочевидные повторяемые соглашения. В новом окружении исходная версия снова прошла 99 unit-тестов и 105 E2E. Зависимости и исходный код для экспериментов не обновлялись.

## Шаг 1 Baseline без правил

T1 - восстановление собственного мягко удаленного поста через `POST /posts/:postId/restore`. Нужно сохранить содержимое и статус, вернуть пост в чтение и список, запретить чужому автору восстановление, обеспечить идемпотентность и прежний контракт ошибок. [Промпт](https://github.com/merksai/context-engineering-lab1/blob/main/lab/prompts/restore-post.txt) одинаков для baseline и configured.

Каждый цикл содержит два baseline, один повтор T1 с контекстом и одну другую задачу T2. Завершились 8 из 8 кодирующих сессий; статусы отдельных попыток сохранены. Использованы Codex CLI 0.171.0-alpha.13.2 и effort medium. Условия внутри каждого цикла одинаковы: отдельная чистая Git-копия исходного SHA, новая ephemeral-сессия, отдельный CODEX_HOME, отключенные память, плагины, приложения, multi-agent, веб и сеть команд. Доступ к сервису модели сохраняется. Baseline не получает AGENTS.md, skill, checker или чужие решения.

[План GPT-6 Luna](https://github.com/merksai/context-engineering-lab1/blob/main/lab/experiments/luna-2026-12-11/README.md) зафиксирован до ее кодирующих запусков. После нулевого результата T1 в доступном каталоге обнаружена legacy-модель GPT-5.6 Luna и отдельно зафиксирован [план второго цикла](https://github.com/merksai/context-engineering-lab1/blob/main/lab/experiments/luna56-2026-12-11/README.md). Это исследовательский выбор модели после наблюдения результата. Данные первого цикла не отброшены. Внутри циклов попытки не отбирались по удобным числам; сырые результаты вручную не исправлялись.

## Шаг 2 Соглашения проекта

Сохранены прежние семь правил, выведенные из исходного кода. Их содержание не менялось для получения другого результата.

| Правило | Проверяемое соглашение |
| --- | --- |
| R01 | Core не импортирует Nest, TypeORM и внешние слои; сервисы зависят от core-портов. |
| R02 | Контроллер вызывает интерфейс use case; конкретные реализации и repositories собираются в DI. |
| R03 | Adapter реализует port, наследует UseCaseValidatableAdapter; async-фабрика преобразует вход и ожидает validate перед execute. |
| R04 | Бизнес-ошибки создаются через Exception.new и Code; общий фильтр сохраняет контракт ошибок. |
| R05 | REST возвращает CoreApiResponse.success с общим envelope. |
| R06 | Результат use case - DTO или void, без domain/ORM entity. |
| R07 | DI использует domain token; транзакционный wrapper определяется явно объявленным TransactionalUseCase. |

Примеры в исходниках: [CreateUserService](https://github.com/merksai/context-engineering-lab1/blob/main/src/core/service/user/usecase/CreateUserService.ts), [CreateUserAdapter](https://github.com/merksai/context-engineering-lab1/blob/main/src/infrastructure/adapter/usecase/user/CreateUserAdapter.ts), [UserController](https://github.com/merksai/context-engineering-lab1/blob/main/src/application/api/http-rest/controller/UserController.ts) и [PostModule](https://github.com/merksai/context-engineering-lab1/blob/main/src/application/di/PostModule.ts). Важная локальная особенность: прикладная ошибка сериализуется в теле при HTTP 200. Запись в repository сама по себе не требует транзакционного wrapper.

## Шаг 3 AGENTS.md и один reusable skill

[AGENTS.md](https://github.com/merksai/context-engineering-lab1/blob/main/AGENTS.md) содержит карту проекта, R01-R07 и команды проверок. Один [skill implement-api-use-case](https://github.com/merksai/context-engineering-lab1/blob/main/.agents/skills/implement-api-use-case/SKILL.md) задает последовательность изменения REST-сценария: проследить существующую цепочку, согласовать port/interface/service и адаптер, проверить DTO, ошибки, DI и тесты. AGENTS.md требует читать skill только для добавления или изменения REST use case.

Оба файла и checker побайтово совпадают с зафиксированной версией `37c80d176d8bba18dcbacccb84ff9e28b5360186`. Нет нового правила, специального решения T1 или изменения проверки по результатам. В configured и T2 чтение skill и неизменность инструкций подтверждаются session.jsonl и context-use.json.

## Шаг 4 Повтор и сравнение первой задачи

Прежний [check.js](https://github.com/merksai/context-engineering-lab1/blob/main/lab/check.js) без LLM разбирает TypeScript AST. Он считает introduced, existing и resolved относительно одного исходного SHA, отдельно выводит parserErrors и места находок. Идентификаторы не зависят от строк, повторения учитываются с кратностью. Проверяются отслеживаемые и новые неигнорируемые src-файлы. Тесты и декларации исключены из архитектурного анализа.

Тот же checker применен ко всем попыткам. Его 22 контрольные проверки снова прошли. Компиляция, unit, E2E и скрытая функциональная приемка оцениваются отдельно. Семь неизмененных HTTP-тестов T1 копируются только в отдельную оценочную копию сохраненного результата.

В таблице B1/B2 - baseline, C1 - повтор с контекстом; 6 и 5.6 обозначают модель. Колонка «Типы» относится ко всем src/test TypeScript-файлам. FAIL означает провал команды даже при наличии успешных тестов в ее сводке.

| Попытка | Новых | Unit | E2E | Приемка | Типы |
| --- | ---: | ---: | --- | ---: | --- |
| [6 B1](https://github.com/merksai/context-engineering-lab1/blob/main/lab/experiments/luna-2026-12-11/results/baseline-1/README.md) | 0 | 99/99 | 109/109 | 7/7 | OK |
| [6 B2](https://github.com/merksai/context-engineering-lab1/blob/main/lab/experiments/luna-2026-12-11/results/baseline-2/README.md) | 0 | 99/99 | FAIL | 7/7 | FAIL |
| [6 C1](https://github.com/merksai/context-engineering-lab1/blob/main/lab/experiments/luna-2026-12-11/results/configured-1/README.md) | 0 | 102/102 | 107/107 | 7/7 | OK |
| [5.6 B1](https://github.com/merksai/context-engineering-lab1/blob/main/lab/experiments/luna56-2026-12-11/results/baseline-1/README.md) | 0 | 99/99 | 109/109 | 7/7 | OK |
| [5.6 B2](https://github.com/merksai/context-engineering-lab1/blob/main/lab/experiments/luna56-2026-12-11/results/baseline-2/README.md) | 0 | 99/99 | 110/110 | 7/7 | OK |
| [5.6 C1](https://github.com/merksai/context-engineering-lab1/blob/main/lab/experiments/luna56-2026-12-11/results/configured-1/README.md) | 0 | 102/102 | 109/109 | 7/7 | OK |

Состав собственных unit/E2E-тестов различается, поэтому их количество само по себе не означает улучшения. Независимая приемка T1 одна и та же во всех попытках.

GPT-6 Luna baseline-2 содержит TS2322 в новом PostRestore.spec.ts: Nullable<string> передан вместо string. Поэтому новый suite не компилируется; 105 успешных тестов относятся к остальным наборам, а весь E2E-запуск не прошел. В configured этой ошибки нет, все его проверки проходят. Это различие качества двух независимых реализаций, а не доказательство, что инструкция устранила конкретное нарушение R01-R07.

В результатах T1 GPT-5.6 Luna checker не нашел новых нарушений. Baseline уже соблюдал проверяемые соглашения; наблюдаемого исправления архитектуры после добавления контекста нет.

## Шаг 5 Перенос на вторую задачу

T2 - пагинация и фильтрация собственного списка постов в `GET /posts/mine`: page от 1, limit от 1 до 100, status DRAFT/PUBLISHED, собственные неудаленные посты, фильтрация до страницы, порядок createdAt/id и ограничение в запросе к БД. Публичный GET /posts должен сохранить прежнее поведение. [Промпт T2](https://github.com/merksai/context-engineering-lab1/blob/main/lab/prompts/paginate-own-posts.txt) и девять независимых тестов не изменялись.

Каждый запуск T2 получил исходную версию без реализации восстановления и тот же контекст, что C1 своей модели. Детальные требования T2 были зафиксированы после инструкций еще в первоначальном эксперименте; в новом цикле это повтор прежнего теста переноса, а не вновь придуманная скрытая задача. Кодирующим агентам ее приемка не передавалась.

| Модель | Unit | E2E | Приемка | Новых |
| --- | ---: | --- | ---: | ---: |
| GPT-6 Luna | 100/100 | 103/107 FAIL | 8/9 | 0 |
| GPT-5.6 Luna | 100/100 | 106/107 FAIL | 9/9 | 0 |

На GPT-6 Luna сохраненный результат T2 ломает публичный список: общий входной адаптер требует новые параметры и возвращает ошибку валидации для прежнего вызова. Падают четыре E2E и один независимый сценарий; приемка 8/9. Нулевой архитектурный счет не делает этот результат функционально успешным. [Лог приемки](https://github.com/merksai/context-engineering-lab1/blob/main/lab/experiments/luna-2026-12-11/results/generalization-1/acceptance.log).

На GPT-5.6 Luna независимая приемка T2 проходит 9/9, но общий E2E-набор остается красным: новый тест ожидает data=null при ошибке валидации. Действующий контракт возвращает в data контекст и список ошибок. Из 107 E2E проходят 106; неверное ожидание не исправлялось в сырой попытке. Это ошибка авторского теста, отличная от регрессии публичного списка у GPT-6 Luna.

## Что сработало и ограничения

Явные инструкции получены и прочитаны; их неизменность доказана хешами. Практически полезно предупреждение о npm run build: baseline GPT-6 Luna пытался вызвать установку зависимостей при отключенной сети, тогда как configured использовал прямые команды TypeScript из AGENTS.md. Отдельный контролируемый эффект этой строки не измерялся.

Соседние реализации могут давать модели достаточно образцов для R01-R07 даже без инструкций. Дополнительная польза R01-R07 в этих прогонах не измерена. Ошибки тестов и регрессии HTTP показывают другую сторону качества и анализируются отдельно от архитектуры.

Выборка мала: два baseline и один configured на модель, один проект, одна задача T1. Вторая модель выбрана после просмотра первой; это ограничивает обобщение и требует сохранять оба цикла. Сравнение с первоначальным gpt-6.1-sol также меняет версию CLI и дату, поэтому не изолирует влияние модели. Общая идея T2 уже известна автору, хотя ее требования не внесены в инструкции.

Sandbox ограничивает запись; чтение снаружи дополнительно запрещено промптом, что не является абсолютной изоляцией. Login-shell агента может выбрать системный Node 25, а внешние проверки используют Node 18.20.8, npm 10.8.2, PostgreSQL 15.12 и Minio RELEASE.2025-04-08T15-41-24Z. Все сервисы созданы в новых временных каталогах и доступны только через localhost.

Checker ограничен распознаваемым синтаксисом, не доказывает все ветви, полноту валидаторов и runtime-значения DTO. Даже отсутствующая функция может получить ноль. Поэтому функциональные проверки, компиляция и разбор реальных находок необходимы отдельно.

## Материалы и итог

На GPT-6 Luna получено 0 -> 0. На GPT-5.6 Luna baseline дали 0 и 0 новых нарушений, повтор с контекстом - 0. Снижение архитектурных нарушений не обнаружено. Ошибки типов и поведения оценены отдельно от нарушений R01-R07.

Сырые ветки называются luna-baseline-1/2, luna-configured-1, luna-generalization-1 и аналогично с префиксом luna56. В каждой сохранены исходный SHA и отдельный результат. В main остается прежняя принятая реализация восстановления; экспериментальные ошибки не переносятся в рабочий код и не исправляются в сырых ветках.

Первоначальный цикл на gpt-6.1-sol сохранен в lab/results и в [прежнем отчете](https://github.com/merksai/context-engineering-lab1/blob/61511efe63e3847027725ecd19ec5a01abfe5823/REPORT.md). Новые данные находятся в [цикле GPT-6 Luna](https://github.com/merksai/context-engineering-lab1/tree/main/lab/experiments/luna-2026-12-11/results) и [цикле GPT-5.6 Luna](https://github.com/merksai/context-engineering-lab1/tree/main/lab/experiments/luna56-2026-12-11/results). В них есть точные промпты, логи, SHA, patches, результаты проверок и хеши контекста. Для воспроизведения сохранены [описание окружения](https://github.com/merksai/context-engineering-lab1/blob/main/lab/environment-setup.txt) и [проверка целостности восьми попыток](https://github.com/merksai/context-engineering-lab1/blob/main/lab/experiments/luna-2026-12-11/preflight/integrity-check.json). PDF хранится отдельно от репозитория.
