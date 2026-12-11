import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Post } from '@core/domain/post/entity/Post';
import { PostUseCaseDto } from '@core/domain/post/usecase/dto/PostUseCaseDto';
import { User } from '@core/domain/user/entity/User';
import { RestorePostAdapter } from '@infrastructure/adapter/usecase/post/RestorePostAdapter';
import { HttpStatus } from '@nestjs/common';
import { TestServer } from '@test/.common/TestServer';
import { AuthFixture } from '@test/e2e/fixture/AuthFixture';
import { PostFixture } from '@test/e2e/fixture/PostFixture';
import { UserFixture } from '@test/e2e/fixture/UserFixture';
import { ResponseExpect } from '@test/e2e/expect/ResponseExpect';
import * as supertest from 'supertest';
import { v4 } from 'uuid';

describe('Post.Restore', () => {
  let testServer: TestServer;
  let userFixture: UserFixture;
  let postFixture: PostFixture;

  beforeAll(async () => {
    testServer = await TestServer.new();
    userFixture = UserFixture.new(testServer.testingModule);
    postFixture = PostFixture.new(testServer.testingModule);
    await testServer.serverApplication.init();
  });

  afterAll(async () => testServer?.serverApplication.close());

  test('When author restores removed post, expect it is available with its data and repeated restore is idempotent', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const auth: {accessToken: string} = await AuthFixture.loginUser({id: owner.getId()});
    const post: Post = await postFixture.insertPost({owner, status: PostStatus.PUBLISHED, withImage: false});

    await supertest(testServer.serverApplication.getHttpServer()).delete(`/posts/${post.getId()}`).set('x-api-token', auth.accessToken).expect(HttpStatus.OK);
    const restoreResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post(`/posts/${post.getId()}/restore`).set('x-api-token', auth.accessToken).expect(HttpStatus.OK);
    const repeatedResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post(`/posts/${post.getId()}/restore`).set('x-api-token', auth.accessToken).expect(HttpStatus.OK);
    const getResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .get(`/posts/${post.getId()}`).set('x-api-token', auth.accessToken).expect(HttpStatus.OK);
    const listResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .get('/posts').set('x-api-token', auth.accessToken).expect(HttpStatus.OK);

    ResponseExpect.codeAndMessage(restoreResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
    ResponseExpect.codeAndMessage(repeatedResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
    expect(getResponse.body.data).toEqual(expect.objectContaining({id: post.getId(), content: post.getContent(), status: PostStatus.PUBLISHED}));
    expect(listResponse.body.data.filter((item: PostUseCaseDto) => item.id === post.getId())).toHaveLength(1);
  });

  test('When author restores another author\'s post, expect ACCESS_DENIED_ERROR', async () => {
    const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const auth: {accessToken: string} = await AuthFixture.loginUser({id: executor.getId()});
    const post: Post = await postFixture.insertPost({owner});

    const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post(`/posts/${post.getId()}/restore`).set('x-api-token', auth.accessToken).expect(HttpStatus.OK);

    ResponseExpect.codeAndMessage(response.body, {code: Code.ACCESS_DENIED_ERROR.code, message: Code.ACCESS_DENIED_ERROR.message});
  });

  test('When restore post id is invalid, expect USE_CASE_PORT_VALIDATION_ERROR', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const auth: {accessToken: string} = await AuthFixture.loginUser({id: owner.getId()});
    const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post('/posts/not-uuid/restore').set('x-api-token', auth.accessToken).expect(HttpStatus.OK);

    expect(response.body.data.context).toBe(RestorePostAdapter.name);
    ResponseExpect.codeAndMessage(response.body, {code: Code.USE_CASE_PORT_VALIDATION_ERROR.code, message: Code.USE_CASE_PORT_VALIDATION_ERROR.message});
  });

  test('When author restores a missing post, expect ENTITY_NOT_FOUND_ERROR', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const auth: {accessToken: string} = await AuthFixture.loginUser({id: owner.getId()});
    const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post(`/posts/${v4()}/restore`).set('x-api-token', auth.accessToken).expect(HttpStatus.OK);

    ResponseExpect.codeAndMessage(response.body, {code: Code.ENTITY_NOT_FOUND_ERROR.code, message: 'Post not found.'});
  });
});
