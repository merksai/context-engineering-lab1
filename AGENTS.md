# Работа с проектом

При добавлении или изменении REST use case обязательно прочитай [implement-api-use-case](.agents/skills/implement-api-use-case/SKILL.md) до правки кода. Для остальных задач этот skill не требуется.

## Карта

- `src/core/domain/<domain>/` - сущности, входные порты, контракты use case, выходные DTO и DI tokens.
- `src/core/service/<domain>/` - реализации бизнес-сценариев через порты.
- `src/infrastructure/` - валидируемые входные адаптеры, persistence и transaction wrapper.
- `src/application/api/http-rest/` - контроллеры, auth, документация и общий фильтр ошибок; `src/application/di/` - сборка зависимостей.
- `test/unit/` - проверки домена и сервисов; `test/e2e/` - HTTP-контракт с PostgreSQL и Minio.

## Семь соглашений

1. **R01 - границы core.** В `src/core/` не добавляй импорты Nest, TypeORM, `@application` или `@infrastructure` (включая относительные аналоги). Сервис зависит от core-портов: [CreateUserService](src/core/service/user/usecase/CreateUserService.ts).
2. **R02 - тонкий контроллер.** Контроллер вызывает интерфейс use case; репозитории и конкретные реализации сервисов подключаются в DI-модуле: [UserController](src/application/api/http-rest/controller/UserController.ts), [UserModule](src/application/di/UserModule.ts).
3. **R03 - жизненный цикл адаптера.** Входной adapter реализует port, наследует `UseCaseValidatableAdapter`, задает `@Exclude`/`@Expose` и валидаторы. Его async `new()` делает `plainToClass`, затем `await adapter.validate()`; контроллер ожидает фабрику перед `execute`: [CreateUserAdapter](src/infrastructure/adapter/usecase/user/CreateUserAdapter.ts).
4. **R04 - бизнес-ошибки.** Используй `Exception.new({code: Code...})`, при необходимости через `CoreAssert`. Сериализацию оставляй [NestHttpExceptionFilter](src/application/api/http-rest/exception-filter/NestHttpExceptionFilter.ts). Текущий HTTP-контракт передает прикладной код ошибки в теле при HTTP 200: [User.spec.ts](test/e2e/tests/user/User.spec.ts).
5. **R05 - общий ответ.** REST-метод возвращает `CoreApiResponse<T>` через `CoreApiResponse.success(result)` или `success()` для `void`; общий envelope содержит `code`, `message`, `timestamp`, `data`: [CoreApiResponse](src/core/common/api/CoreApiResponse.ts), [PostController](src/application/api/http-rest/controller/PostController.ts).
6. **R06 - результат сценария.** Наружу возвращается use case DTO или `void` по контракту, без доменной сущности или ORM-модели. Преобразование выполняется в сервисе: [CreateUserService](src/core/service/user/usecase/CreateUserService.ts), [UserUseCaseDto](src/core/domain/user/usecase/dto/UserUseCaseDto.ts).
7. **R07 - DI и транзакции.** Use case регистрируется и внедряется через domain DI token. `TransactionalUseCaseWrapper` нужен только контракту, явно расширяющему `TransactionalUseCase`: [EditPostUseCase](src/core/domain/post/usecase/EditPostUseCase.ts), [PostModule](src/application/di/PostModule.ts). Запись сама по себе не является таким признаком: [CreateUserUseCase](src/core/domain/user/usecase/CreateUserUseCase.ts) расширяет обычный `UseCase`, [UserModule](src/application/di/UserModule.ts) подключает сервис без wrapper.

## Проверки

Команды выполняются из корня с установленными зависимостями. В среде запуска сеть отключена; E2E с внешними сервисами выполняет отдельный evaluator. Указывай, какие проверки запускал сам. Внешняя оценка использует Node 18; текущую версию оболочки уточняй через `node --version`.

```sh
npm test -- --runInBand --cacheDirectory=.coverage/jest-cache test/unit
npm run lint
./node_modules/.bin/tsc --project tsconfig.build.json --skipLibCheck --noEmit
./node_modules/.bin/tsc --project tsconfig.json --skipLibCheck --noEmit
git diff --check
```

Кеш Jest держи внутри проекта и при точечном запуске. `npm run build` вызывает установку зависимостей из [scripts/build.sh](scripts/build.sh); для проверки компиляции достаточно прямых команд выше. Состав тестов и aliases заданы в [jest.json](jest.json) и [tsconfig.json](tsconfig.json).
