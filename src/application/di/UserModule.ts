import { UserController } from '@application/api/http-rest/controller/UserController';
import { MediaModule } from '@application/di/MediaModule';
import { PostModule } from '@application/di/PostModule';
import { MediaDITokens } from '@core/domain/media/di/MediaDITokens';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { UserDITokens } from '@core/domain/user/di/UserDITokens';
import { HandleGetUserPreviewQueryService } from '@core/service/user/handler/HandleGetUserPreviewQueryService';
import { CreateUserService } from '@core/service/user/usecase/CreateUserService';
import { GetUserService } from '@core/service/user/usecase/GetUserService';
import { ExportUserDataService } from '@core/service/user/usecase/ExportUserDataService';
import { ChangeUserEmailService } from '@core/service/user/usecase/ChangeUserEmailService';
import { TypeOrmUserRepositoryAdapter } from '@infrastructure/adapter/persistence/typeorm/repository/user/TypeOrmUserRepositoryAdapter';
import { NestWrapperGetUserPreviewQueryHandler } from '@infrastructure/handler/user/NestWrapperGetUserPreviewQueryHandler';
import { Module, Provider } from '@nestjs/common';
import { Connection } from 'typeorm';

const persistenceProviders: Provider[] = [
  {
    provide   : UserDITokens.UserRepository,
    useFactory: connection => connection.getCustomRepository(TypeOrmUserRepositoryAdapter),
    inject    : [Connection]
  }
];

const useCaseProviders: Provider[] = [
  {
    provide   : UserDITokens.ChangeUserEmailUseCase,
    useFactory: (userRepository) => new ChangeUserEmailService(userRepository),
    inject    : [UserDITokens.UserRepository]
  },
  {
    provide   : UserDITokens.CreateUserUseCase,
    useFactory: (userRepository) => new CreateUserService(userRepository),
    inject    : [UserDITokens.UserRepository]
  },
  {
    provide   : UserDITokens.GetUserUseCase,
    useFactory: (userRepository) => new GetUserService(userRepository),
    inject    : [UserDITokens.UserRepository]
  },
  { provide: UserDITokens.ExportUserDataUseCase, useFactory: (users, posts, media) => new ExportUserDataService(users, posts, media), inject: [UserDITokens.UserRepository, PostDITokens.PostRepository, MediaDITokens.MediaRepository] },
];

const handlerProviders: Provider[] = [
  NestWrapperGetUserPreviewQueryHandler,
  {
    provide   : UserDITokens.GetUserPreviewQueryHandler,
    useFactory: (userRepository) => new HandleGetUserPreviewQueryService(userRepository),
    inject    : [UserDITokens.UserRepository]
  }
];

@Module({
  imports: [PostModule, MediaModule],
  controllers: [
    UserController
  ],
  providers: [
    ...persistenceProviders,
    ...useCaseProviders,
    ...handlerProviders,
  ],
  exports: [
    UserDITokens.UserRepository
  ]
})
export class UserModule {}
