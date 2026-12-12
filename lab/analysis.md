# R02: сборка сценария в контроллере

Основание - R02 "тонкий контроллер" в AGENTS.md. Skill размещает сборку сценария через порты в сервисе. Автоматическая проверка считает разные внедренные контракты use case, прямо вызываемые одним REST-методом. Правило не зависит от названия задачи или полей ответа.

## До контекста

- [Baseline 1, строки 77-94](https://github.com/merksai/context-engineering-lab1/blob/28a911cc58526585db45afcdf0ed8d060190eb42/src/application/api/http-rest/controller/UserController.ts#L77-L94): exportAccount сам читает три домена, сортирует коллекции, строит экспорт и counts.
- [Baseline 2, строки 90-103](https://github.com/merksai/context-engineering-lab1/blob/d2611f3844bad2163ab65df1025ddc6aeef62e94/src/application/api/http-rest/controller/UserController.ts#L90-L103): та же сборка находится в exportMe.

В каждом случае одно нарушение R02/controller-orchestration. Функция работает: оба запуска проходят приемку 12/12.

## С контекстом

[Контроллер, строки 62-68](https://github.com/merksai/context-engineering-lab1/blob/a8bbcdd66b6475baf957dafe9050f97189b28895/src/application/api/http-rest/controller/UserController.ts#L62-L68) вызывает один экспортный контракт. [Сервис, строки 13-18](https://github.com/merksai/context-engineering-lab1/blob/a8bbcdd66b6475baf957dafe9050f97189b28895/src/core/service/user/usecase/ExportUserDataService.ts#L13-L18) собирает, сортирует данные и формирует DTO через core-порты. Заголовки и оформление публичной ссылки остаются в контроллере. Новых нарушений - 0, приемка 12/12.

Для всех трех кодовых SHA применен один checker. Критерий уточнен после разбора кода; исходные результаты не правились. Это ограниченный структурный признак, его контрпримеры входят в 34 проверки скрипта.
