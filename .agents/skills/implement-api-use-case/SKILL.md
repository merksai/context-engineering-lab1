---
name: implement-api-use-case
description: Добавление и изменение REST use case в этом TypeScript Clean Architecture проекте, от входного порта и бизнес-сервиса до HTTP-контракта и DI. Применять также при изменении существующего сценария; не требуется для правок только документации или форматирования.
---

# REST use case

Сохраняй соглашения R01-R07 из корневого `AGENTS.md`. Все пути ниже указаны от корня репозитория; читай только материалы, нужные текущему изменению.

## Выбрать существующий путь

Для изменяемого сценария проследи его текущую цепочку: controller -> adapter/port -> use case interface -> service -> domain/repository port, затем DI token и provider. При добавлении найди близкий сценарий того же домена. Используй его как образец размещения, а условия доступа, поля и результат выводи из запроса пользователя и действующих контрактов.

- Если нужна форма входа или HTTP-обвязка, читай соответствующий adapter и controller. Небольшой пример: `src/infrastructure/adapter/usecase/user/CreateUserAdapter.ts`, `src/application/api/http-rest/controller/UserController.ts`.
- Если меняется бизнес-логика, читай связанные entity, persistence port и service. Пример связи портов, ошибок и DTO: `src/core/service/user/usecase/CreateUserService.ts`. Для взаимодействия доменов через query port: `src/core/service/post/usecase/EditPostService.ts`.
- Если меняются provider или транзакционность, сначала читай конкретный use case interface. Сравнивать достаточно нужную ветвь: обычный `src/core/domain/user/usecase/CreateUserUseCase.ts` + `src/application/di/UserModule.ts`; транзакционный `src/core/domain/post/usecase/EditPostUseCase.ts` + `src/application/di/PostModule.ts`. Механику commit/rollback читай в `src/infrastructure/transaction/TransactionalUseCaseWrapper.ts`, только если затронуты эти hooks.

## Провести изменение через слои

1. Определи вход, результат, условия доступа, ошибки и наблюдаемые изменения состояния. Для существующего сценария сначала установи, какая часть поведения меняется и какие его вызовы/тесты зависят от контракта.
2. Согласуй port, interface и реализацию. Новые контракты размещай рядом с существующими в `src/core/domain/<domain>/`; реализацию - в `src/core/service/<domain>/usecase/`. При модификации обновляй действующую цепочку; новый сценарий добавляй, если это требуется задачей. Сохраняй бизнес-операции в домене и orchestration через порты в сервисе.
3. Согласуй входной adapter с port и вызывающей стороной (R03). Источник доверенного пользователя бери из существующего auth-контекста контроллера, если сценарий его использует. Обнови затронутые HTTP-модели в `controller/documentation/<domain>/` и возвращаемый тип согласно R04-R06.
4. Проверь DI token, список `inject`, порядок аргументов конструктора и регистрацию provider в модуле домена. Решение о wrapper принимай по объявленному interface (R07), а не по наличию записи в repository.
5. Добавь или измени тесты наблюдаемого поведения. Для service используй соседний unit-тест (например, `test/unit/core/service/user/usecase/CreateUserService.spec.ts`); для HTTP-контракта - соседний E2E (например, `test/e2e/tests/user/User.spec.ts`). По затронутому поведению проверь успешный результат/состояние, входную валидацию, ошибки и доступ; при изменении DTO проверь его публичные поля. E2E-файлы можно подготовить без сетевого запуска.

Запусти применимые команды из `AGENTS.md`, сохраняя локальный кеш Jest даже для одного файла. Просмотри diff по R01-R07 и сообщи выполненные проверки, их результат и оставшиеся ограничения. Не объявляй E2E успешными по одному лишь прохождению unit-тестов.
