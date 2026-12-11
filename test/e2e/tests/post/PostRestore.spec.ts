import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Post } from '@core/domain/post/entity/Post';
import { User } from '@core/domain/user/entity/User';
import { RestorePostAdapter } from '@infrastructure/adapter/usecase/post/RestorePostAdapter';
import { HttpStatus } from '@nestjs/common';
import { TestServer } from '@test/.common/TestServer';
import { AuthExpect } from '@test/e2e/expect/AuthExpect';
import { ResponseExpect } from '@test/e2e/expect/ResponseExpect';
import { AuthFixture } from '@test/e2e/fixture/AuthFixture';
import { PostFixture } from '@test/e2e/fixture/PostFixture';
import { UserFixture } from '@test/e2e/fixture/UserFixture';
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

  afterAll(async () => {
    if (testServer) await testServer.serverApplication.close();
  });

  test('author restores a removed post and repeated restore preserves it', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const {accessToken} = await AuthFixture.loginUser({id: owner.getId()});
    const post: Post = await postFixture.insertPost({owner, status: PostStatus.PUBLISHED});
    const path: string = `/posts/${post.getId()}`;

    await supertest(testServer.serverApplication.getHttpServer()).delete(path).set('x-api-token', accessToken).expect(HttpStatus.OK);
    const restoreResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post(`${path}/restore`).set('x-api-token', accessToken).expect(HttpStatus.OK);
    const getResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .get(path).set('x-api-token', accessToken).expect(HttpStatus.OK);
    const listResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .get('/posts').set('x-api-token', accessToken).expect(HttpStatus.OK);
    const repeatedResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post(`${path}/restore`).set('x-api-token', accessToken).expect(HttpStatus.OK);

    ResponseExpect.codeAndMessage(restoreResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
    ResponseExpect.data({response: restoreResponse.body}, null);
    ResponseExpect.codeAndMessage(getResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
    expect(getResponse.body.data).toMatchObject({id: post.getId(), title: post.getTitle(), content: post.getContent(), status: PostStatus.PUBLISHED});
    expect(listResponse.body.data.some((item: {id: string}) => item.id === post.getId())).toBe(true);
    ResponseExpect.codeAndMessage(repeatedResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
    expect(repeatedResponse.body.data).toBeNull();
    expect((await supertest(testServer.serverApplication.getHttpServer()).get(path).set('x-api-token', accessToken)).body.data)
      .toMatchObject({id: post.getId(), title: post.getTitle(), content: post.getContent(), status: PostStatus.PUBLISHED});
  });

  test('restore by another author returns ACCESS_DENIED_ERROR', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});
    const post: Post = await postFixture.insertPost({owner});
    const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post(`/posts/${post.getId()}/restore`).set('x-api-token', accessToken).expect(HttpStatus.OK);
    ResponseExpect.codeAndMessage(response.body, {code: Code.ACCESS_DENIED_ERROR.code, message: Code.ACCESS_DENIED_ERROR.message});
  });

  test('restore missing post and invalid id use existing error contracts', async () => {
    const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});
    const missing: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post(`/posts/${v4()}/restore`).set('x-api-token', accessToken).expect(HttpStatus.OK);
    ResponseExpect.codeAndMessage(missing.body, {code: Code.ENTITY_NOT_FOUND_ERROR.code, message: 'Post not found.'});
    const invalid: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .post('/posts/not-uuid/restore').set('x-api-token', accessToken).expect(HttpStatus.OK);
    expect(invalid.body.data.context).toBe(RestorePostAdapter.name);
    expect(invalid.body.data.errors.map((error: Record<string, unknown>) => error.property)).toEqual(['postId']);
    ResponseExpect.codeAndMessage(invalid.body, {code: Code.USE_CASE_PORT_VALIDATION_ERROR.code, message: Code.USE_CASE_PORT_VALIDATION_ERROR.message});
  });

  test('restore requires authentication', async () => {
    await AuthExpect.unauthorizedError({method: 'post', path: `/posts/${v4()}/restore`}, testServer);
  });
});
