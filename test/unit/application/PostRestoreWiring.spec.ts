import 'reflect-metadata';
import { HttpJwtAuthGuard } from '@application/api/http-rest/auth/guard/HttpJwtAuthGuard';
import { HttpRoleAuthGuard } from '@application/api/http-rest/auth/guard/HttpRoleAuthGuard';
import { HttpUserPayload } from '@application/api/http-rest/auth/type/HttpAuthTypes';
import { PostController } from '@application/api/http-rest/controller/PostController';
import { PostModule } from '@application/di/PostModule';
import { CoreApiResponse } from '@core/common/api/CoreApiResponse';
import { Code } from '@core/common/code/Code';
import { CoreDITokens } from '@core/common/di/CoreDITokens';
import { UserRole } from '@core/common/enums/UserEnums';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { RestorePostUseCase } from '@core/domain/post/usecase/RestorePostUseCase';
import { RestorePostAdapter } from '@infrastructure/adapter/usecase/post/RestorePostAdapter';
import { TransactionalUseCaseWrapper } from '@infrastructure/transaction/TransactionalUseCaseWrapper';
import { HttpStatus, Provider, RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, HTTP_CODE_METADATA, METHOD_METADATA, MODULE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Test, TestingModule } from '@nestjs/testing';
import { v4 } from 'uuid';

describe('Post restore endpoint wiring', () => {
  let module: TestingModule;
  let controller: PostController;
  let restorePostUseCase: RestorePostUseCase;

  beforeAll(async () => {
    const providers: Provider[] = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, PostModule);
    module = await Test.createTestingModule({
      controllers: [PostController],
      providers: [...providers, {provide: CoreDITokens.QueryBus, useValue: {}}],
    })
      .overrideProvider(PostDITokens.PostRepository)
      .useValue({})
      .compile();

    controller = module.get(PostController);
    restorePostUseCase = module.get(PostDITokens.RestorePostUseCase);
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await module?.close();
  });

  test('registers POST /posts/:postId/restore with JWT and author guards', () => {
    const handler: PostController['restorePost'] = PostController.prototype.restorePost;

    expect(Reflect.getMetadata(PATH_METADATA, PostController)).toBe('posts');
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(':postId/restore');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.POST);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(HttpStatus.OK);
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([HttpJwtAuthGuard, HttpRoleAuthGuard]);
    expect(Reflect.getMetadata('roles', handler)).toEqual([UserRole.AUTHOR]);
    expect(restorePostUseCase).toBeInstanceOf(TransactionalUseCaseWrapper);
  });

  test('resolves the controller dependency and passes the authenticated author to the use case', async () => {
    jest.spyOn(restorePostUseCase, 'execute').mockResolvedValue(undefined);
    const user: HttpUserPayload = {id: v4(), email: 'author@example.com', role: UserRole.AUTHOR};
    const postId: string = v4();

    const response: CoreApiResponse<void> = await controller.restorePost(user, postId);

    expect(restorePostUseCase.execute).toHaveBeenCalledTimes(1);
    expect(restorePostUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({executorId: user.id, postId}));
    expect(response).toEqual(expect.objectContaining({...Code.SUCCESS, data: null}));
  });

  test('rejects a malformed post id before executing the use case', async () => {
    jest.spyOn(restorePostUseCase, 'execute').mockResolvedValue(undefined);
    const user: HttpUserPayload = {id: v4(), email: 'author@example.com', role: UserRole.AUTHOR};

    await expect(controller.restorePost(user, 'not-uuid')).rejects.toMatchObject({
      code: Code.USE_CASE_PORT_VALIDATION_ERROR.code,
      data: {context: RestorePostAdapter.name},
    });
    expect(restorePostUseCase.execute).not.toHaveBeenCalled();
  });
});
