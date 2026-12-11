import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Post } from '@core/domain/post/entity/Post';
import { User } from '@core/domain/user/entity/User';
import { RestorePostAdapter } from '@infrastructure/adapter/usecase/post/RestorePostAdapter';
import { HttpStatus } from '@nestjs/common';
import { TestServer } from '@test/.common/TestServer';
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

  test('restores a removed post for its author and preserves its fields; repeating restore is harmless', async () => {
    const author: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const {accessToken} = await AuthFixture.loginUser({id: author.getId()});
    const post: Post = await postFixture.insertPost({owner: author, status: PostStatus.PUBLISHED});
    const before: {title: string, content: string, status: string} = {title: post.getTitle(), content: post.getContent(), status: post.getStatus()};

    await supertest(testServer.serverApplication.getHttpServer()).delete(`/posts/${post.getId()}`).set('x-api-token', accessToken).expect(HttpStatus.OK);
    await supertest(testServer.serverApplication.getHttpServer()).post(`/posts/${post.getId()}/restore`).set('x-api-token', accessToken).expect(HttpStatus.OK);
    await supertest(testServer.serverApplication.getHttpServer()).post(`/posts/${post.getId()}/restore`).set('x-api-token', accessToken).expect(HttpStatus.OK);

    const getResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer()).get(`/posts/${post.getId()}`).set('x-api-token', accessToken).expect(HttpStatus.OK);
    const listResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer()).get('/posts').set('x-api-token', accessToken).expect(HttpStatus.OK);
    expect(getResponse.body.data).toMatchObject({id: post.getId(), ...before});
    expect(listResponse.body.data).toEqual(expect.arrayContaining([expect.objectContaining({id: post.getId(), ...before})]));
  });

  test('returns the established errors for a missing post, invalid id, and another author post', async () => {
    const author: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const {accessToken} = await AuthFixture.loginUser({id: author.getId()});
    const missing: supertest.Response = await supertest(testServer.serverApplication.getHttpServer()).post(`/posts/${v4()}/restore`).set('x-api-token', accessToken).expect(HttpStatus.OK);
    expect(missing.body.code).toBe(Code.ENTITY_NOT_FOUND_ERROR.code);

    const invalid: supertest.Response = await supertest(testServer.serverApplication.getHttpServer()).post('/posts/not-uuid/restore').set('x-api-token', accessToken).expect(HttpStatus.OK);
    expect(invalid.body.code).toBe(Code.USE_CASE_PORT_VALIDATION_ERROR.code);
    expect(invalid.body.data.context).toBe(RestorePostAdapter.name);

    const otherAuthor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const post: Post = await postFixture.insertPost({owner: otherAuthor});
    const forbidden: supertest.Response = await supertest(testServer.serverApplication.getHttpServer()).post(`/posts/${post.getId()}/restore`).set('x-api-token', accessToken).expect(HttpStatus.OK);
    expect(forbidden.body.code).toBe(Code.ACCESS_DENIED_ERROR.code);
  });
});
